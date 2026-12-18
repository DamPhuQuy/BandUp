package studywell.uploads.domain.model;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.io.ByteArrayOutputStream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import org.junit.jupiter.api.Test;

class UploadValidatorTest {

    @Test
    void acceptsOnlyExtensionSignaturePairsAndSafeNames() throws Exception {
        var valid = UploadValidator.validate(
            "C:\\private\\exam.pdf",
            new byte[]{0x25, 0x50, 0x44, 0x46, 0x2d}
        );
        assertEquals("exam.pdf", valid.safeName());
        assertEquals("application/pdf", valid.mediaType());
        assertThrows(
            studywell.shared.exception.DomainException.class,
            () -> UploadValidator.validate(
                "exam.pdf",
                new byte[]{(byte) 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a}
            )
        );
    }

    @Test
    void rejectsBrokenDocxAndAcceptsRequiredPackageParts() throws Exception {
        assertThrows(
            studywell.shared.exception.DomainException.class,
            () -> UploadValidator.validate("exam.docx", new byte[]{0x50, 0x4b, 0x03, 0x04})
        );
        assertEquals(".docx", UploadValidator.validate("exam.docx", docx()).extension());
    }

    private static byte[] docx() throws Exception {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(bytes)) {
            zip.putNextEntry(new ZipEntry("[Content_Types].xml"));
            zip.write("<Types/>".getBytes(java.nio.charset.StandardCharsets.UTF_8));
            zip.closeEntry();
            zip.putNextEntry(new ZipEntry("word/document.xml"));
            zip.write("<document/>".getBytes(java.nio.charset.StandardCharsets.UTF_8));
            zip.closeEntry();
        }
        return bytes.toByteArray();
    }
}
