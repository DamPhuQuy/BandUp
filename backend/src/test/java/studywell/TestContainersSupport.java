package studywell;

import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;

import javax.sql.DataSource;

import liquibase.integration.spring.SpringLiquibase;
import org.postgresql.ds.PGSimpleDataSource;
import org.springframework.core.io.DefaultResourceLoader;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

public final class TestContainersSupport {
    private static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer(
        DockerImageName.parse("postgres:16-alpine")
    )
        .withDatabaseName("studywell")
        .withUsername("studywell")
        .withPassword("studywell");

    @SuppressWarnings("resource")
    private static final GenericContainer<?> REDIS = new GenericContainer<>(
        DockerImageName.parse("redis:7-alpine")
    )
        .withExposedPorts(6379);

    static {
        POSTGRES.start();
        REDIS.start();
    }

    private TestContainersSupport() {
    }

    public static void registerSpringProperties(DynamicPropertyRegistry registry) {
        registry.add("DB_URL", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
        registry.add("spring.data.redis.host", REDIS::getHost);
        registry.add("spring.data.redis.port", () -> REDIS.getMappedPort(6379));
        registry.add("studywell.upload-stream.retry-delay-ms", () -> "50");
    }

    public static DataSource freshSchemaDataSource(String schema) throws SQLException {
        String safeSchema = schema.replaceAll("[^a-zA-Z0-9_]", "_");
        try (Connection conn = baseDataSource("public").getConnection();
            Statement stmt = conn.createStatement()) {
            stmt.execute("DROP SCHEMA IF EXISTS " + safeSchema + " CASCADE");
            stmt.execute("CREATE SCHEMA " + safeSchema);
        }
        return baseDataSource(safeSchema);
    }

    private static PGSimpleDataSource baseDataSource(String schema) {
        PGSimpleDataSource source = new PGSimpleDataSource();
        source.setUrl(POSTGRES.getJdbcUrl());
        source.setUser(POSTGRES.getUsername());
        source.setPassword(POSTGRES.getPassword());
        source.setCurrentSchema(schema);
        return source;
    }

    public static void migrate(DataSource dataSource) throws Exception {
        migrate(dataSource, "classpath:db/changelog/db.changelog-master.yaml");
    }

    static void migrate(DataSource dataSource, String changeLog) throws Exception {
        SpringLiquibase liquibase = new SpringLiquibase();
        liquibase.setResourceLoader(new DefaultResourceLoader());
        liquibase.setDataSource(dataSource);
        liquibase.setChangeLog(changeLog);
        liquibase.afterPropertiesSet();
    }
}
