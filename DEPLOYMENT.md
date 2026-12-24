# Deploying ProcureIQ

ProcureIQ uses a single shared Express API (`server/app.ts`) that runs unchanged across serverless platforms, Node.js hosts, and container environments.

## Required Environment Variable

Configure the following secret on whichever hosting platform you use (never prefix with `VITE_`):

- `GEMINI_API_KEY` — Gemini API key used strictly by the backend `/api/*` routes.

---

## Option 1: Vercel

Config files included: `vercel.json`, `api/_app.js` (bundled from `server/app.ts` during `npm run build`), and explicit route handlers under `api/` (`health.js`, `copilot/chat.js`, `documents/extract.js`, `reconciliation/explain.js`, `quotations/evaluate.js`, `communications/draft.js`).

1. Push this repository to GitHub (via the AI Studio GitHub panel).
2. Import the repository in Vercel with **Framework Preset: Vite**, **Build Command: `npm run build`**, and **Output Directory: `dist`**.
3. Add `GEMINI_API_KEY` under **Project Settings → Environment Variables**.
4. Deploy. Verify `https://<your-domain>/api/health` returns `{ "ok": true, "geminiConfigured": true }`.

> **Upload size note:** Vercel serverless functions enforce a 4.5 MB request body cap. For large PDFs/scans (5–15 MB), use Docker / Cloud Run, Render, or Railway below.

---

## Option 2: Netlify

Config files included: `netlify.toml` and `netlify/functions/api.ts`.

1. Connect the GitHub repository in Netlify.
2. Add `GEMINI_API_KEY` under **Site configuration → Environment variables**.
3. Deploy. Netlify runs `npm run build`, publishes `dist/`, and proxies `/api/*` to the bundled Express function.

> **Upload size note:** Standard Netlify synchronous functions have a ~6 MB request body cap.

---

## Option 3: Google Cloud Run / Docker (Recommended for full 15 MB uploads)

Config files included: `Dockerfile` and `.dockerignore`.

```bash
gcloud run deploy procureiq \
  --source . \
  --region asia-southeast1 \
  --allow-unauthenticated \
  --set-env-vars GEMINI_API_KEY="YOUR_KEY"
```

Or run locally with Docker:

```bash
docker build -t procureiq .
docker run -p 8080:8080 -e GEMINI_API_KEY="YOUR_KEY" procureiq
```

---

## Option 4: Render / Railway / Fly.io / Node.js VPS

- **Node version:** 22+
- **Build command:** `npm install && npm run build`
- **Start command:** `NODE_ENV=production node server.ts`
- **Environment variables:** `GEMINI_API_KEY`, `NODE_ENV=production` (and `PORT` if required by the host).
