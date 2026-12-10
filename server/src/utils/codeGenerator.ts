import crypto from 'node:crypto';

// Unambiguous uppercase alphanumeric alphabet (excludes 0/O and 1/I/L to prevent transcription mistakes)
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const TRANSFER_CODE_LENGTH = 8;

export function generateUniqueTransferCode(
  exists: (candidate: string) => boolean,
  maxAttempts = 25,
): string {
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    let candidate = '';
    for (let i = 0; i < TRANSFER_CODE_LENGTH; i += 1) {
      const idx = crypto.randomInt(0, CODE_ALPHABET.length);
      candidate += CODE_ALPHABET[idx];
    }
    if (!exists(candidate)) {
      return candidate;
    }
  }
  throw new Error('Unable to allocate a unique transfer code after maximum attempts.');
}
