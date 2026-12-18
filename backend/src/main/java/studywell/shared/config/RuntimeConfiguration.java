package studywell.shared.config;

import jakarta.servlet.MultipartConfigElement;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.servlet.MultipartConfigFactory;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.util.unit.DataSize;

@Configuration
public class RuntimeConfiguration {

    @Bean
    MultipartConfigElement multipartConfig(
        @Value("${studywell.max-upload-mb}")
        long maxUploadMb,
        @Value("${studywell.max-request-mb}")
        long maxRequestMb
    ) {
        if (maxUploadMb < 1 || maxUploadMb > 100 || maxRequestMb <= maxUploadMb) {
            throw new IllegalArgumentException(
                "MAX_UPLOAD_MB must be 1–100 and below MAX_REQUEST_MB"
            );
        }
        MultipartConfigFactory multipart = new MultipartConfigFactory();
        multipart.setMaxFileSize(DataSize.ofMegabytes(maxUploadMb));
        multipart.setMaxRequestSize(DataSize.ofMegabytes(maxRequestMb));
        return multipart.createMultipartConfig();
    }
}
