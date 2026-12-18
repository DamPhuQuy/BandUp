package studywell.iam.application.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;

import com.auth0.jwt.algorithms.Algorithm;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.support.TransactionTemplate;

import studywell.TestContainersSupport;
import studywell.iam.application.dto.TokenResult;
import studywell.iam.application.port.IamRepository;
import studywell.iam.application.usecase.IamUseCase;
import studywell.iam.infrastructure.security.JwtTokenProvider;
import studywell.iam.infrastructure.security.NodeScryptPasswordEncoder;
import studywell.shared.exception.DomainException;

@SpringBootTest(
    properties = {
        "spring.config.import=classpath:defaults.env[.properties]",
        "studywell.jwt-secret=test-only-signing-key-32-bytes-long",
        "studywell.data-dir=${java.io.tmpdir}/studywell-iam-service-${random.uuid}"
    })
class IamServiceTest {
    private static final String TEST_KEY = "test-only-signing-key-32-bytes-long";
    @Autowired
    IamUseCase iam;
    @Autowired
    JdbcTemplate jdbc;
    @Autowired
    TransactionTemplate transactions;
    @Autowired
    IamRepository repository;

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) {
        TestContainersSupport.registerSpringProperties(registry);
    }

    @Test
    void registrationRollsBackAccountAndRefreshTokenWhenSigningFails() {
        var userCount = jdbc.queryForObject("SELECT COUNT(*) FROM users", Integer.class);
        var tokenCount = jdbc.queryForObject("SELECT COUNT(*) FROM refresh_tokens", Integer.class);
        var brokenSigner = new IamService(
            repository,
            transactions,
            new JwtTokenProvider(Algorithm.HMAC256(TEST_KEY), "test", "web", Long.MAX_VALUE),
            new NodeScryptPasswordEncoder(),
            24
        );
        assertThrows(
            ArithmeticException.class,
            () -> brokenSigner.register(
                "rollback@example.com",
                "Test",
                "correct horse battery staple"
            )
        );
        assertEquals(userCount, jdbc.queryForObject("SELECT COUNT(*) FROM users", Integer.class));
        assertEquals(
            tokenCount,
            jdbc.queryForObject("SELECT COUNT(*) FROM refresh_tokens", Integer.class)
        );
    }

    @Test
    void duplicateRegistrationKeepsTheExistingLogin() {
        var original = iam.register("existing@example.com", "First", "initial password");
        var duplicate = assertThrows(
            DomainException.class,
            () -> iam.register("EXISTING@example.com", "Other", "different password")
        );
        assertEquals("email_unavailable", duplicate.code());
        assertEquals(original.user(), iam.login("existing@example.com", "initial password").user());
    }

    @Test
    void refreshReplayRevokesItsFamilyAcrossServiceInstancesOnly() {
        TokenResult first = iam.register(
            "replay@example.com",
            "Learner",
            "correct horse battery staple"
        );
        TokenResult otherDevice = iam.login(
            "replay@example.com",
            "correct horse battery staple"
        );
        TokenResult rotated = iam.refresh(first.refreshToken());
        IamService secondInstance = createService();

        assertNotNull(secondInstance.findActiveUser(rotated.user().id(), rotated.familyId()));
        assertNull(iam.refresh(first.refreshToken()));
        assertNull(secondInstance.findActiveUser(rotated.user().id(), rotated.familyId()));
        assertNotNull(
            secondInstance.findActiveUser(otherDevice.user().id(), otherDevice.familyId())
        );
        iam.logout(otherDevice.familyId());
        assertNull(secondInstance.findActiveUser(otherDevice.user().id(), otherDevice.familyId()));
    }

    @Test
    void verifiesExistingNodeScryptEncodingWithUtf8Password() {
        jdbc.update(
            "INSERT INTO users(id,email,display_name,password_hash,created_at) "
                + "VALUES(?,?,?,?,?)",
            "legacy",
            "scrypt@example.com",
            "Legacy",
            "scrypt$32768$8$3$000102030405060708090a0b0c0d0e0f$"
                + "c7136c6c917c17011e59e7dac61ad9e4d0d76783418939b4806d2e4537bc8733",
            "2024-01-01T00:00:00Z"
        );

        assertEquals(
            "legacy",
            iam.login(
                "scrypt@example.com",
                "StudyWell-legacy-fixture-Đ"
            ).user().id()
        );
    }

    @Test
    void concurrentRefreshesSerializeAndTreatTheLoserAsReuse() throws Exception {
        TokenResult original = iam.register(
            "race@example.com",
            "Race",
            "correct horse battery staple"
        );
        IamService secondInstance = createService();
        var pool = Executors.newFixedThreadPool(2);
        var start = new CyclicBarrier(2);
        try {
            var first = pool.submit(() -> {
                start.await();
                return iam.refresh(original.refreshToken());
            });
            var second = pool.submit(() -> {
                start.await();
                return secondInstance.refresh(original.refreshToken());
            });
            TokenResult firstResult = first.get();
            TokenResult secondResult = second.get();
            assertEquals(
                1,
                java.util.stream.Stream.of(firstResult, secondResult)
                    .filter(java.util.Objects::nonNull).count()
            );
            TokenResult rotated = firstResult == null ? secondResult : firstResult;
            assertNull(iam.findActiveUser(rotated.user().id(), rotated.familyId()));
        } finally {
            pool.shutdownNow();
        }
    }

    private IamService createService() {
        return new IamService(
            repository,
            transactions,
            new JwtTokenProvider(Algorithm.HMAC256(TEST_KEY), "test", "web", 900),
            new NodeScryptPasswordEncoder(),
            24
        );
    }
}
