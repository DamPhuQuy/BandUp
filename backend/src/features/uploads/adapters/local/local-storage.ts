import type { StoragePort } from '#features/uploads/ports/upload-ports.js';
import { ensurePrivateDirectory } from './local-file-system.js';
import { LocalPreviewStore } from './local-preview-store.js';
import { LocalUploadStore } from './local-upload-store.js';

export class LocalStorageAdapter implements StoragePort {
  private readonly uploads: LocalUploadStore;
  private readonly previews: LocalPreviewStore;

  constructor(private readonly dataDir: string) {
    this.uploads = new LocalUploadStore(dataDir);
    this.previews = new LocalPreviewStore(dataDir);
  }

  async prepare(): Promise<void> {
    await ensurePrivateDirectory(this.dataDir);
    await Promise.all([this.uploads.prepare(), this.previews.prepare()]);
  }

  saveUpload(
    userId: string,
    uploadId: string,
    extension: string,
    payload: Uint8Array,
  ): Promise<string> {
    return this.uploads.save(userId, uploadId, extension, payload);
  }

  readUpload(storedPath: string): Promise<Uint8Array | null> {
    return this.uploads.read(storedPath);
  }

  removeUpload(storedPath: string): Promise<void> {
    return this.uploads.remove(storedPath);
  }

  writePreview(userId: string, uploadId: string, value: unknown): Promise<void> {
    return this.previews.write(userId, uploadId, value);
  }

  readPreview(userId: string, uploadId: string): Promise<unknown | null> {
    return this.previews.read(userId, uploadId);
  }

  deletePreview(userId: string, uploadId: string): Promise<void> {
    return this.previews.delete(userId, uploadId);
  }
}
