import { randomUUID } from 'node:crypto';
import { now } from './store.js';

export function decodeNotification(body, topicArn) {
  const envelope = JSON.parse(body);
  if (envelope.TopicArn !== topicArn || envelope.Type !== 'Notification' || !envelope.MessageId || typeof envelope.Message !== 'string') {
    throw new Error('Unexpected SNS envelope');
  }
  if (envelope.Message.trim() === 'Successfully validated SNS topic for Amazon SES event publishing.') return null;
  return { event: JSON.parse(envelope.Message), id: envelope.MessageId };
}

export async function createProvider(mode, store, env) {
  if (mode === 'demo') {
    return {
      async identity() { return { VerifiedForSendingStatus: true, DkimAttributes: { Status: 'Demo' } }; },
      async ensureTenant() {},
      async send(message) {
        const sesId = `demo-${randomUUID()}`;
        const mail = { messageId: sesId, timestamp: now(), tags: { emailpad_id: [message.id] } };
        setTimeout(() => {
          const outcome = message.recipient.split('@')[0];
          let event = { eventType: 'Delivery', mail, delivery: { timestamp: now() } };
          if (outcome === 'bounce') event = { eventType: 'Bounce', mail, bounce: { bounceType: 'Permanent', timestamp: now() } };
          if (outcome === 'complaint') event = { eventType: 'Complaint', mail, complaint: { timestamp: now() } };
          store.applyEvent(event, randomUUID());
        }, 650).unref();
        return sesId;
      },
      stop() {}
    };
  }

  const { SESv2Client, SendEmailCommand, CreateEmailIdentityCommand, GetEmailIdentityCommand, PutEmailIdentityMailFromAttributesCommand, CreateTenantCommand, CreateTenantResourceAssociationCommand } = await import('@aws-sdk/client-sesv2');
  const { SQSClient, ReceiveMessageCommand, DeleteMessageCommand } = await import('@aws-sdk/client-sqs');
  const options = { region: env.AWS_REGION };
  const ses = new SESv2Client(options);
  const sendingSes = new SESv2Client({ ...options, maxAttempts: 1 });
  const sqs = new SQSClient(options);
  const abort = new AbortController();
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const tenantName = workspaceId => `emailpad-${workspaceId}`;
  const snsParts = env.SNS_TOPIC_ARN.split(':');
  const sesArn = resource => `arn:${snsParts[1]}:ses:${env.AWS_REGION}:${snsParts[4]}:${resource}`;
  async function ignoreExisting(command) {
    try { return await ses.send(command); }
    catch(error) { if(error.name !== 'AlreadyExistsException') throw error; }
  }

  async function pollEvents() {
    while (!abort.signal.aborted) {
      try {
        const response = await sqs.send(new ReceiveMessageCommand({ QueueUrl: env.SQS_QUEUE_URL, WaitTimeSeconds: 20, MaxNumberOfMessages: 10 }), { abortSignal: abort.signal });
        for (const item of response.Messages || []) {
          try {
            const notification = decodeNotification(item.Body, env.SNS_TOPIC_ARN);
            if (notification) store.applyEvent(notification.event, notification.id);
            await sqs.send(new DeleteMessageCommand({ QueueUrl: env.SQS_QUEUE_URL, ReceiptHandle: item.ReceiptHandle }));
          } catch (error) {
            console.error('Event processing failed; SQS will retry:', error.name, error.message);
          }
        }
      } catch (error) {
        if (abort.signal.aborted) break;
        console.error('SQS polling error:', error.name);
        await wait(5000);
      }
    }
  }
  void pollEvents();

  return {
    async identity(domain, create = false, configureMailFrom = false) {
      if (create) {
        await ignoreExisting(new CreateEmailIdentityCommand({ EmailIdentity: domain }));
        if(configureMailFrom) {
          const existing=await ses.send(new GetEmailIdentityCommand({EmailIdentity:domain}));
          if(!existing.MailFromAttributes?.MailFromDomain) await ses.send(new PutEmailIdentityMailFromAttributesCommand({EmailIdentity:domain,MailFromDomain:`emailpad-bounce.${domain}`,BehaviorOnMxFailure:'USE_DEFAULT_VALUE'}));
        }
      }
      return ses.send(new GetEmailIdentityCommand({ EmailIdentity: domain }));
    },
    async ensureTenant(workspaceId,domain) {
      const TenantName=tenantName(workspaceId);
      await ignoreExisting(new CreateTenantCommand({TenantName,SuppressionAttributes:{SuppressionScope:'TENANT',SuppressedReasons:['BOUNCE','COMPLAINT']}}));
      for(const ResourceArn of [sesArn(`configuration-set/${env.SES_CONFIGURATION_SET}`),sesArn(`identity/${domain}`)]) await ignoreExisting(new CreateTenantResourceAssociationCommand({TenantName,ResourceArn}));
    },
    async send(message, content) {
      const body = {};
      if (content.text) body.Text = { Data: content.text, Charset: 'UTF-8' };
      if (content.html) body.Html = { Data: content.html, Charset: 'UTF-8' };
      const response = await sendingSes.send(new SendEmailCommand({
        FromEmailAddress: message.sender,
        Destination: { ToAddresses: [message.recipient] },
        Content: { Simple: { Subject: { Data: message.subject, Charset: 'UTF-8' }, Body: body } },
        ConfigurationSetName: env.SES_CONFIGURATION_SET,
        ...(message.workspaceId && message.workspaceId !== 'legacy' ? {TenantName:tenantName(message.workspaceId)} : {}),
        EmailTags: [{ Name: 'emailpad_id', Value: message.id }]
      }));
      if (!response.MessageId) throw new Error('SES did not return a message ID');
      return response.MessageId;
    },
    stop() { abort.abort(); }
  };
}
