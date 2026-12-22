import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { jobSigner } from '../web/job-signing.mjs';

test('OpenSSL verifies the helper job signature and rejects tampering', t => {
  const openssl = process.env.OPENSSL_PATH || 'openssl';
  if (spawnSync(openssl, ['version']).status !== 0) { t.skip('OpenSSL unavailable'); return; }
  const signer = jobSigner('test-secret');
  const envelope = signer.envelope('agent', { id: 'job', operation: 'discover', payload: {} });
  const dir = mkdtempSync(join(tmpdir(), 'dimarak-sign-'));
  const pub = join(dir, 'public.pem'), message = join(dir, 'message'), signature = join(dir, 'signature');
  t.after(() => { for (const file of [pub, message, signature]) unlinkSync(file); rmdirSync(dir); });
  writeFileSync(pub, signer.publicKey);
  writeFileSync(message, envelope.message);
  writeFileSync(signature, Buffer.from(envelope.signature, 'base64'));
  const verify = () => spawnSync(openssl, ['pkeyutl', '-verify', '-pubin', '-inkey', pub, '-rawin',
    '-in', message, '-sigfile', signature], { encoding: 'utf8' });
  assert.equal(verify().status, 0);
  writeFileSync(message, envelope.message + 'x');
  assert.notEqual(verify().status, 0);
});
