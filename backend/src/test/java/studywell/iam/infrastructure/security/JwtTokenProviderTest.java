package studywell.iam.infrastructure.security;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Instant;

import com.auth0.jwt.JWT;
import com.auth0.jwt.algorithms.Algorithm;
import org.junit.jupiter.api.Test;

class JwtTokenProviderTest {
    private final Algorithm algorithm = Algorithm.HMAC256("01234567890123456789012345678901");
    private final JwtTokenProvider provider =
        new JwtTokenProvider(algorithm, "issuer", "audience", 900);

    @Test
    void issuesVerifiableAccessPrincipalWithAudienceAndJti() {
        String token = provider.issue("user-1", "csrf-1", "family-1", Instant.now());
        var decoded = JWT.decode(token);
        assertEquals("audience", decoded.getAudience().get(0));
        assertNotNull(decoded.getId());
        assertEquals(
            new AccessPrincipal("user-1", "csrf-1", "family-1"),
            provider.verify(token).orElseThrow()
        );
    }

    @Test
    void rejectsTokensWithAnotherAudienceOrMissingRequiredClaims() {
        String wrongAudience = JWT.create().withIssuer("issuer").withAudience("other")
            .withSubject("user-1").withClaim("csrf", "csrf-1").withClaim("family", "family-1")
            .withClaim("token_use", "access").withIssuedAt(Instant.now())
            .withExpiresAt(Instant.now().plusSeconds(900)).sign(algorithm);
        String missingFamily = JWT.create().withIssuer("issuer").withAudience("audience")
            .withSubject("user-1").withClaim("csrf", "csrf-1").withClaim("token_use", "access")
            .withIssuedAt(Instant.now()).withExpiresAt(Instant.now().plusSeconds(900))
            .sign(algorithm);
        assertTrue(provider.verify(wrongAudience).isEmpty());
        assertTrue(provider.verify(missingFamily).isEmpty());
        assertTrue(provider.verify("x".repeat(4097)).isEmpty());
    }
}
