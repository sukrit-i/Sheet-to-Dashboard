# Sheet-to-Dashboard

Sheet-to-Dashboard turns a CSV, multi-sheet XLSX, or digital tabular PDF into a cleaned table, a transparent 0–100 Data Quality Score, and an interactive dashboard that filters and charts in the browser with zero extra round trips.

The FastAPI pipeline is stateless and in-memory. An optional n8n workflow in `automation/` can re-run `POST /api/process` and raise a QA or `1.5 × IQR` outlier alert.

No live demo URL is published in this repository yet.

## Tech Stack

| Layer | Tools |
| --- | --- |
| API | FastAPI, Pydantic v2, Uvicorn, pandas, openpyxl, pdfplumber, python-multipart |
| UI | React 19, Vite, TypeScript, Tailwind CSS v4, Recharts, React Router, lucide-react |
| Automation | n8n (`automation/sheet_qa_alert.workflow.json`) |
| Tests | pytest, httpx |
| Hosting targets | Render Free Tier (API), Cloudflare Workers Static Assets (SPA) |

## Architecture & Flow Diagrams

### System Architecture

```mermaid
flowchart LR
  subgraph Frontend["Frontend"]
    SPA["React / Vite / TypeScript<br/>Tailwind CSS v4 / Recharts"]
    Engine["Zero-round-trip client engine<br/>filters, KPIs, charts"]
    CF["Cloudflare Workers Static Assets"]
    SPA --> Engine
    SPA --> CF
  end

  subgraph Backend["Backend"]
    API["Stateless FastAPI / Pydantic v2"]
    Mem["io.BytesIO in-memory pipeline"]
    Render["Render Free Tier"]
    API --> Mem
    API --> Render
  end

  subgraph OptionalAutomation["Optional Automation"]
    N8N["n8n workflow in automation/"]
    Call["POST /api/process<br/>90s cold-start timeout"]
    N8N --> Call
  end

  Engine -->|"inspect / process / sample"| API
  Call --> API

  classDef frontend fill:#dbeafe,stroke:#1d4ed8,color:#0f172a
  classDef backend fill:#dcfce7,stroke:#15803d,color:#0f172a
  classDef automation fill:#fef3c7,stroke:#b45309,color:#0f172a
  class SPA,Engine,CF frontend
  class API,Mem,Render backend
  class N8N,Call automation
```

### In-Memory ETL & Quality Pipeline

```mermaid
flowchart LR
  Upload["CSV / XLSX / digital PDF"] --> Parser["parser.py<br/>in-memory parse"]
  Parser -->|".xls or unsupported type"| E415["HTTP 415"]
  Parser -->|"scanned or non-tabular PDF"| E422["HTTP 422"]
  Parser --> Cleaner["cleaner.py<br/>completeness 35 / uniqueness 25<br/>consistency 20 / validity 20"]
  Cleaner --> Insights["insights.py<br/>KPIs, widget specs, 1.5 × IQR flags"]
  Insights --> Response["ProcessResponse JSON"]

  classDef input fill:#e0f2fe,stroke:#0369a1,color:#0f172a
  classDef step fill:#dcfce7,stroke:#15803d,color:#0f172a
  classDef error fill:#fee2e2,stroke:#b91c1c,color:#0f172a
  classDef output fill:#ede9fe,stroke:#6d28d9,color:#0f172a
  class Upload input
  class Parser,Cleaner,Insights step
  class E415,E422 error
  class Response output
```

Quality-score weights from `cleaner.py`:

| Component | Max | Formula |
| --- | --- | --- |
| Completeness | 35 | `35 * (1 - missing_cells / total_cells)` |
| Uniqueness | 25 | `25 * (1 - duplicate_rows / total_rows)` |
| Consistency | 20 | `20 * (1 - format_issues / non_empty_cells)` |
| Validity | 20 | `20 * (1 - invalid_cells / non_empty_cells)` |

`1.5 × IQR` outliers are flagged in insights and left in the cleaned rows. They do not reduce the quality score.

### n8n QA & Outlier Alert Workflow

```mermaid
flowchart TB
  WH["Webhook<br/>POST /webhook/sheet-qa-check<br/>$binary.file"] --> HTTP["HTTP Request<br/>POST /api/process<br/>90s timeout"]
  HTTP -->|"success JSON"| Eval["Evaluate QA & Format Alert"]
  HTTP -->|"415 / 422 / 5xx / timeout"| Err["Format Pipeline Error"]
  Err --> RespErr["Respond: ERROR"]
  Eval --> Decision{"Needs QA Alert?<br/>cleanedScore &lt; 85<br/>OR outlierCount &gt; 0"}
  Decision -->|"True"| Slack["Slack / Email placeholder<br/>disabled"]
  Slack --> RespAlert["Respond: ALERT"]
  Decision -->|"False"| RespPass["Respond: PASS"]

  classDef trigger fill:#e0f2fe,stroke:#0369a1,color:#0f172a
  classDef process fill:#dcfce7,stroke:#15803d,color:#0f172a
  classDef decision fill:#ede9fe,stroke:#6d28d9,color:#0f172a
  classDef alert fill:#fef3c7,stroke:#b45309,color:#0f172a
  classDef pass fill:#d1fae5,stroke:#047857,color:#0f172a
  classDef error fill:#fee2e2,stroke:#b91c1c,color:#0f172a
  class WH trigger
  class HTTP,Eval process
  class Decision decision
  class Slack,RespAlert alert
  class RespPass pass
  class Err,RespErr error
```

## Key Features

- Upload `.csv`, multi-sheet `.xlsx`, or digital tabular `.pdf` with a 10 MB / 50,000-row cap
- Inspect inferred column types, quality issues, and a 10-row preview before processing
- Deterministic cleaning with a `{action, column, affected}` audit log
- Transparent 0–100 Data Quality Score with a 35/25/20/20 breakdown
- Non-destructive `1.5 × IQR` outlier flagging in plain-English insights
- KPI cards, 3–5 insights, and declarative Recharts widget specs from the API
- Client-side date, category, numeric, search, and chart cross-filters with no extra API calls
- Widget aggregations: `SUM`, `AVG`, `COUNT`, `MEDIAN`, plus edit / hide / reorder
- Paginated `/data` log with search, CSV export of the filtered dashboard rows, and print-to-PDF
- Cold-start banner and health retries for a sleeping Render free instance
- One-click **Try Sample Sales Data** path using the seeded 250-row B2B sales CSV

## Project Structure

```
Sheet-to-Dashboard/
├── README.md
├── automation/
│   ├── README.md
│   ├── sheet_qa_alert.workflow.json
│   └── test_webhook.ps1
├── backend/
│   ├── .env.example
│   ├── requirements.txt
│   ├── app/
│   │   ├── __init__.py
│   │   ├── cleaner.py
│   │   ├── insights.py
│   │   ├── main.py
│   │   ├── parser.py
│   │   ├── sample_data.py
│   │   └── schemas.py
│   └── tests/
│       └── test_pipeline.py
└── web/
    ├── .env.example
    ├── index.html
    ├── package.json
    ├── vite.config.ts
    ├── wrangler.jsonc
    └── src/
        ├── App.tsx
        ├── main.tsx
        ├── components/
        ├── context/
        ├── lib/
        └── pages/
```

## API Endpoints

| Method | Path | Purpose | Key Guards / Notes |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Liveness check | Returns `{"status":"ok"}` |
| `GET` | `/api/sample` | Run the seeded sample CSV through parse → clean → insights | Same `ProcessResponse` shape as `/api/process` |
| `POST` | `/api/inspect` | Preview types, issues, score, and 10 rows | Multipart `file`; optional `sheet`. `413` size/row cap, `415` unsupported/`.xls`, `422` parse or scanned PDF |
| `POST` | `/api/process` | Clean, score, and return dashboard JSON | Multipart `file`; optional `options` JSON string. Same `413` / `415` / `422` guards. Errors use `{"detail":"..."}` |

## Automated QA & Outlier Alerts (`n8n`)

The workflow in [`./automation/sheet_qa_alert.workflow.json`](./automation/sheet_qa_alert.workflow.json) accepts a webhook upload, posts `$binary.file` to `POST /api/process`, and returns `ALERT`, `PASS`, or `ERROR`.

The same n8n diagram is shown above. Setup notes live in [`./automation/README.md`](./automation/README.md). The Windows test script is [`./automation/test_webhook.ps1`](./automation/test_webhook.ps1).

| Branch | Condition | Webhook result |
| --- | --- | --- |
| `ALERT` | `cleanedScore < 85` OR `outlierCount > 0` | HTTP 200 with scores, `outlierCount`, `alertReasons`, and `formattedMessage` |
| `PASS` | Cleaned score is at least 85 and no IQR outliers were flagged | HTTP 200 with scores, `outlierCount: 0`, and `formattedMessage` |
| `ERROR` | FastAPI `415` / `422` / `5xx`, or a timeout | HTTP 422 or 502 with `detail` and a hint |

`outlierCount` is parsed from insights that match the backend wording: `{n} high/low {metric} value(s) sit outside 1.5 × IQR; they are flagged for review and were not removed.`

## Local Development (Windows PowerShell)

### Backend

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
pytest
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

### Frontend

```powershell
cd web
copy .env.example .env
npm install
npm run dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). The API defaults to [http://127.0.0.1:8000](http://127.0.0.1:8000).

### Optional n8n

Follow [`./automation/README.md`](./automation/README.md). Start the API first, import the workflow, click **Listen for test event**, then run `.\automation\test_webhook.ps1`.

### Environment variables

Copy the example files only. Do not commit real secrets.

| Name | Where | Default | Purpose |
| --- | --- | --- | --- |
| `CORS_ORIGINS` | `backend/.env.example` | `http://localhost:5173,http://127.0.0.1:5173` | Allowed browser origins |
| `MAX_UPLOAD_MB` | `backend/.env.example` | `10` | Upload size cap |
| `MAX_ROWS` | `backend/.env.example` | `50000` | Parsed row cap |
| `VITE_API_URL` | `web/.env.example` | `http://127.0.0.1:8000` | FastAPI base URL |

## Deployment Targets

**Render Free Tier (API).** Stateless FastAPI process, 512 MB RAM, sleeps after idle. First request after sleep can take about 30–60 seconds. Keep the n8n HTTP timeout at 90 seconds. Set `CORS_ORIGINS` to the deployed frontend origin. Suggested start command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`.

**Cloudflare Workers Static Assets (SPA).** `web/wrangler.jsonc` publishes `./dist` with SPA fallback and no Worker script. Set `VITE_API_URL` to the Render API URL before `npm run build`, then `npx wrangler deploy` from `web/`.

Live Render and Cloudflare URLs are not stored in this repository.

## Verification & Known Limitations

Verified in this repo:

- Backend: **8 passed** in `backend/tests/test_pipeline.py` (`health`, sample pipeline, CSV inspect/process, multi-sheet XLSX, blank PDF `422`, upload-size `413`, row-cap `413`, malformed options `422`)
- `POST /api/process` payloads used by the n8n Code node: messy CSV → outlier `ALERT`, clean CSV → `PASS`, dummy `.txt` → HTTP `415` with `{"detail":"..."}`

Manual check, not claimed as completed here:

- Import `sheet_qa_alert.workflow.json` into a live n8n UI and run `test_webhook.ps1` against **Listen for test event**

Limitations:

- No OCR: scanned or non-tabular PDFs are rejected with HTTP `422`
- Legacy `.xls` is rejected with HTTP `415`
- Uploads above 10 MB or 50,000 rows are rejected with HTTP `413`
- No database, authentication, or user accounts by design
- Processing is in-memory only
