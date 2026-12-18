package studywell.uploads.infrastructure.analysis;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicInteger;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

import studywell.shared.model.QuestionMetadata;

class ProviderDocumentAnalyzerTest {
    @Test
    void usesPrivateStrictResponsesRequestAndDisablesRetries() throws Exception {
        AtomicInteger requests = new AtomicInteger();
        AtomicReferenceBody body = new AtomicReferenceBody();
        AtomicReferenceBody authorization = new AtomicReferenceBody();
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/v1/responses", exchange -> {
            requests.incrementAndGet();
            authorization.value = exchange.getRequestHeaders().getFirst("Authorization");
            body.value =
                new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(500, 0);
            exchange.close();
        });
        server.start();
        try {
            String base = "http://127.0.0.1:" + server.getAddress().getPort() + "/v1";
            ProviderDocumentAnalyzer analyzer = new ProviderDocumentAnalyzer(
                new ObjectMapper(),
                "test-key",
                "mock-model",
                base,
                "",
                "",
                "http://127.0.0.1:9/v1beta",
                2,
                10,
                1234,
                0.2
            );
            assertThrows(
                UploadAnalysisQueue.UploadAnalysisException.class,
                () -> analyzer.analyze(new byte[]{1, 2, 3}, "scan.png", "image/png")
            );
            assertEquals(1, requests.get());
            assertEquals("Bearer test-key", authorization.value);
            var json = new ObjectMapper();
            var request = json.readTree(body.value);
            assertEquals(false, request.get("store").asBoolean());
            assertEquals(1234, request.get("max_output_tokens").asInt());
            var format = request.at("/text/format");
            assertTrue(format.get("strict").asBoolean());
            var group = format.at(
                "/schema/properties/stimuli/items/properties/groups/items/properties"
            );
            assertEquals(json.valueToTree(QuestionMetadata.SKILLS), group.at("/skill/enum"));
            assertEquals(
                json.valueToTree(QuestionMetadata.TASK_TYPES),
                group.at("/task_type/enum")
            );
            String serialized = body.value;
            assertTrue(serialized.contains("data:image/png;base64,AQID"));
            assertTrue(serialized.contains("exam_extraction"));
            assertEquals("input_image", request.at("/input/1/content/1/type").asString());
            assertEquals("high", request.at("/input/1/content/1/detail").asString());

            server.removeContext("/v1/responses");
            server.createContext("/v1/responses", exchange -> {
                body.value = new String(
                    exchange.getRequestBody().readAllBytes(),
                    StandardCharsets.UTF_8
                );
                byte[] result = """
                    {"status":"completed","output":[{"type":"message",
                    "content":[{"type":"refusal","refusal":"declined"}]}]}
                    """.getBytes(StandardCharsets.UTF_8);
                exchange.sendResponseHeaders(200, result.length);
                exchange.getResponseBody().write(result);
                exchange.close();
            });
            var error = assertThrows(
                UploadAnalysisQueue.UploadAnalysisException.class,
                () -> analyzer.analyze(new byte[]{1, 2, 3}, "paper.pdf", "application/pdf")
            );
            assertTrue(error.code().contains("openai:refusal"));
            var file = json.readTree(body.value).at("/input/1/content/1");
            assertEquals("input_file", file.get("type").asString());
            assertEquals("paper.pdf", file.get("filename").asString());
            assertEquals("data:application/pdf;base64,AQID", file.get("file_data").asString());
            assertEquals("high", file.get("detail").asString());
        } finally {
            server.stop(0);
        }
    }

    @Test
    void fallsBackToGeminiAndExtractsDocxTextLocally() throws Exception {
        AtomicReferenceBody geminiBody = new AtomicReferenceBody();
        AtomicInteger openAiRequests = new AtomicInteger();
        HttpServer openAi = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        openAi.createContext("/v1/responses", exchange -> {
            openAiRequests.incrementAndGet();
            exchange.sendResponseHeaders(503, -1);
            exchange.close();
        });
        HttpServer gemini = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        gemini.createContext("/v1beta/models/mock-gemini:generateContent", exchange -> {
            geminiBody.value = new String(
                exchange.getRequestBody().readAllBytes(),
                StandardCharsets.UTF_8
            );
            byte[] result = ("{\"candidates\":[{\"finishReason\":\"STOP\",\"content\":{"
                + "\"parts\":[{\"text\":" + jsonString(extractionJson()) + "}]}}]}")
                .getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, result.length);
            exchange.getResponseBody().write(result);
            exchange.close();
        });
        openAi.start();
        gemini.start();
        try {
            ProviderDocumentAnalyzer analyzer = new ProviderDocumentAnalyzer(
                new ObjectMapper(),
                "test-openai",
                "mock-openai",
                "http://127.0.0.1:" + openAi.getAddress().getPort()
                    + "/v1",
                "test-gemini",
                "mock-gemini",
                "http://127.0.0.1:" + gemini.getAddress().getPort() + "/v1beta",
                2,
                10,
                1234,
                0.2
            );
            var result = analyzer.analyze(
                docx(),
                "source.docx",
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            );
            assertEquals("gemini", result.get("provider"));
            assertEquals("mock-gemini", result.get("model"));
            assertEquals(1, openAiRequests.get());
            assertTrue(geminiBody.value.contains("Hello from the DOCX source"));
        } finally {
            openAi.stop(0);
            gemini.stop(0);
        }
    }

    private static byte[] docx() throws Exception {
        java.io.ByteArrayOutputStream bytes = new java.io.ByteArrayOutputStream();
        try (java.util.zip.ZipOutputStream zip = new java.util.zip.ZipOutputStream(bytes)) {
            zip.putNextEntry(new java.util.zip.ZipEntry("[Content_Types].xml"));
            zip.write("<Types/>".getBytes(StandardCharsets.UTF_8));
            zip.closeEntry();
            zip.putNextEntry(new java.util.zip.ZipEntry("word/document.xml"));
            zip.write(
                ("<w:document xmlns:w=\"urn:word\"><w:body><w:p><w:r><w:t>"
                    + "Hello from the DOCX source</w:t></w:r></w:p></w:body></w:document>")
                    .getBytes(StandardCharsets.UTF_8)
            );
            zip.closeEntry();
        }
        return bytes.toByteArray();
    }

    private static String extractionJson() {
        return "{\"document_title\":\"Sample\",\"warnings\":[],\"stimuli\":["
            + "{\"kind\":\"passage\",\"title\":\"Text\",\"content\":\"Text\","
            + "\"source_ref\":{\"page\":\"\",\"line\":\"\",\"excerpt\":\"\"},"
            + "\"groups\":[]}]}";
    }

    private static String jsonString(String value) {
        try {
            return new ObjectMapper().writeValueAsString(value);
        } catch (RuntimeException ex) {
            throw new IllegalStateException(ex);
        }
    }

    private static final class AtomicReferenceBody {
        private volatile String value = "";
    }
}
