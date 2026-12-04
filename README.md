# Roister Lead Qualification

Public submission repository for the Roister lead qualification web application.

- **Hosted application:** https://roister-app.vercel.app
- **Public repository:** https://github.com/Himani-401/Roister
- **Detailed application README:** [roister-app/README.md](./roister-app/README.md)
- **Environment template:** [.env.example](./.env.example)

## Architecture

The application is a Next.js/React TypeScript workspace. PapaParse processes uploaded CSVs in a Web Worker and PDF.js extracts ICP PDF text in the browser. Leads are preprocessed for blank, malformed, and duplicate emails, then scored in 250-lead batches. The browser persists campaigns and lead checkpoints in IndexedDB. Optional Neon PostgreSQL routes synchronize campaign metadata and lead batches, while an optional OpenAI-compatible chat-completions API supplies model-based company/title decisions. If model scoring or cloud synchronization is unavailable, local qualification rules and IndexedDB fallback preserve full usability.

Post-fit checks apply personal-mailbox removal, company-domain matching, and name/company cleaning. Only qualified leads are available for final CSV export.

## Large-Dataset Handling

Large imports remain responsive because CSV parsing is worker-based, qualification proceeds in 250-lead checkpoints, and the lead table renders at most 100 matching rows. Every batch is persisted so jobs can pause, resume, or recover from the last completed batch. Optional Neon writes use bounded lead batches and local browser storage remains available.

## Run Locally

Requirements: Node.js 20 or later and npm.

```bash
cd roister-app
npm install
Copy-Item .env.example .env.local
npm run dev
```

Open http://localhost:3000. No environment variables are required for local evaluation.

```bash
npm test
npm run lint
npm run build
```

See [roister-app/README.md](./roister-app/README.md) for optional Neon and AI configuration.
