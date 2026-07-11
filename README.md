<<<<<<< HEAD

# GrowEasy AI CSV Importer

An AI-powered CSV → CRM lead importer built for GrowEasy's Software Developer assignment. Upload a CSV in *any* column layout (Facebook Lead Ads export, Google Ads export, a real-estate CRM dump, a manually-built spreadsheet) and it maps and extracts GrowEasy's 14 fixed CRM fields, using Claude for the actual field mapping and per-row judgment calls.

**Live demo:** `<add your deployed frontend URL here before submitting>`
**Video walkthrough (optional):** `<add if you record one>`

---

## 1. How it works

The brief is explicit that the hard part isn't parsing CSV, it's mapping *arbitrary* columns onto a fixed schema. That shaped the whole design:

```
Upload CSV (frontend)
   │  client-side parse + preview only, no AI, no backend call yet
   ▼
Confirm Import
   │  POST /api/import/upload → backend parses authoritatively, creates a job
   ▼
Phase 1 - analyzeColumns (1 AI call/job)
   │  headers + a few sample rows → { CRM field: source column } mapping
   │  resolved ONCE so every batch maps the file the same way
   ▼
Phase 2 - extractBatch (1 AI call per batch of rows, bounded concurrency)
   │  mapping + raw rows → per-row extracted record OR skip + reason
   │  forced tool-use → guaranteed-shaped JSON, zod-validated again on receipt
   ▼
Safety net (deterministic, no AI)
   │  enforces the two hard rules regardless of what the model said:
   │  - skip rows with neither email nor mobile
   │  - created_at always parses via `new Date(...)`
   ▼
SSE stream → live progress + mapping panel → final structured summary
```

Everything above the "Safety net" line is documented in `backend/src/ai/prompt.ts`, which is the single most evaluation-relevant file in the repo - it has the full prompt/rules reasoning inline as comments.

### Why two AI calls instead of one prompt per batch?

A CSV's column layout doesn't change row to row. Asking the model to re-derive "what does this column mean" on every batch risks batch 1 and batch 40 disagreeing on an ambiguous column, and burns tokens re-litigating the same decision repeatedly. So the mapping is resolved once and handed to every batch as settled context - batches still see every raw column too, so a phase-1 miss can't silently cascade (the model can still catch a stray phone number in an unmapped column during extraction).

### Why forced tool-use instead of "respond with JSON"?

`tool_choice: { type: "tool", name: "..." }` constrains the response to a JSON Schema at the API level. There's no code fence to strip, no trailing sentence to regex out, no risk of almost-valid JSON. The SDK parses `tool_use.input` for us; a zod pass on receipt (`backend/src/validation/crmRecord.schema.ts`) is defense-in-depth against SDK/model edge cases, not the primary parsing mechanism.

---

## 2. Repo layout

```
backend/            Node.js + Express + TypeScript API
  src/ai/            prompts, tool schemas, Claude provider, mock provider
  src/services/      CSV parsing, job store, extraction orchestration
  src/validation/    zod schemas + the post-AI safety net
  src/routes/        upload / process / SSE-stream / status endpoints
  tests/             38 tests (jest + supertest), see §5
frontend/           Next.js 16 (App Router) + Tailwind v4 + TypeScript
  src/app/           the single-page import flow
  src/components/    Dropzone, virtualized DataTable, MappingPanel, ResultsTable, ...
  src/hooks/         useImportFlow - the upload → preview → import → results state machine
samples/            4 sample CSVs in deliberately different layouts, for demoing/grading
```

Two independent services rather than a monorepo with a shared package - it means anyone (including a reviewer) can `git clone`, run each side with two `npm install`s, and not have to reason about workspace tooling to do it. The trade-off is the CRM schema/types are duplicated once (`backend/src/types/index.ts` and `frontend/src/lib/types.ts`); a longer-lived version of this product would pull that into a shared package.

---

## 3. Running locally

Requires Node.js ≥ 18.18.

### Backend

```bash
cd backend
cp .env.example .env       # then add your ANTHROPIC_API_KEY
npm install
npm run dev                # http://localhost:4000
```

Don't have a key handy, or just want to see the pipeline run? Set `AI_PROVIDER=mock` in `.env` - it swaps in a deterministic regex-based mapper (`src/ai/mockProvider.ts`) so the entire upload → mapping → batching → SSE → results flow works end-to-end with zero API calls. That's also what the automated tests run against.

### Frontend

```bash
cd frontend
cp .env.example .env        # NEXT_PUBLIC_API_URL, defaults to localhost:4000
npm install
npm run dev                  # http://localhost:3000
```

Open `http://localhost:3000`, drop in any file from `samples/`, and click through the flow.

---

## 4. Deploying (for the submission)

**Backend → Railway or Render** (needs a persistent Node process for the SSE endpoint - not a pure serverless function host):
1. Push this repo to your own GitHub repository.
2. New service → point it at `backend/` as the root/build directory.
3. Build command `npm install && npm run build`, start command `npm start`.
4. Environment variables: `ANTHROPIC_API_KEY`, `AI_PROVIDER=claude`, `CORS_ORIGIN=https://<your-vercel-domain>` (set this *after* the frontend is deployed and you know its URL).

**Frontend → Vercel:**
1. Import the same repo, set the root directory to `frontend/`.
2. Environment variable: `NEXT_PUBLIC_API_URL=https://<your-backend-domain>`.
3. Deploy.

Then circle back to the backend's `CORS_ORIGIN` env var with the real Vercel URL and redeploy the backend (or set it permissively to `*` for a quick demo - just don't ship that for anything beyond a graded assignment).

Once both are live: email `varun@groweasy.ai` with the hosted app URL, this repo's URL, the README (this file), and the position you're applying for, per the assignment's submission checklist.

---

## 5. Tests

```bash
cd backend
npm test        # 38 tests: CSV parsing, safety-net rules, batching/retry/concurrency, full API via supertest
```

All tests run against the mock AI provider (dependency-injected - see `processJob(job, onProgress, provider)` in `extraction.service.ts`), so they're fast, deterministic, and need no API key. Coverage highlights:

- **`csvParser.test.ts`** - duplicate headers don't silently overwrite each other, blank headers get named instead of dropped, ragged rows (too few/many columns) don't crash the parser.
- **`postProcess.test.ts`** - the skip rule and the `created_at` date-fallback rule hold even when a record claims otherwise.
- **`extraction.service.test.ts`** - a batch that fails every retry is isolated (doesn't take down the rest of the import), a batch that fails once then recovers doesn't get marked failed, a model response missing a row's result becomes an explicit skip rather than a silently lost row, final record order matches original CSV row order regardless of which batch finished first.
- **`import.routes.test.ts`** - the actual Express app end-to-end: upload → process → status, plus file-type/empty-file/unknown-job error paths.

---

## 6. Design decisions & judgment calls

A few places where the spec was ambiguous or silent, and what I did about it:

- **`crm_status` blank-if-unsure, even though the spec only wrote that rule explicitly for `data_source`.** Many source CSVs (fresh ad-platform exports especially) won't have a disposition column at all, and a confidently-wrong status is worse than an empty one. Applied the same policy to both enums for consistency.
- **`country_code` is only filled when the source is explicit about it** (a dedicated column, or a `+91`/`00..` prefix on the phone number). I didn't have the model infer `+91` from an Indian city/state, even though every sample skews Indian - a wrong assumption baked into CRM data is worse than a blank field someone can fill in.
- **`created_at` always gets a value, even when the source row has no date at all.** The spec requires it to be `new Date()`-convertible; a blank string isn't. If nothing in the row is date-like, it falls back to the job's import timestamp (documented behavior, not a silent guess at the *lead's* actual creation date).
- **`crm_note` vs `description`**: treated `crm_note` as operational (follow-ups, agent remarks, overflow contact info) and `description` as the lead's own stated requirement/enquiry. Single ambiguous free-text columns default to `crm_note`, per the assignment's own framing of that field as the catch-all.
- **A "Download CRM CSV" button on the results screen** that wasn't explicitly requested. AI Instruction #6 ("each record must remain a single CSV row, escape newlines") only makes sense if these JSON records are meant to become a CSV again - and GrowEasy's own dashboard (see the assignment's reference screenshots) imports leads via exactly this column set. So the button round-trips the extracted records back into that exact CSV format, RFC 4180-escaped.
- **In-memory job store, no database.** The assignment explicitly allows a stateless implementation. A job's data only needs to live for the lifetime of one import; the module (`jobStore.service.ts`) is a thin enough seam that swapping in Redis/Postgres for horizontal scaling wouldn't touch any of its callers.
- **Two extraction endpoints** (`POST /:jobId/process` and `GET /:jobId/stream`) sharing one implementation. The SSE one drives the progress-bar/mapping-panel UI; the plain POST is there for simpler programmatic use and is what most of the automated tests hit, since asserting on an SSE stream is more test ceremony for no extra coverage.

---

## 7. API reference

| Method & path | Purpose |
|---|---|
| `POST /api/import/upload` | multipart `file` field (.csv, ≤5MB) → `{ jobId, totalRows, totalBatches, columns, preview }` |
| `GET /api/import/:jobId` | current status; includes `summary` once `status: "completed"` |
| `POST /api/import/:jobId/process` | runs the full pipeline, awaits completion, returns the final summary in one response |
| `GET /api/import/:jobId/stream` | Server-Sent Events: `mapping` → `progress` × N → `complete` (or `error`) |
| `GET /api/health` | liveness check |

`complete`/`process` response shape:
```ts
{
  jobId: string;
  columnMapping: { mapping: Record<CrmField,string>; unmappedColumns: string[]; reasoning: string };
  records: CrmRecord[];           // successfully extracted, in original row order
  skippedRecords: { rowIndex, reason, original }[];
  totalRows: number; totalImported: number; totalSkipped: number;
  batchFailures: { batchIndex, rowIndexes, reason }[]; // batches that failed even after retries
}
```

---

## 8. Bonus items implemented

Drag & drop upload · progress indicators (SSE, real batch-by-batch, not simulated) · retry mechanism for failed AI batches (exponential backoff, isolated per-batch so one failure doesn't sink the import) · virtualized results/preview tables (`@tanstack/react-virtual`, handles large CSVs without choking the DOM) · dark mode · unit + integration tests (38, see §5) · Docker setup (`docker-compose.yml`, one command for both services) · this README.

Not implemented: CI pipeline config (out of scope for the time available) and a second LLM provider (Claude is the only fully-implemented `AIProvider`; the interface in `backend/src/types/index.ts` plus `ai/provider.ts`'s factory function is the seam an OpenAI/Gemini implementation would slot into).

---

## 9. Known limitations

- Job state is per-process in-memory - restarting the backend mid-import loses in-flight jobs (a completed job's summary is still recoverable via `GET /:jobId` until the process restarts or the TTL sweep clears it).
- No auth - anyone with the URL can upload. Fine for a graded demo; a shared rate limiter (`express-rate-limit`) is the only abuse guard in place.
- The mock provider's "mapping" is a flat regex match, meant only to exercise the pipeline in tests/offline dev - it's not a stand-in for what Claude actually does with ambiguous columns.
=======
# groweasy
>>>>>>> da040e62f5c70a690f6e70d2dfd7a1815e685547
