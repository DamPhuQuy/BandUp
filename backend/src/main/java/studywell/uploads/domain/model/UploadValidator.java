package studywell.uploads.domain.model;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Locale;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

import studywell.uploads.domain.exception.UploadErrors;

public final class UploadValidator {
    private UploadValidator() {
    }

    public record Validated(String safeName, String extension, String mediaType) {
    }

    public static Validated validate(String filename, byte[] bytes) {
        String basename = filename == null ? "" : filename.replace('\\', '/');
        basename = basename.substring(basename.lastIndexOf('/') + 1);
        if (basename.isBlank() || basename.length() > 200 || basename.contains(":")) {
            throw UploadErrors.unsupported("Tên file không hợp lệ.");
        }
        String extension = basename.contains(".")
            ? basename.substring(basename.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT)
            : "";
        String type = switch (extension) {
            case "pdf" -> "application/pdf";
            case "png" -> "image/png";
            case "jpg", "jpeg" -> "image/jpeg";
            case "docx" ->
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
            default -> null;
        };
        if (type == null || !signature(extension, bytes)) {
            throw UploadErrors.unsupported("Chỉ nhận PDF, DOCX, PNG hoặc JPEG đúng định dạng.");
        }
        if (extension.equals("docx"))
            validateDocx(bytes);
        String clean = basename
            .replaceAll("[\\x00-\\x1f\\x7f]", "")
            .replaceAll("[^\\p{L}\\p{N}._() -]", "_");
        if (clean.length() > 120)
            clean = clean.substring(0, 120);
        if (clean.isBlank())
            clean = "uploaded-exam";
        return new Validated(clean, "." + extension, type);
    }

    private static boolean signature(String extension, byte[] bytes) {
        if (bytes == null)
            return false;
        return switch (extension) {
            case "pdf" -> starts(bytes, 0x25, 0x50, 0x44, 0x46, 0x2d);
            case "png" -> starts(bytes, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
            case "jpg", "jpeg" -> starts(bytes, 0xff, 0xd8, 0xff);
            case "docx" -> starts(bytes, 0x50, 0x4b, 0x03, 0x04);
            default -> false;
        };
    }

    private static boolean starts(byte[] data, int... signature) {
        if (data.length < signature.length)
            return false;
        for (int i = 0; i < signature.length; i++) {
            if ((data[i] & 0xff) != signature[i])
                return false;
        }
        return true;
    }

    private static void validateDocx(byte[] bytes) {
        int entries = 0;
        long expanded = 0;
        boolean document = false;
        boolean contentTypes = false;
        try (ZipInputStream zip = new ZipInputStream(new ByteArrayInputStream(bytes))) {
            ZipEntry entry;
            while ((entry = zip.getNextEntry()) != null) {
                if (++entries > 1000)
                    throw new IOException("limit");
                if (entry.getName().equals("word/document.xml"))
                    document = true;
                if (entry.getName().equals("[Content_Types].xml"))
                    contentTypes = true;
                byte[] buffer = new byte[8192];
                long entrySize = 0;
                int read;
                while ((read = zip.read(buffer)) != -1) {
                    entrySize += read;
                    expanded += read;
                    if (entrySize > 12L * 1024 * 1024 || expanded > 40L * 1024 * 1024) {
                        throw new IOException("limit");
                    }
                }
                zip.closeEntry();
            }
        } catch (IOException ex) {
            throw UploadErrors.unsupported(
                "File DOCX không hợp lệ hoặc vượt giới hạn cấu trúc nội bộ."
            );
        }
        if (!document || !contentTypes) {
            throw UploadErrors.unsupported("File DOCX thiếu nội dung tài liệu hợp lệ.");
        }
    }
}
