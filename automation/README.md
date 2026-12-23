# Sheet QA Alert (n8n)

This folder is a self-contained n8n package for Sheet-to-Dashboard. n8n owns triggers, retries, branching, and optional alerts. The FastAPI backend owns parsing, validation, cleaning, and `1.5 × IQR` outlier math with pandas, openpyxl, and pdfplumber.

Nothing in `backend/` or `web/` is required to change to import this workflow.

## Architecture

```
  CSV / XLSX / PDF
        |
        v
 +------------------+     multipart field "file"
 | n8n Webhook      | -----------------------------+
 | POST sheet-qa-   |                              |
 | check            |                              v
 +------------------+                    +----------------------+
                                         | FastAPI              |
  optional later:                        | POST /api/process    |
  Google Drive Trigger                   | pandas / openpyxl /  |
  -> Google Drive Download               | pdfplumber           |
                                         | quality scores +     |
                                         | 1.5 × IQR insights   |
                                         +----------+-----------+
                                                    |
                         success JSON               |  415 / 422 / 5xx / timeout
                                                    v
                                         +----------------------+
                                         | Evaluate QA          |
                                         | cleanedQualityScore  |
                                         | + IQR insight flags  |
                                         +----------+-----------+
                                                    |
                                      +-------------+--------------+
                                      |                            |
                                      v                            v
                               Needs QA Alert?               Format Pipeline Error
                               cleanedScore < 85             FastAPI { detail }
                               OR outlierCount > 0                    |
                                      |                               v
                         +------------+------------+           Respond ERROR
                         |                         |           422 or 502
                         v                         v
                  Slack/Email (off)          Respond PASS
                         |
                         v
                  Respond ALERT
```

Alert rule used by the Code and IF nodes:

- `hasAlert = cleanedScore < 85 || outlierCount > 0`
- `outlierCount` is parsed from insights that match the backend wording  
  `{n} high/low {metric} value(s) sit outside 1.5 × IQR; they are flagged for review and were not removed.`
- The no-outlier sentence (`No {metric} values fall outside the 1.5 × IQR fence, so no outliers were flagged.`) is ignored.

## Run locally on Windows PowerShell

Start the existing FastAPI app on port 8000 first.

### Option A: Docker Desktop

```powershell
docker run -it --rm --name n8n -p 5678:5678 -v n8n_data:/home/node/.n8n docker.n8n.io/n8nio/n8n
```

The imported HTTP Request URL is `http://host.docker.internal:8000/api/process`, which Docker Desktop uses to reach the host backend.

### Option B: npx n8n

```powershell
npx n8n
```

The npm package stays on n8n 2.x. After import, change the HTTP Request URL to `http://127.0.0.1:8000/api/process` because `npx n8n` runs on the host, not in Docker.

Open [http://localhost:5678](http://localhost:5678).

## Import and test

1. In n8n, create a workflow and choose **Import from File**.
2. Select `automation/sheet_qa_alert.workflow.json`.
3. Open the **Webhook** node and click **Listen for test event**.
4. From the repository root:

```powershell
powershell -ExecutionPolicy Bypass -File .\automation\test_webhook.ps1
```

Optional custom URL:

```powershell
powershell -ExecutionPolicy Bypass -File .\automation\test_webhook.ps1 -WebhookUrl "http://localhost:5678/webhook-test/sheet-qa-check"
```

The script uses `curl.exe` (not PowerShell's `curl` alias) and posts three temporary files from `$env:TEMP`:

| File | Expected branch |
| --- | --- |
| Messy CSV with duplicates, missing values, and a Revenue spike | `ALERT` |
| Clean CSV with no nulls, duplicates, or IQR outliers | `PASS` |
| Dummy `.txt` | `ERROR` from FastAPI `415` / `422` |

Each JSON body is pretty-printed so all three branches can be checked in one command.

For a deployed Render backend, set the HTTP Request URL to `https://<your-render-url>/api/process` and keep the 90 second timeout so free-tier cold starts can finish.

## Upgrade to Google Drive and Slack or Email

1. Replace **Webhook** with **Google Drive Trigger (File Created)** followed by **Google Drive (Download File)**.
2. Change the HTTP Request binary input field from `file` to `data` so it matches Google Drive's download output. Keep the multipart form field name as `file` because FastAPI expects that key.
3. Open **Slack (Optional)**, add credentials in the n8n UI, enable the node, and leave the message as `{{ $json.formattedMessage }}`. An Email Send node can replace Slack the same way.
4. Before re-exporting the workflow JSON, remove credentials, tokens, real email addresses, and live Slack webhook URLs.

The optional Slack node is disabled and has no credentials, so the imported workflow can run locally with no external accounts.

## Why the Webhook binary field is blank

The Webhook node's **Field Name for Binary Data** (`binaryPropertyName`) is left empty on purpose. If that option is set, n8n stores the upload under a renamed binary key such as `data` or `data0`. Leaving it blank keeps a multipart upload whose form field is `file` available as `$binary.file`, which is what the HTTP Request node reads through `inputDataFieldName: "file"`.
