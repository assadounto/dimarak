import { now } from './store.js';

export async function startInboundWorker(store,env) {
  if(!env.INBOUND_QUEUE_URL) return {stop(){}};
  if(!env.INBOUND_TOPIC_ARN||!env.INBOUND_BUCKET||!env.INBOUND_PREFIX) throw new Error('Configure the inbound queue, topic, bucket and key prefix.');
  const { S3Client,GetObjectCommand }=await import('@aws-sdk/client-s3');
  const { SQSClient,ReceiveMessageCommand,DeleteMessageCommand }=await import('@aws-sdk/client-sqs');
  const { simpleParser }=await import('mailparser');
  const options={region:env.AWS_REGION};
  const s3=new S3Client(options),sqs=new SQSClient(options),abort=new AbortController();
  async function processMessage(item) {
    const envelope=JSON.parse(item.Body);
    if(envelope.TopicArn!==env.INBOUND_TOPIC_ARN||envelope.Type!=='Notification')throw new Error('Unexpected inbound notification');
    const ses=JSON.parse(envelope.Message),action=ses.receipt?.action;
    if(action?.bucketName!==env.INBOUND_BUCKET||!action.objectKey?.startsWith(env.INBOUND_PREFIX)||!ses.mail?.messageId||!Array.isArray(ses.receipt?.recipients))throw new Error('Invalid inbound receipt');
    if(ses.receipt.virusVerdict?.status==='FAIL'||ses.receipt.spamVerdict?.status==='FAIL')return;
    const object=await s3.send(new GetObjectCommand({Bucket:env.INBOUND_BUCKET,Key:action.objectKey}));
    const parsed=await simpleParser(object.Body,{skipHtmlToText:false,skipTextToHtml:true});
    const sender=parsed.from?.value?.[0]?.address||ses.mail.source||'Unknown sender';
    store.receiveIncoming({providerId:ses.mail.messageId,recipients:ses.receipt.recipients,sender:String(sender).slice(0,254),subject:String(parsed.subject||'(No subject)').slice(0,998),body:String(parsed.text||'').slice(0,100000),receivedAt:ses.mail.timestamp||now()});
  }
  async function poll() {
    while(!abort.signal.aborted) {
      try {
        const response=await sqs.send(new ReceiveMessageCommand({QueueUrl:env.INBOUND_QUEUE_URL,WaitTimeSeconds:20,MaxNumberOfMessages:5}),{abortSignal:abort.signal});
        for(const item of response.Messages||[]) {
          try {await processMessage(item);await sqs.send(new DeleteMessageCommand({QueueUrl:env.INBOUND_QUEUE_URL,ReceiptHandle:item.ReceiptHandle}));}
          catch(error){console.error('Inbound event processing failed; will retry:',error.name,error.message);}
        }
      }catch(error){if(abort.signal.aborted)break;console.error('Inbound queue polling error:',error.name);await new Promise(resolve=>setTimeout(resolve,5000));}
    }
  }
  void poll();return {stop(){abort.abort();}};
}
