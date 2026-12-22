import { readFileSync } from 'node:fs';

// Remote interpreters need Unix line endings even on Windows checkouts.
export function readScript(name) {
  return readFileSync(new URL('../server/' + name, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
}
