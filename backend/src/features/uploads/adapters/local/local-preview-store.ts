import { randomUUID } from 'node:crypto';
import { open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  assertStorageId,
  ensurePrivateDirectory,
  protectPrivateFile,
  resolveStoragePath,
} from './local-file-system.js';

const MAX_PREVIEW_BYTES = 8 * 1024 * 1024;

export class LocalPreviewStore {
  private readonly previewsRoot: string;

  constructor(dataDir: string) {
    this.previewsRoot = path.resolve(dataDir, 'previews');
  }

  prepare(): Promise<void> {
    return ensurePrivateDirectory(this.previewsRoot);
  }

  async write(userId: string, uploadId: string, value: unknown): Promise<void> {
    const target = this.previewPath(userId, uploadId);
    const directory = path.dirname(target);
    await ensurePrivateDirectory(directory);

    const serialized = JSON.stringify(value, null, 2);
    if (typeof serialized !== 'string') throw new Error('preview_invalid');
    const contents = Buffer.from(serialized, 'utf8');
    if (contents.byteLength > MAX_PREVIEW_BYTES) throw new Error('preview_too_large');

    const temporary = path.join(directory, `.${path.basename(target)}.${randomUUID()}.tmp`);
    try {
      await writeFile(temporary, contents, { flag: 'wx', mode: 0o600 });
      const file = await open(temporary, 'r+');
      try {
        await file.sync();
      } finally {
        await file.close();
      }
      await rename(temporary, target);
      await protectPrivateFile(target);
    } finally {
      await rm(temporary, { force: true }).catch(() => undefined);
    }
  }

  async read(userId: string, uploadId: string): Promise<unknown | null> {
    const target = this.previewPath(userId, uploadId);
    try {
      const info = await stat(target);
      if (info.size > MAX_PREVIEW_BYTES) throw new Error('preview_too_large');

      const value: unknown = JSON.parse(await readFile(target, 'utf8'));
      if (!value || typeof value !== 'object' || Array.isArray(value)) {
        throw new Error('preview_invalid');
      }
      return value;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  async delete(userId: string, uploadId: string): Promise<void> {
    const target = this.previewPath(userId, uploadId);
    await rm(target, { force: true }).catch(() => undefined);
    await rm(path.dirname(target), { recursive: false }).catch(() => undefined);
  }

  private previewPath(userId: string, uploadId: string): string {
    assertStorageId(userId);
    assertStorageId(uploadId);
    return resolveStoragePath(this.previewsRoot, userId, `${uploadId}.json`);
  }
}
