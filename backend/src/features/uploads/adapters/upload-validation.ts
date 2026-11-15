import { unzipSync } from 'fflate';
import type { UploadValidation, UploadValidator } from '#features/uploads/ports/upload-ports.js';

const DOCX_MEDIA_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

function safeDisplayName(filename: string): string {
  const basename = filename.replaceAll('\\', '/').split('/').pop() ?? '';
  const clean = basename
    .replace(/[\x00-\x1f\x7f]/g, '')
    .replace(/[^\p{L}\p{N}._() -]/gu, '_')
    .slice(0, 120);
  return clean || 'uploaded-exam';
}

export class FileSignatureUploadValidator implements UploadValidator {
  validate(filename: string, payload: Uint8Array): UploadValidation {
    return validateUpload(filename, payload);
  }
}

function validateUpload(filename: string, payload: Uint8Array): UploadValidation {
  const basename = filename.replaceAll('\\', '/').split('/').pop() ?? '';
  const extension = basename.split('.').pop()?.toLowerCase();
  if (!basename || basename.length > 200 || basename.includes(':') || !extension) {
    throw new Error('Tên file không hợp lệ.');
  }
  if (extension === 'pdf' && startsWith(payload, [0x25, 0x50, 0x44, 0x46, 0x2d])) {
    return { extension: '.pdf', mediaType: 'application/pdf', safeName: safeDisplayName(basename) };
  }
  if (
    extension === 'png' && startsWith(payload, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  ) {
    return { extension: '.png', mediaType: 'image/png', safeName: safeDisplayName(basename) };
  }
  if (['jpg', 'jpeg'].includes(extension) && startsWith(payload, [0xff, 0xd8, 0xff])) {
    return {
      extension: `.${extension}` as '.jpg' | '.jpeg',
      mediaType: 'image/jpeg',
      safeName: safeDisplayName(basename),
    };
  }
  if (extension === 'docx' && startsWith(payload, [0x50, 0x4b, 0x03, 0x04])) {
    validateDocx(payload);
    return { extension: '.docx', mediaType: DOCX_MEDIA_TYPE, safeName: safeDisplayName(basename) };
  }
  throw new Error('Chỉ nhận PDF, DOCX, PNG hoặc JPEG đúng định dạng.');
}

function startsWith(data: Uint8Array, signature: number[]): boolean {
  return data.length >= signature.length && signature.every((byte, index) => data[index] === byte);
}

function validateDocx(payload: Uint8Array): void {
  let entryCount = 0;
  let uncompressedBytes = 0;
  let hasDocument = false;
  let hasContentTypes = false;
  let invalidStructure = false;
  try {
    const extracted = unzipSync(payload, {
      filter(file) {
        entryCount += 1;
        uncompressedBytes += file.originalSize;
        if (
          entryCount > 1000 || uncompressedBytes > 40 * 1024 * 1024 ||
          file.originalSize > 12 * 1024 * 1024
        ) {
          invalidStructure = true;
          return false;
        }
        if (file.name === 'word/document.xml') hasDocument = true;
        if (file.name === '[Content_Types].xml') hasContentTypes = true;
        return file.name === 'word/document.xml';
      },
    });
    if (invalidStructure) throw new Error('DOCX vượt giới hạn cấu trúc nội bộ.');
    if (!hasDocument || !hasContentTypes || !extracted['word/document.xml']) {
      throw new Error('File DOCX thiếu nội dung tài liệu hợp lệ.');
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes('DOCX')) throw error;
    throw new Error('File DOCX không hợp lệ.');
  }
}
