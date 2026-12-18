package studywell.bootstrap;

import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;

import studywell.TestContainersSupport;

@SpringBootTest(
    properties = {
        "spring.config.import=classpath:defaults.env[.properties]",
        "studywell.jwt-secret=test-only-signing-key-32-bytes-long",
        "studywell.data-dir=${java.io.tmpdir}/studywell-http-errors-${random.uuid}"
    })
@AutoConfigureMockMvc
class HttpErrorTest {

    @Autowired
    MockMvc mvc;

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) {
        TestContainersSupport.registerSpringProperties(registry);
    }

    @Test
    void unsupportedLoginBodyAdvertisesJson() throws Exception {
        mvc.perform(
            post("/api/auth/login")
                .header(HttpHeaders.ORIGIN, "http://localhost")
                .header(HttpHeaders.HOST, "localhost")
                .contentType(MediaType.TEXT_PLAIN).content("test")
        )
            .andExpect(status().isUnsupportedMediaType())
            .andExpect(
                header()
                    .string(HttpHeaders.ACCEPT, containsString(MediaType.APPLICATION_JSON_VALUE))
            )
            .andExpect(jsonPath("$.code").value("unsupported_media_type"));
    }

    @Test
    void wrongMethodAdvertisesAllowedMethods() throws Exception {
        mvc.perform(post("/health"))
            .andExpect(status().isMethodNotAllowed())
            .andExpect(header().string(HttpHeaders.ALLOW, containsString("GET")))
            .andExpect(jsonPath("$.code").value("method_not_allowed"));
    }

    @Test
    void missingRouteRemainsNotFound() throws Exception {
        mvc.perform(get("/api/unknown-route"))
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.code").value("not_found"))
            .andExpect(jsonPath("$.error").value("Không tìm thấy đường dẫn."));
    }
}
