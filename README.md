# Studywell — upload, review, and practice

Studywell helps independent English learners, including IELTS candidates, practice with their own materials. Upload a passage or a full exam, check the questions extracted by AI, then reuse them for short drills or combine parts from several documents into a custom exam.

[Product guide](PRODUCT.md) · [Technical blueprint in Vietnamese](docs/blueprint.md) · [Six system diagrams (SVG)](docs/diagrams/) · [Build the A3 PDF](docs/blueprint.md#cập-nhật-bản-vẽ)

## From upload to practice

1. In **Library**, choose a PDF, DOCX, PNG, or JPEG. Review [what the AI provider receives](#ai-extraction-and-confirmation-flow), give consent, and select **Upload and analyze**.
2. Compare the preview with the original. Select the parts and question groups to keep, rename parts if needed, then choose **Confirm and save**. This saves the selected questions for review.
3. Check the wording, choices, and answer keys. Use **Approve for practice** on each question or **Bulk approve** for eligible questions. Resolve any remaining issues. The document becomes available once all imported questions are approved.
4. In **Practice**, choose **Single part** or **Entire document**. Use **By question type** to filter by skill and question type, or **Custom exam** to arrange parts from different documents.
5. Open **History** to compare sessions. Studywell saves answers even when the answer key is missing. Only answers with a key count toward the score. Studywell does not estimate IELTS bands or difficulty.

## Getting started

Run commands from the repository root unless indicated otherwise. If you have data from a Node or Cloudflare deployment, [read the migration notes](#upgrading-from-node-or-cloudflare) before starting.

| Setup | What runs on your machine | Default URL |
| --- | --- | --- |
| [Docker Compose](#run-with-docker-spring-boot) | Docker serves the built React app through Nginx and runs the API, PostgreSQL, and Redis. | [127.0.0.1:8000](http://127.0.0.1:8000) |
| [Docker development](#run-the-dev-profile-in-docker) | Vite reloads frontend changes and Compose Watch rebuilds the backend. | [127.0.0.1:5173](http://127.0.0.1:5173) |
| [Local development](#run-locally) | Run Spring Boot and Vite against your own PostgreSQL and Redis services. | [127.0.0.1:5173](http://127.0.0.1:5173) |

For a new installation, copy [`.env.example`](.env.example) to `.env` in the repository root. Set `DB_PASSWORD` and generate a value for `JWT_SECRET` with `openssl rand -base64 48`. Keep both values unchanged on existing installations. Never commit `.env`.

To analyze documents, set `OPENAI_API_KEY`, `GEMINI_API_KEY`, or both. Override the default models with `OPENAI_MODEL` and `GEMINI_MODEL` if needed.

## Run with Docker (Spring Boot)

Exported variables take precedence over `.env`. [docker-compose.yml](docker-compose.yml) defines the services, their defaults and the variables passed to Spring Boot under `web.environment`.

```bash
docker compose config --quiet
docker compose up --build -d --wait
```

Open [Studywell](http://127.0.0.1:8000) or check [`/health`](http://127.0.0.1:8000/health) for `"ok": true`. Adjust the address if you changed `APP_HOST` or `APP_PORT`. Nginx proxies API and health requests to Spring Boot.

Run `docker compose down` to stop the stack. PostgreSQL, Redis, and uploaded files remain in separate named volumes.

Both Docker targets in [backend/Dockerfile](backend/Dockerfile) run Java 25 with Compact Object Headers. Run `docker compose build web` to build the backend alone.

The default `runtime` target creates a Project Leyden AOT cache at `/app/app.aot` using the same JRE and extracted application as the final image. Training runs offline with a 512 MiB heap limit and placeholder credentials. JDBC metadata access and migrations are disabled during training. At startup the deployed service uses the normal environment, runs Liquibase and validates the schema. Rebuild the image when changing the application or JRE to regenerate the cache.

## Run the dev profile in Docker

[docker-compose.dev.yml](docker-compose.dev.yml) reuses the database, Redis and backend services from [docker-compose.yml](docker-compose.yml). Set `DB_PASSWORD` and `JWT_SECRET` in `.env` as above, then run

```bash
docker compose -f docker-compose.dev.yml --profile dev up --build --watch
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173) unless you changed `DEV_HOST` or `DEV_PORT`. Vite reloads frontend source changes and proxies `/api` and `/health` to Spring Boot. Compose Watch rebuilds the backend when `backend/src/main` or `backend/build.gradle.kts` changes. For a background run without backend file watching, replace `--watch` with `-d --wait`.

The `bandup-dev` project uses the `dev` target to skip AOT training during rebuilds, sets `SPRING_PROFILES_ACTIVE=dev` and has separate PostgreSQL, Redis and upload volumes. It always connects to its own PostgreSQL service, even if `.env` sets `DB_URL`. Only Vite publishes a host port. AI uploads still use any provider keys configured in `.env`.

Stop the dev stack and keep its data with the following command.

```bash
docker compose -f docker-compose.dev.yml --profile dev down
```

## Run locally

Use JDK 25, Node.js 26, and npm 10 or newer. Start PostgreSQL and Redis locally. The Docker setup uses PostgreSQL 16 and Redis 7. Create the database and user specified in `.env` (both default to `studywell`) and give that user permission to create the schema objects.

Configure the service addresses and credentials in the root `.env`. Spring reads it as a Java properties file. Use unquoted values as in the sample, or export credentials through the process environment. See [application.yaml](backend/src/main/resources/application.yaml) and [vite.config.ts](frontend/vite.config.ts) for defaults.

Start the API in one terminal.

```bash
./backend/gradlew -p backend bootRun
```

Start Vite in another terminal. The npm manifest, lockfile, TypeScript and Vite configuration, and installed dependencies all live in [frontend/](frontend/).

```bash
cd frontend
npm ci
npm run dev
```

Open the address set by `DEV_HOST` and `DEV_PORT`. Vite forwards `/api` and `/health` to the configured app host and port. Set `DEV_PROXY_URL` to target another server.

Spring connects using `DB_HOST`, `DB_PORT`, and `DB_NAME` locally. The default Compose stack targets its `postgres` service. Set `DB_URL` to override the JDBC connection string in either setup. The Docker dev profile always uses its own database.

`GET /api/config` reports the effective file limit to React. The defaults allow a 20 MiB file in a 21 MiB request. Keep `MAX_REQUEST_MB` above `MAX_UPLOAD_MB` to allow room for multipart headers and form fields. Spring and Nginx apply the same request limit.

## Upgrading from Node or Cloudflare

Back up the database and original uploads before switching runtimes. The previous Node deployment used SQLite on the data volume. Docker Compose reuses that volume for files and creates a separate PostgreSQL volume. Liquibase can adopt a compatible PostgreSQL schema. It does not import accounts, questions or practice history from SQLite or D1. Migrate those records and verify file paths and ownership before switching traffic.

Replace legacy `LP_*` settings with the names in [`.env.example`](.env.example). For example, use `APP_PORT` for the former `LP_PORT` and `MAX_UPLOAD_MB` for `LP_MAX_UPLOAD_MB`.

## AI extraction and confirmation flow

- Uploads require consent to send the source document for analysis. Automatic and manual retries can send the source again.
- Studywell tries OpenAI first when configured. It can use Gemini if OpenAI is unavailable or the request or schema validation fails.
- Studywell sends the full PDF or image to each provider it calls. For DOCX, OpenAI receives the original document and Gemini receives the filename and text extracted from Word paragraphs and tables, excluding embedded images.
- The application validates the structured result and stores it in a private preview file. The owner reviews the nested stimulus → question-group → question preview and explicitly confirms it before extracted content is written to PostgreSQL. Each question still needs review and approval before practice.
- If both providers fail, the upload remains available with a retry action. API keys are read from environment variables and are never returned to the browser or stored in the database/preview.

The model output is a human-review preview. Schema validation does not establish that every question, answer, or source reference is correct. Review it against the original file before confirming.

## Importing a passage and building a practice exam

Use **Select only this part** to import a single passage. Selection happens after AI analysis and leaves the private original intact. Confirming discards the preview. To import a skipped part later, upload the source again.

A custom exam references up to 300 distinct parts and 2,000 questions in the order you choose. Deleting a custom exam preserves its sources and sessions. **Deleting a source** removes practice sessions containing its questions and makes linked exams unavailable.

- `POST /api/uploads/{id}/confirm` accepts `{"confirmed":true,"parts":[{"index":1,"title":"Reading Passage 2","group_indices":[0,1]}]}`. Indices refer to the zero-based preview arrays. Omit `group_indices` for every group in the part, or omit `parts` for full import.
- `GET /api/exams` lists available parts from completed uploads and saved exams for the current account. Use `POST /api/exams` with `{"title":"Reading","stimulus_ids":["…","…"]}` to save an order, or `DELETE /api/exams/{id}` to remove it.
- `POST /api/practice/start` accepts `{"stimulus_id":"…"}`, `{"exam_id":"…"}`, `{"upload_id":"…","scope":"all"}`, or `{"upload_id":"…","skill":"…","task_type":"…"}`. Use `GET /api/practice/options` to find available filters.

## Frontend checks

From the repository root, install the locked dependencies, run the TypeScript check and frontend tests, then build the app into `frontend/dist/`.

```bash
npm --prefix frontend ci
npm --prefix frontend test
npm --prefix frontend run build
```

## Backend structure and checks

The backend follows the [GDSC Spring Boot module layout](https://github.com/dscdut/java-spring-boilerplate/tree/3e1eebd). The Gradle wrapper runs with Java 25. Tests require Docker for temporary PostgreSQL and Redis containers.

```bash
./backend/gradlew -p backend clean check bootJar
```

Run `java -jar backend/build/libs/app.jar` from the repository root so Spring can load local overrides. Run `./backend/gradlew -p backend spotlessApply` to format Java. Spotless checks the 100-character limit, and ArchUnit checks the dependency rules.

Production code lives in `backend/src/main/java/studywell`.

- `bootstrap` wires Spring Security and translates application errors to the existing HTTP contract. `shared` contains common configuration, headers and exception types.
- `iam` handles accounts, JWTs and refresh rotation. Spring Data JPA maps users and refresh tokens to the existing tables. MapStruct maps accounts to public user records.
- `uploads` owns file storage, provider calls, Redis Streams analysis, preview confirmation and review. `exams` stores ordered references to reviewed parts. `practice` owns sessions, grading and history. These modules use JPA and Hibernate projections. Pessimistic locks serialize upload review, analysis claims and answer submissions.
- `platform/infrastructure/web` exposes the existing health and upload configuration endpoints.
- In each business module, controllers call application use cases. Services use domain rules and ports. Infrastructure adapters implement the ports. Keep queries and HTTP handling in infrastructure. JPA annotations on domain entities describe the existing tables.

Liquibase manages the schema in `backend/src/main/resources/db/changelog`. It creates an empty database schema or adopts a complete legacy schema. If any required table or column is missing from an existing installation, startup stops. Restore the missing structure from a verified backup or apply a reviewed migration before restarting. Do not edit the original changeset or mark a partial database as migrated.

The React client continues to receive tokens at the top level and errors as `{error, code}`. API documentation is disabled by default. For local development set `SWAGGER_ENABLED=true` and open `/api-docs` or `/v3/api-docs` directly on the Spring port. Actuator exposes only health, without details.

## Data and security

- PostgreSQL stores accounts, upload records, confirmed content, refresh-token records, practice sessions, and attempts. Passwords use scrypt.
- Redis Streams consumer groups process document analysis jobs with retries and a dead-letter stream.
- Original files and pending previews stay in directories scoped to each account. Only the signed-in owner can download a source file.
- State-changing API requests require a matching `Origin` or `Referer`. Authenticated changes also require the JWT-bound `X-CSRF-Token` header. Registration, login, and refresh use the origin check alone for CSRF protection.

## Authentication

The React client keeps access and CSRF tokens in memory. On reload, `POST /api/auth/refresh` uses an HttpOnly, SameSite=Strict cookie to restore the signed-in user and issue fresh tokens. React sends the access token as a bearer token.

Access tokens are HS256 JWTs with a lifetime set by `ACCESS_TOKEN_SEC` and signed login-family IDs. The database stores only the refresh token's SHA-256 digest and token-family metadata. Each authenticated request checks the family against current database state. Logout and refresh-token reuse revoke that family's access immediately while independent device logins remain active.

Spring Boot requires a cryptographically random `JWT_SECRET` of at least 32 bytes. Docker Compose fails closed if it is missing. Existing opaque session cookies are ignored, so users must sign in again. The old `sessions` table remains for safe migration and is no longer used for authentication.

No hosting provider or production database has been selected. Add HTTPS, operational backups,
retention, upload isolation, and a review of provider data controls before exposing user documents.
