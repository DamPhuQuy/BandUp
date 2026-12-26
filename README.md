# Studywell — upload, review, and practice

Studywell is a learning platform for user-uploaded exam documents. It stores originals privately, asks an LLM to create a structured preview, and waits for the owner to confirm that preview before writing extracted questions. It does not assign difficulty or IELTS band scores.

[Technical blueprint in Vietnamese](docs/blueprint.md) · [Six A3 system drawings (PDF)](output/pdf/studywell-blueprint.pdf)

## Upgrading from Node or Cloudflare

Back up the database and original uploads before switching runtimes. The previous Node deployment used SQLite on the data volume. Docker Compose reuses that volume for files and creates a separate PostgreSQL volume. Liquibase can adopt a compatible PostgreSQL schema. It does not import accounts, questions or practice history from SQLite or D1. Migrate those records and verify file paths and ownership before switching traffic.

Replace legacy `LP_*` settings with the names in [`.env.example`](.env.example). For example, use `APP_PORT` for the former `LP_PORT` and `MAX_UPLOAD_MB` for `LP_MAX_UPLOAD_MB`.

## Run with Docker (Spring Boot)

Copy `.env.example` to `.env`. Set `DB_PASSWORD` and generate `JWT_SECRET` with `openssl rand -base64 48`. For an existing installation, keep the current database password and JWT secret. Add an OpenAI or Gemini API key to enable document analysis. The default model for either provider can be overridden in `.env`.

Use the root `.env` for secrets and overrides. Exported variables take precedence. [docker-compose.yml](docker-compose.yml) defines the services, their defaults and the variables passed to Spring Boot under `web.environment`. Local runs use the defaults in [application.yaml](backend/src/main/resources/application.yaml) and [frontend/vite.config.ts](frontend/vite.config.ts).

```bash
docker compose config --quiet
docker compose up --build
```

Open the address set by `APP_HOST` and `APP_PORT` (the example uses `http://127.0.0.1:8000`). Nginx serves React and proxies the API and health requests to Spring Boot. Compose uses its service names to connect the containers. PostgreSQL, Redis and uploaded files use separate named volumes.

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

Use Java 25, Node 26, PostgreSQL and Redis. Configure their local addresses and credentials in the same `.env`. Spring reads it as a Java properties file. Use unquoted values as in the sample, or export credentials through the process environment. Run these commands from the repository root in separate terminals.

```bash
./backend/gradlew -p backend bootRun
```

```bash
cd frontend
npm ci
npm run dev
```

Open the address set by `DEV_HOST` and `DEV_PORT`. Vite forwards same-origin API requests to the configured app host and port. Set `DEV_PROXY_URL` to target another server. Set `DB_URL` to use the same JDBC connection string in either runtime. When it is unset, Spring connects using `DB_HOST`, `DB_PORT`, and `DB_NAME` locally and Compose targets the `postgres` service inside Docker.

The API reports the effective file limit to React. Set `MAX_REQUEST_MB` above `MAX_UPLOAD_MB` to allow room for multipart headers and form fields. Spring and Nginx apply the same request limit.

## AI extraction and confirmation flow

- Uploads require consent to send the source document for analysis. Automatic and manual retries can send the source again.
- Studywell tries OpenAI first when configured. It can use Gemini if OpenAI is unavailable or the request or schema validation fails.
- Studywell sends the full PDF or image to each provider it calls. For DOCX, OpenAI receives the original document and Gemini receives the filename and text extracted from Word paragraphs and tables, excluding embedded images.
- The application validates the structured result and stores it in a private preview file. The owner reviews the nested stimulus → question-group → question preview and explicitly confirms it before extracted content is written to PostgreSQL. Each question still needs review and approval before practice.
- If both providers fail, the upload remains available with a retry action. API keys are read from environment variables and are never returned to the browser or stored in the database/preview.

The model output is a human-review preview. Schema validation does not establish that every question, answer, or source reference is correct. Review it against the original file before confirming.

## Importing a passage and building a practice exam

Upload a single passage or a full document. In the preview, use **Select only this part** for one passage or check the parts and question groups you want, optionally rename a part (for example, “Reading Passage 2”), then confirm and review the saved questions. Selection applies to the extracted questions. The AI provider still receives the uploaded document and the private original remains intact. Confirming discards the preview. To import a skipped part later, upload the source again.

Under **Practice → Practice mode**, choose **Single part**, **Entire document**, **By question type**, or **Custom exam**. A custom exam references up to 300 distinct parts and 2,000 questions in the order you choose. Deleting a custom exam preserves its sources and sessions. Deleting a source removes practice sessions containing its questions and makes linked exams unavailable.

- `POST /api/uploads/{id}/confirm` accepts `{"confirmed":true,"parts":[{"index":1,"title":"Reading Passage 2","group_indices":[0,1]}]}`. Indices refer to the zero-based preview arrays. Omit `group_indices` for every group in the part, or omit `parts` for full import.
- `GET /api/exams` lists available parts from completed uploads and saved exams for the current account. Use `POST /api/exams` with `{"title":"Reading","stimulus_ids":["…","…"]}` to save an order, or `DELETE /api/exams/{id}` to remove it.
- `POST /api/practice/start` accepts one of `{"stimulus_id":"…"}`, `{"exam_id":"…"}`, `{"upload_id":"…","scope":"all"}`, or the existing upload, skill and task type filter.

## Frontend checks

Run these commands in `frontend/` after `npm ci`. `npm test` runs the TypeScript check and the frontend tests. The production build writes to `frontend/dist/`.

```bash
npm test
npm run build
```

## Backend structure and checks

The backend follows the [GDSC Spring Boot module layout](https://github.com/dscdut/java-spring-boilerplate/tree/3e1eebd). The Gradle wrapper runs with Java 25. Tests require Docker for temporary PostgreSQL and Redis containers. From the repository root, run:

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

Accounts, upload records, confirmed parsed content, refresh-token records, practice sessions, and attempts are stored in PostgreSQL; background document-analysis jobs flow through Redis Streams consumer groups with retries and a dead-letter stream. Original files and pending model previews remain under owner-scoped local directories. Passwords keep the existing scrypt encoding; only refresh-token hashes are stored. Source files require an authenticated owner to download. State-changing requests require same-origin context and a JWT-bound CSRF token. Logout revokes the JWT's login family immediately, including access and refresh tokens. Provider API keys are injected at runtime; do not commit `.env`.

## Authentication

Access tokens are HS256 JWTs with a lifetime set by `ACCESS_TOKEN_SEC` and signed login-family IDs. The React client keeps them in memory and sends them as bearer tokens; it does not persist them to local storage. A separate random refresh token is kept in an HttpOnly, SameSite=Strict cookie. The database stores only its SHA-256 digest and token-family metadata. Each request checks the family against current database state, so logout and refresh-token reuse revoke that family's access immediately while independent device logins remain active.

Spring Boot requires a cryptographically random `JWT_SECRET` of at least 32 bytes. Docker Compose fails closed if it is missing. Existing opaque session cookies are ignored, so users must sign in again. The old `sessions` table remains for safe migration and is no longer used for authentication.

No hosting provider or production database has been selected. Add HTTPS, operational backups,
retention, upload isolation, and a review of provider data controls before exposing user documents.
