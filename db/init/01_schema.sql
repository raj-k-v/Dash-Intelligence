CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;

CREATE TABLE companies (
  id UUID PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE employees (
  id UUID PRIMARY KEY, company_id UUID NOT NULL REFERENCES companies(id), employee_number TEXT NOT NULL,
  full_name TEXT NOT NULL, email TEXT NOT NULL, department TEXT NOT NULL, job_title TEXT NOT NULL,
  region TEXT NOT NULL, start_date DATE NOT NULL, employment_status TEXT NOT NULL
);
CREATE TABLE customers (
  id UUID PRIMARY KEY, company_id UUID NOT NULL REFERENCES companies(id), customer_number TEXT NOT NULL,
  company_name TEXT NOT NULL, industry TEXT NOT NULL, region TEXT NOT NULL, plan_code TEXT NOT NULL,
  billing_cycle TEXT NOT NULL, signup_date DATE NOT NULL, status TEXT NOT NULL, churn_date DATE
);
CREATE TABLE products (
  id UUID PRIMARY KEY, company_id UUID NOT NULL REFERENCES companies(id), sku TEXT NOT NULL,
  name TEXT NOT NULL, tier TEXT NOT NULL, monthly_price NUMERIC(12,2) NOT NULL, active BOOLEAN NOT NULL DEFAULT true
);
CREATE TABLE subscriptions (
  id UUID PRIMARY KEY, company_id UUID NOT NULL REFERENCES companies(id), customer_id UUID NOT NULL REFERENCES customers(id),
  product_id UUID NOT NULL REFERENCES products(id), started_at DATE NOT NULL, ended_at DATE, status TEXT NOT NULL,
  monthly_recurring_revenue NUMERIC(12,2) NOT NULL
);
CREATE TABLE orders (
  id UUID PRIMARY KEY, company_id UUID NOT NULL REFERENCES companies(id), customer_id UUID NOT NULL REFERENCES customers(id),
  order_date DATE NOT NULL, status TEXT NOT NULL, total_amount NUMERIC(12,2) NOT NULL
);
CREATE TABLE order_items (
  id UUID PRIMARY KEY, company_id UUID NOT NULL REFERENCES companies(id), order_id UUID NOT NULL REFERENCES orders(id),
  product_id UUID NOT NULL REFERENCES products(id), quantity INTEGER NOT NULL, unit_price NUMERIC(12,2) NOT NULL
);
CREATE TABLE expenses (
  id UUID PRIMARY KEY, company_id UUID NOT NULL REFERENCES companies(id), expense_date DATE NOT NULL,
  department TEXT NOT NULL, category TEXT NOT NULL, amount NUMERIC(12,2) NOT NULL, description TEXT NOT NULL
);
CREATE TABLE campaigns (
  id UUID PRIMARY KEY, company_id UUID NOT NULL REFERENCES companies(id), campaign_name TEXT NOT NULL,
  channel TEXT NOT NULL, start_date DATE NOT NULL, end_date DATE NOT NULL, spend NUMERIC(12,2) NOT NULL,
  leads INTEGER NOT NULL, conversions INTEGER NOT NULL, attributed_revenue NUMERIC(12,2) NOT NULL
);
CREATE TABLE sales_targets (
  id UUID PRIMARY KEY, company_id UUID NOT NULL REFERENCES companies(id), target_month DATE NOT NULL,
  region TEXT NOT NULL, target_revenue NUMERIC(12,2) NOT NULL, actual_revenue NUMERIC(12,2) NOT NULL
);

CREATE TABLE documents (
  id UUID PRIMARY KEY, company_id UUID NOT NULL REFERENCES companies(id), document_name TEXT NOT NULL,
  department TEXT NOT NULL, document_type TEXT NOT NULL, relative_path TEXT NOT NULL, version TEXT NOT NULL,
  allowed_roles TEXT[] NOT NULL DEFAULT ARRAY['master_admin','executive'], created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE document_chunks (
  id UUID PRIMARY KEY, company_id UUID NOT NULL REFERENCES companies(id), document_id UUID NOT NULL REFERENCES documents(id),
  chunk_index INTEGER NOT NULL, page_number INTEGER NOT NULL, chunk_text TEXT NOT NULL,
  embedding extensions.vector(384), allowed_roles TEXT[] NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(document_id, chunk_index)
);
CREATE INDEX document_chunks_embedding_idx ON document_chunks USING hnsw (embedding extensions.vector_cosine_ops);
CREATE INDEX document_chunks_company_idx ON document_chunks(company_id);

-- Secure-by-default: client-side anon/authenticated users receive no direct data
-- access until explicit, tenant-scoped policies are added. The FastAPI backend uses
-- the server-only service-role key and performs authorization before querying.
ALTER TABLE companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_targets ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE document_chunks ENABLE ROW LEVEL SECURITY;
