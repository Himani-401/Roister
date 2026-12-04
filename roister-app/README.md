# Roister Lead Qualification

A campaign workspace for importing lead CSVs and ICP PDFs, cleaning contact data, qualifying company and title fit, reviewing pipeline counts, and exporting qualified leads.

## Architecture

- `app/workspace.tsx` provides campaign management, browser-side file parsing, review, reporting, and export.
- PapaParse runs CSV parsing in a Web Worker. PDF.js extracts text from ICP PDFs in the browser.
- Qualification runs in batches of 250. IndexedDB stores campaign data and completed checkpoints locally, so runs can pause, resume, and recover after a refresh. The table renders the first 100 matching rows to keep large lists responsive.
- `lib/qualification.ts` performs preprocessing, fit-rule fallback, mailbox/domain checks, and name cleanup.
- Next.js route handlers in `app/api` optionally sync campaign metadata and ordered lead batches to Neon and request fit decisions from an OpenAI-compatible chat-completions API.
- `sql/schema.sql` describes the two PostgreSQL tables. The API also creates them automatically when first used.

The app runs without external credentials using IndexedDB and deterministic rules. When enabled, model decisions use the editable company/title prompts; if a model batch fails, those leads fall back to local rules. Email validation, personal mailbox checks, domain matching, and data cleaning always run locally after fit classification.

## Submission

- **Hosted application:** https://roister-app.vercel.app
- **Public repository:** https://github.com/Himani-401/Roister

## Data Flow and Architecture

1. The Next.js client parses CSV files in a PapaParse worker and extracts PDF text in the browser with PDF.js.
2. Preprocessing removes blank, malformed, and duplicate emails before qualification.
3. A campaign stores each lead and its current status in IndexedDB. Each 250-lead batch is saved independently so a run can pause or resume without restarting.
4. Company fit and title fit use editable ICP-derived prompts. The optional chat-completions API scores batches of at most 250 leads; if the API is unavailable, local deterministic rules provide fallback decisions.
5. Post-fit checks validate public mailbox providers, email/company domain matching, and cleaned person/company names.
6. The final qualified leads remain available in the campaign workspace and are exported as a CSV preserving additional source columns.

## Large-Dataset Handling

- CSV parsing runs off the main UI in a worker.
- Qualification and persistence proceed in checkpoints of 250 leads rather than loading all work into one synchronous operation.
- Campaign state is persisted locally after every batch, enabling pause/resume and recovery after an interrupted run.
- The review table renders only the first 100 matching rows while filtering and export operate on the full campaign dataset.
- Optional Neon synchronization writes campaign metadata and lead batches in the same 250-lead ranges. Local IndexedDB remains the fallback if cloud storage is unavailable.

## Run Locally

Requirements: Node.js 20 or later and npm.

```bash
cd roister-app
npm install
Copy-Item .env.example .env.local
npm run dev
```

Open http://localhost:3000. No environment variables are required for local evaluation. The workspace seeds one sample campaign on first launch. Create another campaign to import your own CSV and ICP PDF, or paste the ICP text into the brief field.

Run checks:

```bash
npm test
npm run lint
npm run build
```

## Optional Services

Set `DATABASE_URL` to a Neon pooled connection string and `NEXT_PUBLIC_ENABLE_CLOUD_STORAGE=true` to sync campaigns across browsers. Local IndexedDB remains available as a fallback. Cloud synchronization writes lead records in batches of up to 250.

Set `AI_API_KEY`, `AI_API_BASE_URL`, and `AI_MODEL`, then enable `NEXT_PUBLIC_AI_ENABLED=true` to use chat-model scoring. The API key remains server-side. The default endpoint and model target OpenAI Chat Completions; compatible providers can override the endpoint and model.

See `.env.example` for the full variable list. Never commit `.env.local` or production credentials.

## Deploy

Deploy this directory as a Next.js project on Vercel or another Node.js host. Configure the optional Neon and AI environment variables in the hosting dashboard, then deploy. Public hosting and persistent cloud data require provider accounts and credentials; this repository does not include them.
