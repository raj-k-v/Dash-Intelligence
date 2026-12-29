# Nexora Technologies demo data

This folder is a repeatable synthetic dataset for Dash Intelligence. It creates a fictional B2B SaaS company with 120 employees, 850 customers, 24 months of activity (January 2024 through December 2025), CSV business data, and matching PDF documents.

## Generate or regenerate

From the repository root:

```powershell
python .\demo_data\create_demo_data.py
```

The script is deterministic: it always produces the same data and rewrites only the generated `csv/`, `documents/`, and `manifest.json` outputs.

## Set up Supabase and pgvector

1. Create a new Supabase project.
2. In **Database → Extensions**, enable `vector`.
3. Open the **SQL Editor** and run [the Dash schema](../db/init/01_schema.sql).
4. In **Table Editor**, import each file in `csv/` into its matching table, in this order:

   `companies`, `employees`, `products`, `customers`, `subscriptions`, `orders`, `order_items`, `expenses`, `campaigns`, `sales_targets`.

For a normal Dash backend, keep the Supabase **service-role key only on the server**. Never expose it in the React frontend or commit it to Git.

## Load CSV data

After creating the tables, import the CSVs through Supabase's Table Editor. Use the table order listed above because foreign-key relationships require customers and products before subscriptions/orders.

Documents are intentionally not loaded as spreadsheet rows. The future ingestion service should extract/chunk them, generate 384-dimension embeddings with `BAAI/bge-small-en-v1.5`, and insert rows into `documents` and `document_chunks`.

The `embedding` column uses `extensions.vector(384)`, matching the 384 dimensions produced by the selected BGE embedding model.
