# Dash Intelligence backend

This is the FastAPI server for Dash Intelligence. It is the only application layer allowed to use the Supabase service-role key or query protected company data.

## Setup

1. Create and activate a virtual environment:

   ```powershell
   cd backend
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   ```

2. Copy `.env.example` to `.env` and fill in the values from the Supabase Dashboard.

3. Start the API:

   ```powershell
   uvicorn app.main:app --reload --port 8000
   ```

4. Open `http://127.0.0.1:8000/docs`.

5. Follow the [Supabase management setup](../supabase/SUPABASE_SETUP_GUIDE.md#activate-management-access) before signing in.

## Ingest the Nexora PDFs into pgvector

After `/api/v1/ready` reports `connected`, install the updated dependencies and run:

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m app.scripts.ingest_demo_documents
```

On its first run, FastEmbed downloads the quantized ONNX version of `BAAI/bge-small-en-v1.5`. The command extracts the 11 PDFs in `../demo_data/documents/`, makes page-aware chunks, creates normalized 384-dimension embeddings, and inserts both document metadata and chunks into Supabase. Re-running the command replaces the existing Nexora chunks for the PDFs it processes.

## Ask a document question

Set `GROQ_API_KEY` in `.env`, then run from `backend/`:

```powershell
.\.venv\Scripts\python.exe -m app.scripts.ask_documents "What is the employee leave policy?"
```

This operator-only CLI searches synthetic Nexora data as the `executive` role. Set `GROQ_MODEL` in `.env` to change the Groq model.

## Initial routes

- `GET /api/v1/health` confirms the API is running.
- `GET /api/v1/ready` checks the server-side Supabase PostgreSQL connection.
- `POST /api/v1/auth/otp` requests the sign-in email. The link returns to `GET /api/v1/auth/callback` and completes the session in the browser that requested it. For a template with a numeric code, `POST /api/v1/auth/verify` accepts that code. Both paths verify active membership and issue an HTTP-only session cookie.
- `POST /api/v1/demo/chat` answers questions using synthetic Nexora documents and business records and saves the turn under the signed-in user.
- `GET /api/v1/demo/analytics` returns synthetic Nexora summary cards and a 24-month trend to signed-in members.
- `/api/v1/management` provides master-only access to memberships, workspace transcripts, and audit metadata. Audit rows store actions and record IDs apart from conversation text.

## Security boundary

The backend verifies the Supabase identity and loads the active Nexora membership on every protected request. The database role is authoritative for app access. This build is scoped to the synthetic Nexora workspace and its restricted SQL views. Keep database, Supabase admin, and Groq credentials in the backend.

## Synthetic demo SQL setup

SQL questions require a separate restricted login. Install the updated requirements,
run `sql/demo_readonly.sql` in the Supabase SQL editor as the database owner, then
set a strong password for `dash_demo_reader` using your database administration
workflow. Configure `DEMO_READONLY_DATABASE_URL` in `backend/.env` with a
connection that authenticates as `dash_demo_reader`; use a session connection
that preserves its identity. Do not reuse `DATABASE_URL`. Restart the backend.
The connection must report `dash_demo_reader` as both its current and session
user. Setup depends on the privileges and connection options available in your
Supabase project; confirm the role can connect without broader grants.

The assistant can request up to two database lookups per answer. Each lookup
is a single parsed SELECT over Nexora demo views, run in a read-only
transaction with a five-second timeout and a 100-row cap. When a source is
unavailable, the assistant can still answer from other evidence and explain
what is missing. SQL is disabled until the reader connection is configured.
These views contain only synthetic Nexora records. The API checks Nexora
membership before it uses them.

Ask “What could the valuation of the company be?” to see an illustrative
enterprise valuation. The backend calculates annualized recurring revenue
from active subscription MRR and applies hypothetical 3×, 5× and 7×
multiples. The response distinguishes this ARR run rate from FY2025 paid
revenue and can use Nexora's financial reports and board notes for context.

Company Analytics also requires `DEMO_READONLY_DATABASE_URL`. The endpoint
returns paid Q4 revenue, customer and active employee counts, Q4 churn, and
monthly paid revenue, expenses, campaign activity, and customer churn for 2024
and 2025. It aggregates each subject independently to avoid join multiplication.
