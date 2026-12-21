import { createHash, createPrivateKey, createPublicKey, sign } from 'node:crypto';

export function jobSigner(secret) {
  const seed = createHash('sha256').update('dimarak-vps-signing-v2:' + secret).digest();
  const key = createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), seed]), format: 'der', type: 'pkcs8' });
  const publicKey = createPublicKey(key).export({ format: 'pem', type: 'spki' }).toString();
  function envelope(agentId, job) {
    const message = Buffer.from(JSON.stringify({ version: 2, agentId, id: job.id, operation: job.operation,
      payload: job.payload, expires: Math.floor(Date.now() / 1000) + 300 })).toString('base64');
    return { message, signature: sign(null, Buffer.from(message), key).toString('base64') };
  }
  return { publicKey, envelope };
}
