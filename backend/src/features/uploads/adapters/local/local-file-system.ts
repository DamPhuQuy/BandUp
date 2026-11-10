import { chmod, mkdir } from 'node:fs/promises';
import path from 'node:path';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function assertStorageId(value: string): void {
  if (!UUID_PATTERN.test(value)) throw new Error('invalid_storage_id');
}

export function isInside(root: string, target: string): boolean {
  const relative = path.relative(path.resolve(root), path.resolve(target));
  return relative !== '' && relative !== '..' && !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative);
}

export function resolveStoragePath(root: string, ...segments: string[]): string {
  const target = path.resolve(root, ...segments);
  if (!isInside(root, target)) throw new Error('invalid_storage_path');
  return target;
}

export async function ensurePrivateDirectory(directory: string): Promise<void> {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await chmod(directory, 0o700).catch(() => undefined);
}

export async function protectPrivateFile(file: string): Promise<void> {
  await chmod(file, 0o600).catch(() => undefined);
}
