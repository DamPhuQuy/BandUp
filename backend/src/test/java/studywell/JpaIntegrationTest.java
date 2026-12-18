package studywell;

import java.nio.file.Path;
import java.sql.SQLException;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

import studywell.uploads.application.port.DocumentAnalyzer;

@SpringBootTest(
    properties = {
        "spring.config.import=classpath:defaults.env[.properties]",
        "studywell.jwt-secret=test-only-signing-key-32-bytes-long",
        "studywell.upload-stream.key=test:jpa:analysis",
        "studywell.upload-stream.dlq-key=test:jpa:dlq",
        "studywell.upload-stream.max-retries=1"
    })
// Each class uses its own temporary upload directory and database fixtures.
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
public abstract class JpaIntegrationTest {
    @TempDir
    static Path dataDir;

    protected static final String OWNER = "8ed9a3f4-724a-4d2b-8c3a-40eefc830b59";
    protected static final String OTHER = "b8c16ab7-54f6-4f48-ae83-ecc292f40a0f";

    @Autowired
    protected JdbcTemplate jdbc;
    @MockitoBean
    protected DocumentAnalyzer analyzer;

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) throws SQLException {
        TestContainersSupport.registerSpringProperties(registry);
        registry.add("studywell.data-dir", () -> dataDir.toString());
        TestContainersSupport.freshSchemaDataSource("jpa_integration");
        registry.add("spring.datasource.hikari.schema", () -> "jpa_integration");
    }

    @BeforeEach
    void cleanFixtures() {
        jdbc.update("delete from users where id in (?, ?)", OWNER, OTHER);
    }
}
