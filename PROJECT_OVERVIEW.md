# Dash Intelligence

Dash Intelligence is an enterprise decision-support prototype. It combines PDF retrieval (RAG) with safe, read-only SQL analytics so authorised executives can ask questions about company performance and policies in natural language.

## Demo environment

The project currently includes a fictional B2B SaaS company, **Nexora Technologies**:

- 850 customers and 120 employees
- 24 months of orders, subscriptions, expenses, campaigns, and sales targets
- 11 approved internal PDFs for RAG retrieval
- a deliberate scenario involving increased churn, a refund-policy change, increased marketing spend, and weaker conversion

See [the demo-data guide](demo_data/NEXORA_DEMO_DATA_GUIDE.md) for the generated data.

## Database: Supabase + pgvector

Supabase is the database platform for this project; Docker is not required.

1. Create a Supabase project.
2. Enable the `vector` extension under **Database → Extensions**.
3. Run [the database schema](db/init/01_schema.sql) in the Supabase SQL Editor.
4. Import the CSVs in `demo_data/csv/` using Supabase Table Editor in this order:

   ```text
   companies → employees → products → customers → subscriptions
   → orders → order_items → expenses → campaigns → sales_targets
   ```

The schema provisions `extensions.vector(384)` for PDF-chunk embeddings from `BAAI/bge-small-en-v1.5`, plus an HNSW cosine-similarity index.

Keep Supabase service-role credentials only in the backend. Never expose them in the frontend or commit them to source control.

Row Level Security (RLS) is enabled by default. The management migration keeps data access behind FastAPI, which checks the signed-in user's Nexora membership and role.

See [the detailed Supabase guide](supabase/SUPABASE_SETUP_GUIDE.md) for the remaining setup details.

## Backend

The React frontend is in [frontend](frontend/REACT_FRONTEND_GUIDE.md). Invited executives can use Dash Chat and Company Analytics, and the master admin can manage access and review company chat history and audit events. Follow the [management access setup](supabase/SUPABASE_SETUP_GUIDE.md#activate-management-access) to enable sign-in.

The FastAPI service lives in [backend](backend/FASTAPI_BACKEND_GUIDE.md). It connects to Supabase from the server only; the browser never receives the database password, service-role key, or Groq key.

The next command after a successful backend connection is PDF ingestion. It extracts the PDFs in `demo_data/documents/`, chunks their text, produces local BGE embeddings, and stores them in Supabase pgvector.
