import { createHash, randomUUID } from 'node:crypto';
import type { UploadIdentityPort } from '#features/uploads/ports/upload-ports.js';

export class NodeUploadIdentity implements UploadIdentityPort {
  create(): string {
    return randomUUID();
  }

  async sha256(payload: Uint8Array): Promise<string> {
    return createHash('sha256')
      .update(payload)
      .digest('hex');
  }
}
