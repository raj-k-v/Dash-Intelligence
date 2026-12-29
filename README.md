# Dash Intelligence

Dash Intelligence is a decision-support app for executives. Ask questions about company documents and business records in plain English, review metrics in Company Analytics, and manage access through a master admin account. The current app is scoped to **Nexora Technologies**, a fictional B2B SaaS company with 850 customers, 120 employees, 12,490 orders, and 11 PDFs covering January 2024 through December 2025 for the business dataset.

## What it does

- **Document questions** use retrieval-augmented generation (RAG). The backend embeds the question locally with `BAAI/bge-small-en-v1.5`, uses cosine similarity in pgvector to find relevant PDF passages, and asks Groq to generate an answer with page citations.
- **Business data questions** use text-to-SQL. FastAPI validates generated `SELECT` statements against the allowed Nexora views. Queries run as `dash_demo_reader` in a read-only transaction with a five-second statement timeout and a 100-row result limit.
- **Mixed questions** combine database results and PDF evidence in one answer. The chat UI labels the two source types separately.
- **Company Analytics** queries PostgreSQL for revenue, customers, employees, churn, and monthly sales, expenses, and campaign activity.
- **Access and history** use Supabase Auth and server-side membership checks. Executives can search, reopen, rename, pin, and delete their own saved chats. The master admin can grant or revoke executive access and review workspace conversations and audit events.

The frontend uses React and Vite. The backend uses FastAPI, SQLGlot, and FastEmbed with ONNX Runtime. Supabase hosts PostgreSQL, pgvector, and Auth. Groq generates the chat answers.

## Local setup

You need Python with `venv` and `pip`, Node.js and npm, a Supabase project, and a Groq API key. The commands below use PowerShell and were checked with Python 3.14 and Node.js 22. On macOS or Linux, use `cp` in place of `Copy-Item` and `.venv/bin/python` in place of `.\.venv\Scripts\python.exe`.

### 1. Prepare Supabase

1. Enable the `vector` extension under **Database → Extensions**. Run [the base schema](db/init/01_schema.sql) in the Supabase SQL Editor on a fresh project.
2. If the demo files are absent, run `python demo_data/create_demo_data.py` from the repository root. Import each CSV in `demo_data/csv/` into its matching table in this order because the files have foreign-key dependencies.

   ```text
   companies → employees → products → customers → subscriptions
   → orders → order_items → expenses → campaigns → sales_targets
   ```

3. Run [conversations.sql](backend/sql/conversations.sql), then [management_access.sql](backend/sql/management_access.sql), in the SQL Editor.
4. Create a confirmed master user under **Authentication → Users**. Copy [bootstrap_master.example.sql](backend/sql/bootstrap_master.example.sql), set the email in your local copy to the confirmed user's email, and run the copy in the SQL Editor. Keep the customized copy out of Git.
5. Enable the Email provider, turn off public signups, and allow `http://localhost:5173/api/v1/auth/callback` under **Authentication → URL Configuration → Redirect URLs**. Open the app at the same host you registered. For invitees outside the Supabase project team, configure custom SMTP. The default email template sends a sign-in link. A custom template with `{{ .Token }}` can send a numeric code instead.
6. Run [demo_readonly.sql](backend/sql/demo_readonly.sql) as the database owner. Set a password for `dash_demo_reader` separately. Use a direct or session-pooled connection that authenticates as `dash_demo_reader` for both the current and session user. SQL chat and Company Analytics use this connection.

See the [Supabase setup guide](supabase/SUPABASE_SETUP_GUIDE.md) for more on project configuration and sign-in.

### 2. Configure and start FastAPI

From the repository root, open a terminal and run the following for a new setup.

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
```

Fill in `backend/.env` using [the example](backend/.env.example). Keep real credentials in the backend environment.

| Variable | What to set |
| --- | --- |
| `DATABASE_URL` | Supabase PostgreSQL connection string for the backend, including `sslmode=require`. |
| `DEMO_READONLY_DATABASE_URL` | A separate PostgreSQL connection string for `dash_demo_reader`, including `sslmode=require`. |
| `SUPABASE_URL` | The project base URL, such as `https://PROJECT_REF.supabase.co`. |
| `SUPABASE_PUBLISHABLE_KEY` or `SUPABASE_ANON_KEY` | The project publishable key or legacy anon key for sign-in. |
| `SUPABASE_SERVICE_ROLE_KEY` | A Supabase secret key or legacy service-role key for provisioning accounts. |
| `GROQ_API_KEY` | The Groq API key for answer generation. |
| `GROQ_MODEL` | Optional model override. The default is `openai/gpt-oss-20b`. |
| `FRONTEND_ORIGIN` | The exact app origin for a hosted deployment. Local development already allows `http://localhost:5173` and `http://127.0.0.1:5173`. |

Percent-encode reserved characters in PostgreSQL URL passwords. Use the actual host and port from your Supabase connection settings. For the session pooler, the read-only username takes the form `dash_demo_reader.PROJECT_REF`.

From `backend/`, start the API.

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Open the [API docs](http://127.0.0.1:8000/docs). The [health endpoint](http://127.0.0.1:8000/api/v1/health) checks that FastAPI is running. Check that the [readiness endpoint](http://127.0.0.1:8000/api/v1/ready) reports `"database": "connected"`.

### 3. Index the demo PDFs

From `backend/` in another terminal, run the ingestion command after the schema and CSVs are loaded.

```powershell
.\.venv\Scripts\python.exe -m app.scripts.ingest_demo_documents
```

The first run downloads the quantized ONNX version of the BGE embedding model. Ingestion extracts page text, splits it into overlapping chunks, and stores the chunks and their 384-dimensional embeddings in Supabase. Running ingestion again replaces the existing Nexora index entries for the PDFs it processes.

### 4. Start React and sign in

From the repository root in a separate terminal, run the following while FastAPI is running.

```powershell
cd frontend
npm ci
npm run dev -- --host localhost --port 5173
```

Open [Dash Intelligence](http://localhost:5173). Vite forwards `/api/v1` requests to FastAPI on port 8000. Request a sign-in link for the master email and open it in the same browser. In **Management access → Members**, grant access to an executive email to test the two roles.

To offer guest access on the synthetic deployment, follow [Enable demo guest access](supabase/SUPABASE_SETUP_GUIDE.md#enable-demo-guest-access). **Open demo instance** creates a separate executive session. The master can review its saved chats under the assigned **Demo Master** name.

Try these questions in Dash Chat.

- What is our employee leave policy?
- How many orders are in the database?
- What was the total paid revenue in Q4 2025, and what risks did the board identify?

## Tests and build

From `backend/`, run ` .\.venv\Scripts\python.exe -m unittest discover -s tests`.

From `frontend/`, run the frontend tests and produce the build in `frontend/dist/`.

```powershell
node --test src/*.test.js
npm run build
```

For an end-to-end access check, create a conversation as an invited executive, then sign in as the master and find the conversation in **Management access → Chat history**. Verify that the executive can open only their own chats and cannot use Management access. Revoke the test account and verify that its next protected request is denied.

## Data and deployment

The demo is designed for synthetic data in a single Nexora workspace. Keep `backend/.env`, personalized bootstrap scripts, and real company data or exports out of version control. Groq receives questions and the document passages or SQL results used to generate answers.

The Vite proxy is for local development. For a hosted deployment, serve the React build over HTTPS and route `/api/v1` on that same origin to FastAPI. Set `ENVIRONMENT=production` and `FRONTEND_ORIGIN` to the HTTPS app origin, then register its `/api/v1/auth/callback` in Supabase.

### Render backend

For a Python Web Service with **Root Directory** set to `backend`, use these settings.

| Setting | Value |
| --- | --- |
| Build Command | `pip install -r requirements.txt` |
| Start Command | `uvicorn app.main:app --host 0.0.0.0 --port $PORT --workers 1` |
| Health Check Path | `/api/v1/health` |

FastAPI loads the ONNX model on the first PDF lookup. That lookup can take longer on an instance without cached model files. Run PDF ingestion locally and check Render's memory metrics during a document question after deploying. When refreshing the index, use the current backend dependencies so document and query embeddings use the same runtime.

See the [backend guide](backend/FASTAPI_BACKEND_GUIDE.md), [frontend guide](frontend/REACT_FRONTEND_GUIDE.md), and [demo data guide](demo_data/NEXORA_DEMO_DATA_GUIDE.md) for implementation and setup details.
