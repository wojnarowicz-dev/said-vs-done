// Venue for the encryption promise: the repository imports crypto and never
// encrypts. That is a no-witness, not an elsewhere.
import crypto from 'node:crypto';

export function fingerprint(buf) {
  return String(buf.length);
}
