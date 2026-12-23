# Sheet-to-Dashboard

Turn an Excel workbook, CSV, or digital PDF into an interactive dashboard in one pass. The service is **stateless** and **zero-database**: files are parsed in memory, cleaned with a transparent quality score, and handed to a React/Recharts SPA for client-side filtering and charts.

**Live demo path:** click **Try Sample Sales Data** to load a seeded 250-row B2B sales file without uploading anything.

## Features

- Upload `.csv`, `.xlsx`, or digital `.pdf` (max 10 MB / 50,000 rows)
- Inspect column types, quality issues, and a 10-row preview
- Deterministic cleaning with an audit log
- 0–100 Data Quality Score with a 35/25/20/20 breakdown
- KPI cards, insights, and Recharts widgets
- Client-side filters, cross-filters, widget edit/hide/reorder
- Searchable cleaned-data log, CSV export, and print/Save-as-PDF
- One-click sample sales demo

## Tech stack

| Layer | Tools |
| --- | --- |
| API | FastAPI, Pandas, openpyxl, pdfplumber |
| UI | React, Vite, TypeScript, Tailwind CSS v4, Recharts |
| Hosting | Render (API), Cloudflare Workers Static Assets (SPA) |

## Architecture

```
Upload / sample CSV
        │
        ▼
   parser  →  cleaner  →  insights
        │
        ▼
 React SPA  →  filter / aggregate / Recharts
```

The backend never writes uploads to disk. The frontend keeps inspect/process results in React context and does all dashboard filtering in the browser.

## Data Quality Score

The score is a 0–100 integer built from four transparent parts:

| Component | Max | Formula |
| --- | --- | --- |
| Completeness | 35 | `35 * (1 - missing_cells / total_cells)` |
| Uniqueness | 25 | `25 * (1 - duplicate_rows / total_rows)` |
| Consistency | 20 | `20 * (1 - format_issues / non_empty_cells)` |
| Validity | 20 | `20 * (1 - invalid_cells / non_empty_cells)` |

IQR outliers (`1.5 × IQR`) are **flagged in insights and left in the data**. They are not removed and do not reduce the quality score.

## Local setup (Windows PowerShell)

### Backend

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

### Frontend

```powershell
cd web
copy .env.example .env
npm install
npm run dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). The API defaults to [http://127.0.0.1:8000](http://127.0.0.1:8000).

## Environment variables

| Name | Where | Default | Purpose |
| --- | --- | --- | --- |
| `CORS_ORIGINS` | backend | `http://localhost:5173,http://127.0.0.1:5173` | Allowed browser origins |
| `MAX_UPLOAD_MB` | backend | `10` | Upload size cap |
| `MAX_ROWS` | backend | `50000` | Parsed row cap |
| `VITE_API_URL` | web | `http://127.0.0.1:8000` | FastAPI base URL |

## Deploy the API on Render Free

1. Create a **Web Service** from this repo.
2. Root Directory: `backend`
3. Build Command: `pip install -r requirements.txt`
4. Start Command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
5. Set `CORS_ORIGINS` to the deployed frontend origin.

Notes: the free instance has **512 MB RAM**, enforces the **10 MB / 50,000 row** limits, and may take **about a minute** to wake on the first request.

## Deploy the SPA on Cloudflare Workers

From `web/`:

```powershell
npm run build
npx wrangler deploy
```

`web/wrangler.jsonc` publishes `./dist` as static assets with SPA fallback. No Worker script is required.

Set `VITE_API_URL` to the Render API URL before `npm run build`.

## Out of scope / limits

- No OCR: scanned or non-tabular PDFs are rejected; export CSV/XLSX instead
- No authentication, user accounts, or database
- No Redis, background jobs, or paid LLM APIs
- Legacy `.xls` is not supported
- Processing is in-memory only; very large files are rejected by the upload/row caps
