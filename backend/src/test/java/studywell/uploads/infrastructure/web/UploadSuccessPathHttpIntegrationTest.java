package studywell.uploads.infrastructure.web;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayOutputStream;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.TestPropertySource;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

import studywell.TestContainersSupport;

@TestPropertySource(properties = "spring.config.import=")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class UploadSuccessPathHttpIntegrationTest {
    private static final String DATA_DIR = System.getProperty("java.io.tmpdir")
        + "/studywell-upload-http-" + UUID.randomUUID();
    private static final AtomicReference<String> OPENAI_BODY = new AtomicReference<>("");
    private static HttpServer openAiServer;
    private static String openAiBaseUrl;

    @LocalServerPort
    private int port;

    @Autowired
    private ObjectMapper json;

    private final HttpClient http = HttpClient.newBuilder()
        .connectTimeout(Duration.ofSeconds(5)).build();

    @BeforeAll
    static void startOpenAiFixture() throws Exception {
        openAiServer = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        openAiServer.createContext("/v1/responses", exchange -> {
            OPENAI_BODY.set(
                new String(
                    exchange.getRequestBody().readAllBytes(),
                    StandardCharsets.UTF_8
                )
            );
            byte[] response;
            try {
                response = responseFixture().getBytes(StandardCharsets.UTF_8);
            } catch (Exception ex) {
                exchange.sendResponseHeaders(500, -1);
                exchange.close();
                return;
            }
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, response.length);
            exchange.getResponseBody().write(response);
            exchange.close();
        });
        openAiServer.start();
        openAiBaseUrl = "http://127.0.0.1:" + openAiServer.getAddress().getPort() + "/v1";
    }

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) {
        TestContainersSupport.registerSpringProperties(registry);
        registry.add("studywell.data-dir", () -> DATA_DIR);
        registry.add("studywell.jwt-secret", () -> "success-path-test-secret-at-least-32-bytes");
        registry.add("MAX_UPLOAD_MB", () -> 3);
        registry.add("STATUS_POLL_MS", () -> 1379);
        registry.add("OPENAI_API_KEY", () -> "loopback-test-key");
        registry.add("OPENAI_MODEL", () -> "loopback-test-model");
        registry.add("OPENAI_BASE_URL", () -> openAiBaseUrl);
        registry.add("GEMINI_API_KEY", () -> "");
        registry.add("GEMINI_MODEL", () -> "");
    }

    @Test
    void multipartUploadFlowsThroughPreviewReviewPracticeAndOwnerChecks() throws Exception {
        String origin = "http://127.0.0.1:" + port;
        Auth owner = register(origin, "owner-" + UUID.randomUUID() + "@example.test");
        Auth other = register(origin, "other-" + UUID.randomUUID() + "@example.test");
        assertEquals(
            3 << 20,
            readJson(
                send("GET", "/api/config", origin, owner, null, null)
                    .body()
            ).get("maxUploadBytes")
        );
        byte[] source = {(byte) 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 4, 5, 6};

        var rejected = send(
            "POST",
            "/api/uploads",
            origin,
            owner,
            multipart(source, false),
            "multipart/form-data; boundary=StudyWellBoundary"
        );
        assertEquals(400, rejected.statusCode());
        assertEquals("provider_consent_required", readJson(rejected.body()).get("code"));
        assertEquals(List.of(), get(origin, owner, "/api/uploads").get("uploads"));

        HttpResponse<byte[]> created = send(
            "POST",
            "/api/uploads",
            origin,
            owner,
            multipart(source, true),
            "multipart/form-data; boundary=StudyWellBoundary"
        );
        assertEquals(201, created.statusCode());
        String uploadId = readJson(created.body()).get("id").toString();
        Map<String, Object> preview = awaitPreview(origin, owner, uploadId);
        assertEquals("openai", map(preview.get("preview")).get("provider"));

        Map<String, Object> providerRequest = readRawJson(OPENAI_BODY.get());
        assertEquals(false, providerRequest.get("store"));
        Map<?, ?> text = (Map<?, ?>) providerRequest.get("text");
        Map<?, ?> format = (Map<?, ?>) text.get("format");
        assertEquals(true, format.get("strict"));
        assertTrue(OPENAI_BODY.get().contains("data:image/png;base64,"));

        assertEquals(
            401,
            send("GET", "/api/uploads/" + uploadId + "/source", origin, null, null, null)
                .statusCode()
        );
        HttpResponse<byte[]> downloaded = send(
            "GET",
            "/api/uploads/" + uploadId + "/source",
            origin,
            owner,
            null,
            null
        );
        assertEquals(200, downloaded.statusCode());
        assertArrayEquals(source, downloaded.body());
        assertEquals(
            404,
            send(
                "GET",
                "/api/uploads/" + uploadId + "/source",
                origin,
                other,
                null,
                null
            ).statusCode()
        );

        for (String invalid : List.of("1", "\"true\"", "false", "null")) {
            assertEquals(
                400,
                send(
                    "POST",
                    "/api/uploads/" + uploadId + "/confirm",
                    origin,
                    owner,
                    ("{\"confirmed\":" + invalid + "}").getBytes(StandardCharsets.UTF_8),
                    "application/json"
                ).statusCode()
            );
        }

        for (String parts : List.of("null", "[{\"index\":4}]")) {
            String request = "{\"confirmed\":true,\"parts\":" + parts + "}";
            assertEquals(
                400,
                send(
                    "POST",
                    "/api/uploads/" + uploadId + "/confirm",
                    origin,
                    owner,
                    request.getBytes(StandardCharsets.UTF_8),
                    "application/json"
                ).statusCode()
            );
        }
        assertEquals(
            200,
            send(
                "POST",
                "/api/uploads/" + uploadId + "/confirm",
                origin,
                owner,
                "{\"confirmed\":true}".getBytes(StandardCharsets.UTF_8),
                "application/json"
            )
                .statusCode()
        );
        Map<String, Object> detail = readJson(
            send(
                "GET",
                "/api/uploads/" + uploadId,
                origin,
                owner,
                null,
                null
            ).body()
        );
        assertEquals(1379, detail.get("pollIntervalMs"));
        List<?> items = (List<?>) detail.get("items");
        assertEquals(1, items.size());
        String itemId = map(items.getFirst()).get("id").toString();
        String review = "{\"action\":\"approve\",\"number\":\"1\","
            + "\"prompt\":\"What is shown?\",\"options\":\"\",\"answer\":\"\","
            + "\"skill\":\"reading\",\"task_type\":\"short_answer\"}";
        assertEquals(
            200,
            send(
                "POST",
                "/api/items/" + itemId + "/review",
                origin,
                owner,
                review.getBytes(StandardCharsets.UTF_8),
                "application/json"
            ).statusCode()
        );

        String start = "{\"upload_id\":\"" + uploadId + "\",\"skill\":\"reading\","
            + "\"task_type\":\"short_answer\"}";
        HttpResponse<byte[]> started = send(
            "POST",
            "/api/practice/start",
            origin,
            owner,
            start.getBytes(StandardCharsets.UTF_8),
            "application/json"
        );
        assertEquals(201, started.statusCode());
        String sessionId = readJson(started.body()).get("sessionId").toString();
        String answer = "{\"item_id\":\"" + itemId + "\",\"answer\":\"My answer\"}";
        assertEquals(
            200,
            send(
                "POST",
                "/api/practice/session/" + sessionId + "/answer",
                origin,
                owner,
                answer.getBytes(StandardCharsets.UTF_8),
                "application/json"
            ).statusCode()
        );

        List<?> history = (List<?>) readJson(
            send(
                "GET",
                "/api/history",
                origin,
                owner,
                null,
                null
            ).body()
        ).get("rows");
        assertEquals(1, history.size());
        assertEquals("complete", map(history.getFirst()).get("status"));
    }

    @Test
    void combinesReviewedPartsAndKeepsSessionOrderAndOwnership() throws Exception {
        String origin = "http://127.0.0.1:" + port;
        Auth owner = register(origin, UUID.randomUUID() + "@example.test");
        Auth other = register(origin, UUID.randomUUID() + "@example.test");
        String first = importPart(origin, owner, "Reading 1");
        String second = importPart(origin, owner, "Reading 2");
        String exams = "/api/exams";
        assertEquals(401, send("GET", exams, origin, null, null, null).statusCode());
        assertEquals(List.of(), get(origin, other, exams).get("parts"));
        var parts = (List<?>) get(origin, owner, exams).get("parts");
        assertEquals(2, parts.size());
        var ids = parts.stream().map(p -> map(p).get("id").toString()).sorted().toList();
        var request = Map.of("title", "Reading", "stimulus_ids", ids);
        assertEquals(409, post(origin, other, exams, request).statusCode());
        assertEquals(
            400,
            post(
                origin,
                owner,
                exams,
                Map.of(
                    "title",
                    "X",
                    "stimulus_ids",
                    List.of(ids.getFirst(), ids.getFirst())
                )
            ).statusCode()
        );
        assertEquals(
            400,
            post(
                origin,
                owner,
                exams,
                Map.of(
                    "title",
                    "X",
                    "stimulus_ids",
                    List.of()
                )
            ).statusCode()
        );
        var response = post(origin, owner, exams, request);
        assertEquals(201, response.statusCode());
        String id = readJson(response.body()).get("id").toString();
        var entry = map(((List<?>) get(origin, owner, exams).get("exams")).getFirst());
        assertEquals(true, entry.get("ready"));
        var ordered = (List<?>) entry.get("parts");
        assertEquals(ids, ordered.stream().map(p -> map(p).get("id")).toList());
        var start = post(origin, owner, "/api/practice/start", Map.of("exam_id", id));
        assertEquals(201, start.statusCode());
        String session = "/api/practice/session/" + readJson(start.body()).get("sessionId");
        var items = (List<?>) get(origin, owner, session).get("items");
        assertEquals(
            ordered.stream().map(p -> map(p).get("upload_id")).toList(),
            items.stream().map(i -> map(i).get("upload_id")).toList()
        );
        assertEquals(404, send("DELETE", exams + "/" + id, origin, other, null, null).statusCode());
        assertEquals(204, send("DELETE", exams + "/" + id, origin, owner, null, null).statusCode());
        assertEquals("Reading", map(get(origin, owner, session).get("session")).get("exam_title"));
        assertEquals(201, post(origin, owner, exams, request).statusCode());
        assertEquals(
            200,
            send("DELETE", "/api/uploads/" + second, origin, owner, null, null).statusCode()
        );
        var remaining = get(origin, owner, exams);
        assertEquals(false, map(((List<?>) remaining.get("exams")).getFirst()).get("ready"));
        assertEquals(first, map(((List<?>) remaining.get("parts")).getFirst()).get("upload_id"));
        assertEquals(List.of(), get(origin, owner, "/api/history").get("rows"));
    }

    private String importPart(String origin, Auth auth, String title) throws Exception {
        byte[] png = {(byte) 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 4, 5, 6};
        var response = send(
            "POST",
            "/api/uploads",
            origin,
            auth,
            multipart(png, true),
            "multipart/form-data; boundary=StudyWellBoundary"
        );
        String id = readJson(response.body()).get("id").toString();
        awaitPreview(origin, auth, id);
        String path = "/api/uploads/" + id;
        assertEquals(
            200,
            post(
                origin,
                auth,
                path + "/confirm",
                Map.of(
                    "confirmed",
                    true,
                    "parts",
                    List.of(Map.of("index", 0, "title", title))
                )
            ).statusCode()
        );
        var result = post(origin, auth, path + "/approve-bulk", Map.of());
        assertEquals(1, readJson(result.body()).get("approved"));
        return id;
    }

    private Map<String, Object> get(String origin, Auth auth, String path) throws Exception {
        var response = send("GET", path, origin, auth, null, null);
        assertEquals(200, response.statusCode());
        return readJson(response.body());
    }

    private HttpResponse<byte[]> post(String origin, Auth auth, String path, Object body)
        throws Exception {
        return send("POST", path, origin, auth, json.writeValueAsBytes(body), "application/json");
    }

    private Auth register(String origin, String email) throws Exception {
        String body = "{\"email\":\"" + email + "\",\"displayName\":\"Upload Test\","
            + "\"password\":\"correct horse battery staple\"}";
        HttpResponse<byte[]> response = send(
            "POST",
            "/api/auth/register",
            origin,
            null,
            body.getBytes(StandardCharsets.UTF_8),
            "application/json"
        );
        assertEquals(201, response.statusCode());
        Map<String, Object> result = readJson(response.body());
        return new Auth(result.get("accessToken").toString(), result.get("csrfToken").toString());
    }

    private Map<String, Object> awaitPreview(String origin, Auth auth, String uploadId)
        throws Exception {
        long deadline = System.nanoTime() + Duration.ofSeconds(10).toNanos();
        while (System.nanoTime() < deadline) {
            HttpResponse<byte[]> response = send(
                "GET",
                "/api/uploads/" + uploadId,
                origin,
                auth,
                null,
                null
            );
            assertEquals(200, response.statusCode());
            Map<String, Object> detail = readJson(response.body());
            if ("preview".equals(detail.get("mode")))
                return detail;
            if ("failed".equals(map(detail.get("upload")).get("status"))) {
                throw new AssertionError(
                    "OpenAI fixture analysis failed: " + response.body().length
                );
            }
            Thread.sleep(25);
        }
        throw new AssertionError("Timed out waiting for AI preview");
    }

    private HttpResponse<byte[]> send(
        String method,
        String path,
        String origin,
        Auth auth,
        byte[] body,
        String contentType
    ) throws Exception {
        HttpRequest.Builder request = HttpRequest.newBuilder(URI.create(origin + path))
            .timeout(Duration.ofSeconds(10)).header("Origin", origin);
        if (auth != null) {
            request.header("Authorization", "Bearer " + auth.accessToken());
            request.header("X-CSRF-Token", auth.csrfToken());
        }
        if (contentType != null)
            request.header("Content-Type", contentType);
        request.method(
            method,
            body == null
                ? HttpRequest.BodyPublishers.noBody()
                : HttpRequest.BodyPublishers.ofByteArray(body)
        );
        return http.send(request.build(), HttpResponse.BodyHandlers.ofByteArray());
    }

    private byte[] multipart(byte[] file, boolean consent) throws Exception {
        ByteArrayOutputStream body = new ByteArrayOutputStream();
        writePart(
            body,
            "--StudyWellBoundary\r\nContent-Disposition: form-data; name=\"title\"\r\n"
                + "\r\nHTTP success fixture\r\n"
        );
        if (consent) {
            writePart(
                body,
                "--StudyWellBoundary\r\nContent-Disposition: form-data; "
                    + "name=\"allow_ai_processing\"\r\n\r\nyes\r\n"
            );
        }
        writePart(
            body,
            "--StudyWellBoundary\r\nContent-Disposition: form-data; "
                + "name=\"file\"; filename=\"fixture.png\"\r\nContent-Type: image/png\r\n\r\n"
        );
        body.write(file);
        writePart(body, "\r\n--StudyWellBoundary--\r\n");
        return body.toByteArray();
    }

    private static void writePart(ByteArrayOutputStream body, String value) throws Exception {
        body.write(value.getBytes(StandardCharsets.UTF_8));
    }

    private Map<String, Object> readJson(byte[] body) throws Exception {
        return json.readValue(body, new TypeReference<>() {
        });
    }

    private Map<String, Object> readRawJson(String value) throws Exception {
        return json.readValue(value, new TypeReference<>() {
        });
    }

    private static Map<String, Object> map(Object value) {
        return (Map<String, Object>) value;
    }

    private static String responseFixture() throws Exception {
        String text = "{\"document_title\":\"Loopback exam\",\"warnings\":[],"
            + "\"stimuli\":[{\"kind\":\"passage\",\"title\":\"Image prompt\","
            + "\"content\":\"Read the image\",\"source_ref\":{\"page\":\"\","
            + "\"line\":\"\",\"excerpt\":\"\"},\"groups\":[{\"instructions\":\"\","
            + "\"skill\":\"reading\",\"task_type\":\"short_answer\",\"source_ref\":{"
            + "\"page\":\"\",\"line\":\"\",\"excerpt\":\"\"},\"questions\":[{"
            + "\"number\":\"1\",\"prompt\":\"What is shown?\",\"options\":[],"
            + "\"answer_text\":\"\",\"source_ref\":{\"page\":\"\",\"line\":\"\","
            + "\"excerpt\":\"\"},\"answer_source_ref\":{\"page\":\"\",\"line\":\"\","
            + "\"excerpt\":\"\"}}]}]}]}";
        ObjectMapper mapper = new ObjectMapper();
        return "{\"id\":\"resp_loopback\",\"object\":\"response\","
            + "\"created_at\":1735689600,\"status\":\"completed\","
            + "\"model\":\"loopback-test-model\",\"output\":[{\"id\":\"msg_loopback\","
            + "\"type\":\"message\",\"role\":\"assistant\",\"status\":\"completed\","
            + "\"content\":[{\"type\":\"output_text\",\"text\":"
            + mapper.writeValueAsString(text) + ",\"annotations\":[]}]}]}";
    }

    @AfterAll
    static void stopOpenAiFixture() throws Exception {
        openAiServer.stop(0);
        Path root = Path.of(DATA_DIR);
        if (Files.exists(root)) {
            try (var files = Files.walk(root)) {
                for (Path file : files.sorted(java.util.Comparator.reverseOrder()).toList()) {
                    Files.deleteIfExists(file);
                }
            }
        }
    }

    private record Auth(String accessToken, String csrfToken) {
    }
}
