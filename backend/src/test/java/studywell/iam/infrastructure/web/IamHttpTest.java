package studywell.iam.infrastructure.web;

import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Instant;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import jakarta.servlet.http.Cookie;

import com.auth0.jwt.JWT;
import com.auth0.jwt.algorithms.Algorithm;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;
import tools.jackson.databind.ObjectMapper;

import studywell.TestContainersSupport;
import studywell.iam.application.usecase.IamUseCase;

@TestPropertySource(properties = "spring.config.import=classpath:defaults.env[.properties]")
@SpringBootTest(properties = "SWAGGER_ENABLED=true")
@AutoConfigureMockMvc
class IamHttpTest {
    private static final String DATA = System.getProperty("java.io.tmpdir")
        + "/studywell-iam-http-" + UUID.randomUUID();

    private static final String TEST_KEY = "test-only-signing-key-32-bytes-long";

    @Autowired
    JdbcTemplate jdbc;

    @Autowired
    IamUseCase iam;

    @Autowired
    MockMvc mvc;

    @Autowired
    ObjectMapper json;

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) {
        TestContainersSupport.registerSpringProperties(registry);
        registry.add("studywell.jwt-issuer", () -> "test");
        registry.add("studywell.jwt-audience", () -> "web");
        registry.add("studywell.data-dir", () -> DATA);
        registry.add("studywell.jwt-secret", () -> TEST_KEY);
    }

    @Test
    void mutationsRequireOriginAndCsrfAndLogoutRevokesJwtImmediately() throws Exception {
        MockHttpServletResponse registration = mvc.perform(
            post("/api/auth/register")
                .header("Origin", "http://localhost")
                .header("Host", "localhost")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"email\":\"http@example.com\","
                        + "\"displayName\":\"HTTP Learner\","
                        + "\"password\":\"correct horse battery staple\"}"
                )
        )
            .andExpect(status().isCreated())
            .andReturn().getResponse();
        Map<String, Object> body = json.readValue(
            registration.getContentAsString(),
            new tools.jackson.core.type.TypeReference<>() {
            }
        );
        String accessToken = (String) body.get("accessToken");
        String csrfToken = (String) body.get("csrfToken");
        String cookie = registration.getHeader("Set-Cookie");
        String refresh = cookie.substring(cookie.indexOf('=') + 1, cookie.indexOf(';'));

        mvc.perform(
            post("/api/auth/logout")
                .header("Origin", "http://evil.example")
                .header("Host", "localhost")
                .header("Authorization", "Bearer " + accessToken)
                .header("X-CSRF-Token", csrfToken)
                .cookie(new Cookie("lp_refresh_token", refresh))
                .contentType(MediaType.APPLICATION_JSON).content("{}")
        )
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.code").value("origin_rejected"));
        mvc.perform(
            post("/api/auth/logout")
                .header("Origin", "http://localhost")
                .header("Host", "localhost")
                .header("Authorization", "Bearer " + accessToken)
                .contentType(MediaType.APPLICATION_JSON).content("{}")
        )
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.code").value("csrf_rejected"));
        mvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + accessToken))
            .andExpect(status().isOk());

        mvc.perform(
            post("/api/auth/logout")
                .header("Origin", "http://localhost")
                .header("Host", "localhost")
                .header("Authorization", "Bearer " + accessToken)
                .header("X-CSRF-Token", csrfToken)
                .cookie(new Cookie("lp_refresh_token", refresh))
                .contentType(MediaType.APPLICATION_JSON).content("{}")
        )
            .andExpect(status().isOk());
        mvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + accessToken))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.code").value("authentication_required"));
        assertTrue(registration.getHeader("Set-Cookie").contains("HttpOnly"));
    }

    @Test
    void acceptsLegacyHs256TokenWithStringAudience() throws Exception {
        jdbc.update(
            "INSERT INTO users(id,email,display_name,password_hash,created_at) VALUES(?,?,?,?,?)",
            "user",
            "legacy@example.com",
            "Legacy",
            "unused",
            "now"
        );
        jdbc.update(
            "INSERT INTO refresh_tokens(token_hash,family_id,user_id,expires_at,created_at) "
                + "VALUES(?,?,?,?,?)",
            "hash",
            "family",
            "user",
            4102444800L,
            "now"
        );
        String legacyToken = "eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9."
            + "eyJzdWIiOiJ1c2VyIiwiYXVkIjoid2ViIiwianRpIjoiOGFkZmM5MzktZTQ5NS00Mzc2LW"
            + "FkYjYtYTM1MzRlY2I5NDA2IiwiZmFtaWx5IjoiZmFtaWx5IiwiZXhwIjo0MTAyNDQ0ODAw"
            + "LCJjc3JmIjoiY3NyZiIsImlzcyI6InRlc3QiLCJpYXQiOjE3MDAwMDAwMDAsInRva2VuX3"
            + "VzZSI6ImFjY2VzcyJ9."
            + "otkbCXBApPl3h5Xx-CoXa6DSLiCgVr2xMCwWJYUHhH8";
        mvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + legacyToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.user.id").value("user"))
            .andExpect(jsonPath("$.csrfToken").value("csrf"));
    }

    @Test
    void rejectsExpiredTokensAndTokensSignedWithAnotherKey() throws Exception {
        var session =
            iam.register("learner@example.com", "Learner", "correct horse battery staple");
        var token =
            JWT.create().withIssuer("test").withAudience("web").withSubject(session.user().id())
                .withClaim("csrf", session.csrfToken()).withClaim("family", session.familyId())
                .withClaim("token_use", "access");
        String expired =
            token.withExpiresAt(Instant.now().minusSeconds(1)).sign(Algorithm.HMAC256(TEST_KEY));
        String wrongKey = token.withExpiresAt(Instant.now().plusSeconds(300))
            .sign(Algorithm.HMAC256("another-test-only-key-at-least-32-bytes"));
        for (String invalid : new String[]{expired, wrongKey}) {
            mvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + invalid))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("authentication_required"));
        }
    }

    @Test
    void openApiDescribesAllThreeFeaturesWhenEnabled() throws Exception {
        mvc.perform(get("/v3/api-docs"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.paths['/api/auth/register'].post").exists())
            .andExpect(jsonPath("$.paths['/api/uploads'].post").exists())
            .andExpect(
                jsonPath("$.paths['/api/practice/start'].post.security[0].bearer").isArray()
            );
    }

    @Test
    void everyPrivateRouteRequiresAuthentication(
        @Autowired
        @Qualifier("requestMappingHandlerMapping")
        RequestMappingHandlerMapping mappings
    ) throws Exception {
        var publicEndpoints = Set.of(
            "GET /api/config",
            "POST /api/auth/register",
            "POST /api/auth/login",
            "POST /api/auth/refresh"
        );
        for (var mapping : mappings.getHandlerMethods().keySet()) {
            for (String path : mapping.getPatternValues()) {
                if (!path.startsWith("/api/"))
                    continue;
                var methods = mapping.getMethodsCondition().getMethods();
                assertTrue(!methods.isEmpty(), path);
                for (var method : methods) {
                    if (publicEndpoints.contains(method + " " + path))
                        continue;
                    String url = path.replaceAll("\\{[^}]+}", UUID.randomUUID().toString());
                    mvc.perform(
                        request(HttpMethod.valueOf(method.name()), url)
                            .header("Origin", "http://localhost").header("Host", "localhost")
                    )
                        .andExpect(status().isUnauthorized())
                        .andExpect(jsonPath("$.code").value("authentication_required"));
                }
            }
        }
    }

    @Test
    void securityRulesDistinguishPublicProtectedAndUnknownRoutes() throws Exception {
        for (String path : new String[]{"/health", "/api/config"}) {
            mvc.perform(get(path)).andExpect(status().isOk());
        }
        for (String path : new String[]{"/api/auth/me", "/api/uploads", "/api/items/id/review",
            "/api/practice/options", "/api/history", "/api/auth/login"}) {
            mvc.perform(get(path)).andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("authentication_required"));
        }
        for (String path : new String[]{"/api/no-such-route", "/api/items", "/api/practice"}) {
            mvc.perform(get(path)).andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("not_found"));
        }
        mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON).content("{}"))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.code").value("origin_rejected"));
    }

    @Test
    void missingNullAndNonStringCredentialsUseTheExistingErrors() throws Exception {
        for (String body : new String[]{"{}", "{\"password\":null}",
            "{\"email\":{},\"password\":[]}"}) {
            mvc.perform(
                post("/api/auth/login")
                    .header("Origin", "http://localhost").header("Host", "localhost")
                    .contentType(MediaType.APPLICATION_JSON).content(body)
            )
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("invalid_credentials"));
        }
        mvc.perform(
            post("/api/auth/register")
                .header("Origin", "http://localhost").header("Host", "localhost")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"email\":\"fields@example.com\",\"displayName\":42,"
                        + "\"password\":\"correct horse battery staple\"}"
                )
        )
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.code").value("invalid_registration"));
    }

    @Test
    void invalidRegistrationTypesKeepTheirValidationErrorAndOversizedBodiesAreRejected()
        throws Exception {
        mvc.perform(
            post("/api/auth/register")
                .header("Origin", "http://localhost").header("Host", "localhost")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"email\":42,\"displayName\":\"Learner\","
                        + "\"password\":\"correct horse battery staple\"}"
                )
        )
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.code").value("invalid_registration"));

        mvc.perform(
            post("/api/auth/login")
                .header("Origin", "http://localhost").header("Host", "localhost")
                .contentType(MediaType.APPLICATION_JSON).content("[]")
        )
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.code").value("invalid_json"));

        mvc.perform(
            post("/api/auth/register")
                .header("Origin", "http://localhost").header("Host", "localhost")
                .contentType(MediaType.APPLICATION_JSON)
                .content("x".repeat(256 * 1024 + 1))
        )
            .andExpect(status().isPayloadTooLarge())
            .andExpect(jsonPath("$.code").value("request_too_large"));
    }

    @Test
    void refreshRotatesCookieAndInvalidRefreshClearsIt() throws Exception {
        MockHttpServletResponse registration = mvc.perform(
            post("/api/auth/register")
                .header("Origin", "http://localhost").header("Host", "localhost")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"email\":\"cookie@example.com\","
                        + "\"displayName\":\"Cookie Learner\","
                        + "\"password\":\"correct horse battery staple\"}"
                )
        )
            .andExpect(status().isCreated()).andReturn().getResponse();
        String initialCookie = registration.getHeader("Set-Cookie");
        assertTrue(hasCookieAttribute(initialCookie, "Path=/api/auth"));
        assertTrue(hasCookieAttribute(initialCookie, "HttpOnly"));
        assertTrue(hasCookieAttribute(initialCookie, "SameSite=Strict"));
        assertTrue(hasCookieAttribute(initialCookie, "Max-Age="));
        String initial = initialCookie.substring(
            initialCookie.indexOf('=') + 1,
            initialCookie.indexOf(';')
        );

        MockHttpServletResponse rotated = mvc.perform(
            post("/api/auth/refresh")
                .header("Origin", "http://localhost").header("Host", "localhost")
                .cookie(new Cookie("lp_refresh_token", initial))
        )
            .andExpect(status().isOk()).andReturn().getResponse();
        String rotatedCookie = rotated.getHeader("Set-Cookie");
        String replacement = rotatedCookie.substring(
            rotatedCookie.indexOf('=') + 1,
            rotatedCookie.indexOf(';')
        );
        assertTrue(!initial.equals(replacement));
        assertTrue(hasCookieAttribute(rotatedCookie, "Path=/api/auth"));
        assertTrue(hasCookieAttribute(rotatedCookie, "HttpOnly"));
        assertTrue(hasCookieAttribute(rotatedCookie, "SameSite=Strict"));

        mvc.perform(
            post("/api/auth/refresh")
                .header("Origin", "http://localhost").header("Host", "localhost")
                .cookie(new Cookie("lp_refresh_token", "invalid"))
        )
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.code").value("refresh_token_invalid"))
            .andExpect(
                result -> assertTrue(
                    hasCookieAttribute(
                        result.getResponse().getHeader("Set-Cookie"),
                        "Max-Age=0"
                    )
                )
            );
    }

    private static boolean hasCookieAttribute(String cookie, String expected) {
        return java.util.Arrays.stream(cookie.split(";"))
            .map(String::trim).anyMatch(
                attribute -> attribute.equalsIgnoreCase(expected)
                    || (expected.endsWith("=") && attribute.startsWith(expected))
            );
    }
}
