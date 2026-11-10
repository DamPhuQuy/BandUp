# Studywell — upload, review, and practice

Studywell is a learning platform for user-uploaded exam documents. It stores originals privately, asks an LLM to create a structured preview, and waits for the owner to confirm that preview before writing extracted questions. It does not assign difficulty or IELTS band scores.

## Run with Docker (Node Alpine)

1. Copy `.env.example` to `.env`, set `JWT_SECRET` to a fresh value from `openssl rand -base64 48`, and set the provider keys you want to use. OpenAI is tried first; Gemini is the fallback.
2. Start the app:

```bash
docker compose up --build
```

Open `http://127.0.0.1:8000` and create an account. Docker Compose publishes only on localhost and stores SQLite, source files, and pending previews in the persistent `studywell-data` volume. The container runs as a non-root user on Node Alpine.

To preserve data made by the Python MVP, use the same Compose project directory and the existing `studywell-data` volume. The Node app opens `/data/learning-platform.sqlite3` directly and continues to use `/data/uploads` and `/data/previews`; startup creates missing tables/indexes and applies only additive column checks. The container entrypoint aligns volume ownership with its non-root app user before starting Node, which is needed because the Python and Node images may use different UIDs. It does not reset or copy the database. Do not start both the Python and Node versions against the same data directory at the same time.

## Run locally

Use Node 26 and npm:

```bash
npm install
npm run dev:backend
```

In a second terminal run:

```bash
npm run dev:frontend
```

Open `http://127.0.0.1:5173`. Vite proxies `/api` to the Hono server at `127.0.0.1:8000`, so browser requests remain same-origin from the frontend's point of view. The backend defaults to `var/learning-platform`; set `LP_DATA_DIR` if you need another path. The Vite proxy is for local development; production serves the React build and Hono API from the same Node origin.

## AI extraction and confirmation flow

- Each upload requires consent to send its contents to OpenAI for analysis and to Gemini if OpenAI fails.
- OpenAI Responses API runs first. If the request or schema validation fails, Gemini Generate Content receives the source and extraction schema.
- PDF and image inputs are sent directly to either provider. OpenAI receives DOCX as a document; the Gemini fallback reads text and tables from Word XML. Embedded DOCX images are not extracted by that fallback.
- The application validates the structured result and stores it in a private preview file. The owner reviews the nested stimulus → question-group → question preview and explicitly confirms it before extracted content is written to SQLite. Each question still needs review and approval before practice.
- If both providers fail, the upload remains available with a retry action. API keys are read from environment variables and are never returned to the browser or stored in the database/preview.

The model output is a human-review preview. Schema validation does not establish that every question, answer, or source reference is correct. Review it against the original file before confirming.

## Architecture

- `frontend/`: React SPA, Wouter routes, existing Studywell CSS, and a small same-origin API client.
- `backend/src/features/iam/`: account and authentication controller, use case, feature-owned repository port, and Node password/token adapter.
- `backend/src/features/uploads/`: upload and analysis controllers/use cases, upload/storage/queue ports, LLM strategies, and local or R2 object storage adapters.
- `backend/src/features/practice/`: practice/history controller, use case, and practice repository port.
- `backend/src/runtime/node/`: Node composition root, Node settings, synchronous SQLite adapter, and in-process queue. The synchronous SQLite details stay inside this runtime adapter.
- `backend/src/runtime/cloudflare/`: Worker entrypoint, D1 adapter, settings, and durable Queue producer/consumer wiring.
- Use cases receive dependencies through constructors. Controllers translate Hono requests to use-case calls; the composition roots wire the concrete adapters.
- Feature ports accept synchronous or asynchronous adapter results, and use cases always await them. This keeps the Node MVP usable while D1 calls remain asynchronous.
- Source code follows the vertical presentation convention: wrap long argument lists and expressions, and keep control flow visually separated. This is a code-reading style, not a server-scaling requirement.

The Node runtime remains the local default. Cloudflare support is an optional migration path, not the default runtime. Node 26's built-in `node:sqlite` avoids a native npm addon on Alpine; Node marks this API as release candidate, so keep the runtime major pinned and review API stability before changing it.

## Data and security

Accounts, upload records, confirmed parsed content, refresh-token records, practice sessions, and attempts are stored in SQLite in the Node runtime or D1 in the Worker runtime. Original files and pending model previews remain under owner-scoped local directories or private R2 buckets. Passwords use the existing scrypt encoding; only refresh-token hashes are stored. Source files require an authenticated owner to download. State-changing requests require same-origin context and a JWT-bound CSRF token. Provider API keys are injected at runtime; do not commit `.env`.

## Cloudflare setup

The Worker entrypoint and adapters are present, but deployment still needs Cloudflare resources and
a CPU check for the existing scrypt password hasher and document validation. The configured
compatibility date enables current Node.js compatibility behavior used by the crypto adapter;
recheck this if changing the date. See
[Cloudflare's Node.js crypto support](https://developers.cloudflare.com/workers/runtime-apis/nodejs/crypto/).
The Worker free request limit is 10 ms of CPU; Queue consumers have a 15-minute wall-time limit and
a separately configurable CPU limit. Network waiting does not count as CPU time. Profile
registration, login, upload validation, and DOCX analysis on the actual Worker runtime before
choosing the Free plan.

The current published free allowances include 100,000 Worker requests/day; D1 has a 500 MB per-database and 5 GB per-account limit, 5 million rows read/day, and 100,000 rows written/day; R2 Standard includes 10 GB-month, 1 million Class A and 10 million Class B operations/month; Queues include 10,000 operations/day and retain messages for 24 hours. When the D1 daily read/write quota is exceeded, queries fail until reset. Each upload also incurs separate OpenAI or Gemini API charges. Recheck vendor limits before deployment.

1. Build the frontend with `npm run build:frontend`.
2. Create D1, R2, and Queue resources. Update the D1 ID and bucket names in `wrangler.jsonc`; create the dead-letter queue named there too.
3. Apply the versioned schema to the new D1 database with `npx wrangler d1 migrations apply studywell-learning-platform --remote`.
4. Add provider keys as Worker secrets (`npx wrangler secret put OPENAI_API_KEY` and `GEMINI_API_KEY`). Do not put API keys in `wrangler.jsonc`.
5. Run locally against Wrangler's local bindings with `npx wrangler dev --config wrangler.jsonc`; deploy only after the CPU and migration checks pass with `npx wrangler deploy --config wrangler.jsonc`.

The Worker queue stores only `{ uploadId, attemptId }`. D1 claims each attempt with an expiry lease; duplicate messages either wait for the active claim or become stale. An hourly scheduled handler republishes queued or expired jobs so a message expiring from the Free queue does not strand the persisted upload.

## Authentication

Access tokens are HS256 JWTs with a 15-minute lifetime. The React client keeps them in memory and sends them as bearer tokens; it does not persist them to local storage. A separate random refresh token is kept in an HttpOnly, SameSite=Strict cookie. The database stores only its SHA-256 digest and token-family metadata. On page load, the client calls `/api/auth/me`; if its in-memory access token is missing or expired, it calls the refresh endpoint, which revokes the presented token, creates its replacement atomically, then retries `/me`. Reusing a rotated token revokes the active token family. Logout revokes the family; an already-issued access JWT may remain valid for up to 15 minutes.

The Node runtime and Worker both require a cryptographically random `JWT_SECRET` of at least 32 bytes. Docker Compose fails closed if it is missing. For Workers, configure it with `npx wrangler secret put JWT_SECRET`; never place it in `wrangler.jsonc`. Existing opaque session cookies are ignored after this migration, so users will need to sign in again. The old `sessions` table is left in place for safe migration and is no longer used for authentication.

## SQLite-to-D1/R2 migration

The migration exporter reads SQLite in read-only mode and never changes the source database or upload files. It validates source-file size and SHA-256 values, remaps local file paths to owner-scoped R2 keys in the exported SQL, emits table row counts/checksums, and packages private migration artifacts with mode `0600`.

Create a migration package first without copying or importing anything:

```bash
python3 scripts/cloudflare/export_local_data.py \
  --database var/learning-platform/learning-platform.sqlite3 \
  --data-dir var/learning-platform \
  --output-dir /secure/path/studywell-migration
```

After reviewing the manifest and backing up the source, add `--copy-objects --uploads-bucket studywell-uploads --previews-bucket studywell-previews --apply-d1 studywell-learning-platform --verify-d1`. The script copies and downloads each R2 object for checksum comparison, imports SQL into the specified remote D1 database, exports the D1 rows, and compares their counts and hashes with the package. Use a new, empty D1 database and new private R2 buckets for the first migration. Do not cut over until every row/object check passes. Keep the SQLite database and local files unchanged through a rollback window; rollback means routing traffic back to the Node runtime, not deleting cloud data.

The export includes account email addresses, password hashes, user uploads' names and content, and practice history. Keep the output directory private, transfer it over an encrypted channel, and securely remove temporary export files after verification and backup retention.

For a hosted deployment, add HTTPS, operational backups/retention, upload/request isolation, and a review of provider data controls before exposing user documents.
