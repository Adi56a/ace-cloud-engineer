import {
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  type KeyObject,
  sign,
  verify,
} from 'node:crypto';
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { sha256 } from './canonical.js';

export interface SigningKey {
  keyId: string;
  publicKeyPem: string;
  sign(data: string): string;
}

export function keyIdOf(publicKeyPem: string): string {
  return sha256(publicKeyPem.trim()).slice(0, 16);
}

export function verifySignature(publicKeyPem: string, data: string, signature: string): boolean {
  try {
    return verify(
      null,
      Buffer.from(data),
      createPublicKey(publicKeyPem),
      Buffer.from(signature, 'base64'),
    );
  } catch {
    return false;
  }
}

function wrap(privateKey: KeyObject): SigningKey {
  const publicKeyPem = createPublicKey(privateKey)
    .export({ type: 'spki', format: 'pem' })
    .toString();
  return {
    keyId: keyIdOf(publicKeyPem),
    publicKeyPem,
    sign: (data) => sign(null, Buffer.from(data), privateKey).toString('base64'),
  };
}

/**
 * Per-user Ed25519 approval key.
 * Interim storage: a file readable only by the user (mode 600) in the ACE data folder. The desktop
 * app will move it into the OS keychain (docs/SECURITY.md rule 15); the interface stays the same.
 */
export async function loadOrCreateKey(dir: string): Promise<SigningKey> {
  const file = join(dir, 'approval-key.pem');
  try {
    return wrap(createPrivateKey(await readFile(file, 'utf8')));
  } catch {
    await mkdir(dir, { recursive: true });
    const { privateKey } = generateKeyPairSync('ed25519');
    await writeFile(file, privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(), {
      mode: 0o600,
      flag: 'wx',
    }).catch(async (e: NodeJS.ErrnoException) => {
      if (e.code !== 'EEXIST') throw e;
    });
    await chmod(file, 0o600).catch(() => undefined);
    return wrap(createPrivateKey(await readFile(file, 'utf8')));
  }
}
