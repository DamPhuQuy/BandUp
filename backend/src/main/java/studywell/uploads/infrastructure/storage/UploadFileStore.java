package studywell.uploads.infrastructure.storage;

import java.io.IOException;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.util.UUID;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import studywell.uploads.application.port.UploadStorage;

@Component
public class UploadFileStore implements UploadStorage {

    private final Path dataDir;

    public UploadFileStore(
        @Value("${studywell.data-dir}")
        String dataDir
    ) {
        String expanded = dataDir.equals("~")
            ? System.getProperty("user.home")
            : dataDir.startsWith("~/")
                ? Path.of(System.getProperty("user.home"), dataDir.substring(2)).toString()
                : dataDir;
        this.dataDir = Path.of(expanded).toAbsolutePath().normalize();
    }

    public String save(
        String userId,
        String uploadId,
        String extension,
        byte[] bytes
    ) throws IOException {
        Path directory = inside(dataDir.resolve("uploads").resolve(id(userId)));
        Files.createDirectories(directory);
        privateDirectory(dataDir);
        privateDirectory(dataDir.resolve("uploads"));
        privateDirectory(directory);
        Path target = inside(directory.resolve(id(uploadId) + extension));
        Files.write(target, bytes, StandardOpenOption.CREATE_NEW, StandardOpenOption.WRITE);
        privateFile(target);
        return dataDir.relativize(target).toString().replace('\\', '/');
    }

    public byte[] read(String storedPath) throws IOException {
        Path target = inside(dataDir.resolve(storedPath));
        if (!target.startsWith(dataDir.resolve("uploads"))) {
            throw new IOException("invalid_storage_path");
        }
        return Files.exists(target) ? Files.readAllBytes(target) : null;
    }

    public void remove(String storedPath) throws IOException {
        Path target = inside(dataDir.resolve(storedPath));
        if (!target.startsWith(dataDir.resolve("uploads"))) {
            throw new IOException("invalid_storage_path");
        }
        Files.deleteIfExists(target);
    }

    public void writePreview(String userId, String uploadId, byte[] bytes) throws IOException {
        Path directory = inside(dataDir.resolve("previews").resolve(id(userId)));
        Files.createDirectories(directory);
        privateDirectory(dataDir);
        privateDirectory(dataDir.resolve("previews"));
        privateDirectory(directory);
        if (bytes.length > 8L * 1024 * 1024)
            throw new IOException("preview_too_large");
        Path target = inside(directory.resolve(id(uploadId) + ".json"));
        Path temporary = inside(
            directory.resolve("." + id(uploadId) + "." + UUID.randomUUID() + ".tmp")
        );
        try {
            Files.write(temporary, bytes, StandardOpenOption.CREATE_NEW, StandardOpenOption.WRITE);
            privateFile(temporary);
            try {
                Files.move(
                    temporary,
                    target,
                    StandardCopyOption.ATOMIC_MOVE,
                    StandardCopyOption.REPLACE_EXISTING
                );
            } catch (AtomicMoveNotSupportedException ex) {
                Files.move(temporary, target, StandardCopyOption.REPLACE_EXISTING);
            }
            privateFile(target);
        } finally {
            Files.deleteIfExists(temporary);
        }
    }

    public byte[] readPreview(String userId, String uploadId) throws IOException {
        Path target = inside(
            dataDir
                .resolve("previews")
                .resolve(id(userId))
                .resolve(id(uploadId) + ".json")
        );
        if (!target.startsWith(dataDir.resolve("previews"))) {
            throw new IOException("invalid_storage_path");
        }
        if (!Files.exists(target))
            return null;
        if (Files.size(target) > 8L * 1024 * 1024)
            throw new IOException("preview_too_large");
        return Files.readAllBytes(target);
    }

    public void deletePreview(String userId, String uploadId) throws IOException {
        Path directory = inside(dataDir.resolve("previews").resolve(id(userId)));
        Files.deleteIfExists(inside(directory.resolve(id(uploadId) + ".json")));
    }

    private Path inside(Path path) throws IOException {
        Path normalized = path.toAbsolutePath().normalize();
        if (!normalized.startsWith(dataDir))
            throw new IOException("invalid_storage_path");
        return normalized;
    }

    private static String id(String value) throws IOException {
        try {
            return UUID.fromString(value).toString();
        } catch (IllegalArgumentException ex) {
            throw new IOException("invalid_storage_id", ex);
        }
    }

    private static void privateFile(Path path) {
        try {
            Files.setPosixFilePermissions(
                path,
                java.nio.file.attribute.PosixFilePermissions.fromString("rw-------")
            );
        } catch (IOException | UnsupportedOperationException ignored) {
            // Windows does not support POSIX permissions.
        }
    }

    private static void privateDirectory(Path path) {
        try {
            Files.setPosixFilePermissions(
                path,
                java.nio.file.attribute.PosixFilePermissions.fromString("rwx------")
            );
        } catch (IOException | UnsupportedOperationException ignored) {
            // Windows does not support POSIX permissions.
        }
    }
}
