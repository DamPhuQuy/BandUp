import { open, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import {
  assertStorageId,
  ensurePrivateDirectory,
  isInside,
  protectPrivateFile,
  resolveStoragePath,
} from './local-file-system.js';

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.docx', '.png', '.jpg', '.jpeg']);

export class LocalUploadStore {
  private readonly dataDir: string;
  private readonly uploadsRoot: string;

  constructor(dataDir: string) {
    this.dataDir = path.resolve(dataDir);
    this.uploadsRoot = path.join(this.dataDir, 'uploads');
  }

  prepare(): Promise<void> {
    return ensurePrivateDirectory(this.uploadsRoot);
  }

  async save(
    userId: string,
    uploadId: string,
    extension: string,
    payload: Uint8Array,
  ): Promise<string> {
    assertStorageId(userId);
    assertStorageId(uploadId);
    if (!ALLOWED_EXTENSIONS.has(extension)) throw new Error('invalid_storage_extension');

    const directory = resolveStoragePath(this.uploadsRoot, userId);
    await ensurePrivateDirectory(directory);
    const target = resolveStoragePath(directory, `${uploadId}${extension}`);
    const file = await open(target, 'wx', 0o600);
    try {
      await file.writeFile(payload);
      await file.sync();
    } finally {
      await file.close();
    }
    await protectPrivateFile(target);
    return path.relative(this.dataDir, target).split(path.sep).join('/');
  }

  async read(storedPath: string): Promise<Uint8Array | null> {
    const target = this.resolve(storedPath);
    if (!target) return null;
    try {
      return new Uint8Array(await readFile(target));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  async remove(storedPath: string): Promise<void> {
    const target = this.resolve(storedPath);
    if (target) await rm(target, { force: true });
  }

  private resolve(storedPath: string): string | null {
    const target = path.resolve(this.dataDir, storedPath);
    return isInside(this.uploadsRoot, target) ? target : null;
  }
}
