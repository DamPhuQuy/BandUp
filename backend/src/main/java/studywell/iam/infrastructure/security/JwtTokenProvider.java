package studywell.iam.infrastructure.security;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import com.auth0.jwt.JWT;
import com.auth0.jwt.algorithms.Algorithm;
import com.auth0.jwt.exceptions.JWTVerificationException;
import com.auth0.jwt.interfaces.JWTVerifier;

import studywell.iam.application.port.AccessTokenIssuer;

public final class JwtTokenProvider implements AccessTokenIssuer {

    private final Algorithm algorithm;
    private final String issuer;
    private final String audience;
    private final long accessTtlSeconds;
    private final JWTVerifier verifier;

    public JwtTokenProvider(
        Algorithm algorithm,
        String issuer,
        String audience,
        long accessTtlSeconds
    ) {
        if (algorithm == null || blank(issuer) || blank(audience) || accessTtlSeconds < 1) {
            throw new IllegalArgumentException(
                "JWT algorithm, issuer, audience and positive TTL are required"
            );
        }
        this.algorithm = algorithm;
        this.issuer = issuer;
        this.audience = audience;
        this.accessTtlSeconds = accessTtlSeconds;
        this.verifier = JWT.require(algorithm)
            .withIssuer(issuer)
            .withClaim("aud", audience)
            .withClaim("token_use", "access")
            .withClaim("exp", (claim, jwt) -> claim.asInstant() != null)
            .acceptIssuedAt(30)
            .build();
    }

    @Override
    public String issue(String subject, String csrf, String familyId, Instant issuedAt) {
        return JWT.create()
            .withIssuer(issuer)
            .withAudience(audience)
            .withJWTId(UUID.randomUUID().toString())
            .withSubject(subject)
            .withClaim("csrf", csrf)
            .withClaim("family", familyId)
            .withClaim("token_use", "access")
            .withIssuedAt(issuedAt)
            .withExpiresAt(issuedAt.plusSeconds(accessTtlSeconds))
            .sign(algorithm);
    }

    public Optional<AccessPrincipal> verify(String token) {
        if (token == null || token.length() > 4096)
            return Optional.empty();
        try {
            var jwt = verifier.verify(token);
            String subject = jwt.getSubject();
            String csrf = jwt.getClaim("csrf").asString();
            String family = jwt.getClaim("family").asString();
            if (blank(subject) || blank(csrf) || blank(family))
                return Optional.empty();
            return Optional.of(new AccessPrincipal(subject, csrf, family));
        } catch (JWTVerificationException exception) {
            return Optional.empty();
        }
    }

    private static boolean blank(String value) {
        return value == null || value.isBlank();
    }
}
