package studywell.platform.infrastructure.web;

import java.util.Map;

import jakarta.servlet.MultipartConfigElement;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class PlatformController {

    private final long maxUploadBytes;
    private final String serviceName;

    public PlatformController(
        MultipartConfigElement multipart,
        @Value("${spring.application.name}")
        String serviceName
    ) {
        this.maxUploadBytes = multipart.getMaxFileSize();
        this.serviceName = serviceName;
    }

    @GetMapping("/health")
    public Map<String, Object> health() {
        return Map.of("ok", true, "service", serviceName);
    }

    @GetMapping("/api/config")
    public Map<String, Long> config() {
        return Map.of("maxUploadBytes", maxUploadBytes);
    }
}
