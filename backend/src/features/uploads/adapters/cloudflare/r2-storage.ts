import type { StoragePort } from '#features/uploads/ports/upload-ports.js';
import type { R2BucketBinding } from './r2-types.js';

const MAX_PREVIEW_BYTES = 8 * 1024 * 1024;
const UUID_PATTERN = /^[0-9a-f-]{36}$/i;
const ALLOWED_EXTENSIONS = new Set([
  '.pdf',
  '.docx',
  '.png',
  '.jpg',
  '.jpeg',
]);

export class R2StorageAdapter implements StoragePort {
  constructor(
    private readonly uploads: R2BucketBinding,
    private readonly previews: R2BucketBinding,
  ) {}

  async prepare(): Promise<void> {}

  async saveUpload(
    userId: string,
    uploadId: string,
    extension: string,
    payload: Uint8Array,
  ): Promise<string> {
    this.assertId(userId);
    this.assertId(uploadId);
    if (!ALLOWED_EXTENSIONS.has(extension)) {
      throw new Error('invalid_storage_extension');
    }

    const key = `users/${userId}/uploads/${uploadId}/source${extension}`;
    await this.uploads.put(key, payload);
    return key;
  }

  async readUpload(storedPath: string): Promise<Uint8Array | null> {
    const key = this.assertUploadKey(storedPath);
    const object = await this.uploads.get(key);
    if (!object) return null;

    return new Uint8Array(await object.arrayBuffer());
  }

  async removeUpload(storedPath: string): Promise<void> {
    await this.uploads.delete(this.assertUploadKey(storedPath));
  }

  async writePreview(
    userId: string,
    uploadId: string,
    value: unknown,
  ): Promise<void> {
    const key = this.previewKey(userId, uploadId);
    const serialized = JSON.stringify(value, null, 2);
    if (typeof serialized !== 'string') {
      throw new Error('preview_invalid');
    }

    const payload = new TextEncoder().encode(serialized);
    if (payload.byteLength > MAX_PREVIEW_BYTES) {
      throw new Error('preview_too_large');
    }

    await this.previews.put(key, payload, {
      httpMetadata: {
        contentType: 'application/json; charset=utf-8',
      },
    });
  }

  async readPreview(
    userId: string,
    uploadId: string,
  ): Promise<unknown | null> {
    const object = await this.previews.get(this.previewKey(userId, uploadId));
    if (!object) return null;

    const payload = await object.arrayBuffer();
    if (payload.byteLength > MAX_PREVIEW_BYTES) {
      throw new Error('preview_too_large');
    }

    const value: unknown = JSON.parse(
      new TextDecoder().decode(payload),
    );
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error('preview_invalid');
    }

    return value;
  }

  async deletePreview(userId: string, uploadId: string): Promise<void> {
    await this.previews.delete(this.previewKey(userId, uploadId));
  }

  private previewKey(userId: string, uploadId: string): string {
    this.assertId(userId);
    this.assertId(uploadId);
    return `users/${userId}/previews/${uploadId}.json`;
  }

  private assertUploadKey(value: string): string {
    const match =
      /^users\/([0-9a-f-]{36})\/uploads\/([0-9a-f-]{36})\/source\.(pdf|docx|png|jpg|jpeg)$/i.exec(
        value,
      );
    if (!match) throw new Error('invalid_storage_key');
    return value;
  }

  private assertId(value: string): void {
    if (!UUID_PATTERN.test(value)) {
      throw new Error('invalid_storage_id');
    }
  }
}
