-- Synthetic Nexora demo only. Run once as the database owner in Supabase.
-- Set the role's password separately and keep it out of version control.
CREATE SCHEMA IF NOT EXISTS dash_demo;
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'dash_demo_reader') THEN
    CREATE ROLE dash_demo_reader LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
  END IF;
END $$;
REVOKE ALL ON SCHEMA dash_demo FROM PUBLIC;
GRANT USAGE ON SCHEMA dash_demo TO dash_demo_reader;
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['orders','order_items','customers','products','subscriptions','expenses','campaigns','sales_targets','employees'] LOOP
    EXECUTE format('CREATE OR REPLACE VIEW dash_demo.%I WITH (security_barrier=true) AS SELECT x.* FROM public.%I x JOIN public.companies c ON x.company_id = c.id WHERE c.slug = ''nexora''', t, t);
    EXECUTE format('REVOKE ALL ON dash_demo.%I FROM PUBLIC', t);
    EXECUTE format('GRANT SELECT ON dash_demo.%I TO dash_demo_reader', t);
  END LOOP;
END $$;
ALTER ROLE dash_demo_reader SET default_transaction_read_only = on;
ALTER ROLE dash_demo_reader SET statement_timeout = '5s';
