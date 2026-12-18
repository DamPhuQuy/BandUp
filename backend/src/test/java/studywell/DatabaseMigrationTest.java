package studywell;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.sql.Statement;

import javax.sql.DataSource;

import liquibase.exception.LiquibaseException;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

public class DatabaseMigrationTest {
    @Test
    void migratesEmptyDatabaseAndRerunsWithoutChangingData() throws Exception {
        DataSource source = TestContainersSupport.freshSchemaDataSource("mig_empty");
        JdbcTemplate jdbc = new JdbcTemplate(source);
        TestContainersSupport.migrate(source);
        jdbc.update(
            "INSERT INTO users(id,email,display_name,password_hash,created_at) "
                + "VALUES(?,?,?,?,?)",
            "u1",
            "a@example.com",
            "A",
            "hash",
            "now"
        );

        TestContainersSupport.migrate(source);

        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM users", Integer.class));
        assertEquals(
            2,
            jdbc.queryForObject(
                "SELECT COUNT(*) FROM DATABASECHANGELOG",
                Integer.class
            )
        );
        assertTrue(
            jdbc.queryForList(
                "SELECT column_name FROM information_schema.columns "
                    + "WHERE table_schema = current_schema() AND table_name = 'refresh_tokens'"
            )
                .stream().map(row -> row.get("column_name")).toList().contains("family_id")
        );
        assertTrue(
            jdbc.queryForList(
                "SELECT indexname FROM pg_indexes WHERE schemaname = current_schema()"
            )
                .stream().map(row -> row.get("indexname")).toList()
                .contains("users_email_lower_idx")
        );
    }

    @Test
    void baselinesLegacySchemaAndPreservesRows() throws Exception {
        DataSource source = TestContainersSupport.freshSchemaDataSource("mig_legacy");
        createLegacyDatabase(source);
        JdbcTemplate jdbc = new JdbcTemplate(source);

        TestContainersSupport.migrate(source);

        assertEquals(
            "Existing learner",
            jdbc.queryForObject(
                "SELECT display_name FROM users WHERE id='u1'",
                String.class
            )
        );
        assertEquals(
            "existing.pdf",
            jdbc.queryForObject(
                "SELECT original_name FROM uploads WHERE id='up1'",
                String.class
            )
        );
        assertEquals(
            2,
            jdbc.queryForObject(
                "SELECT COUNT(*) FROM DATABASECHANGELOG",
                Integer.class
            )
        );
    }

    @Test
    void rejectsUsersOnlyWithoutBaselining() throws Exception {
        DataSource source = TestContainersSupport.freshSchemaDataSource("mig_partial");
        JdbcTemplate jdbc = new JdbcTemplate(source);
        jdbc.execute("CREATE TABLE users (id TEXT PRIMARY KEY)");
        jdbc.update("INSERT INTO users VALUES ('u1')");

        assertIncompleteSchema(source);

        assertEquals(
            0,
            jdbc.queryForObject("SELECT COUNT(*) FROM DATABASECHANGELOG", Integer.class)
        );
        assertEquals("u1", jdbc.queryForObject("SELECT id FROM users", String.class));
    }

    @Test
    void rejectsMissingColumnEvenAfterBaselineWasMarkedRan() throws Exception {
        DataSource source = TestContainersSupport.freshSchemaDataSource("mig_marked");
        createLegacyDatabase(source);
        TestContainersSupport.migrate(source);
        JdbcTemplate jdbc = new JdbcTemplate(source);
        assertEquals(
            "MARK_RAN",
            jdbc.queryForObject(
                "SELECT exectype FROM DATABASECHANGELOG WHERE id='0001-initial'",
                String.class
            )
        );
        jdbc.execute("ALTER TABLE uploads DROP COLUMN analysis_attempt_id");

        assertIncompleteSchema(source);
    }

    private void assertIncompleteSchema(DataSource source) {
        var failure =
            assertThrows(LiquibaseException.class, () -> TestContainersSupport.migrate(source));
        assertTrue(
            failure.getMessage().contains("Incomplete Studywell schema"),
            failure::getMessage
        );
    }

    private void createLegacyDatabase(DataSource dataSource) throws Exception {
        TestContainersSupport
            .migrate(dataSource, "classpath:db/changelog/migrations/0001-initial.sql");
        try (var connection = dataSource.getConnection();
            Statement statement = connection.createStatement()) {
            statement.execute("DROP TABLE DATABASECHANGELOG");
            statement.execute("DROP TABLE DATABASECHANGELOGLOCK");
            statement.execute(
                "INSERT INTO users VALUES('u1','old@example.com',"
                    + "'Existing learner','legacy-hash','2024-01-01T00:00:00Z')"
            );
            statement.execute(
                "INSERT INTO uploads(id,user_id,original_name,stored_path,"
                    + "media_type,size_bytes,sha256,status,created_at,updated_at) VALUES("
                    + "'up1','u1','existing.pdf','owner/u1.pdf','application/pdf',1,'abc',"
                    + "'complete','2024-01-01T00:00:00Z','2024-01-01T00:00:00Z')"
            );
        }
    }
}
