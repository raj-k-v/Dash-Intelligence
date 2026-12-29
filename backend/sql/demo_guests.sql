-- Apply after management_access.sql on the synthetic Nexora project.
begin;

create table if not exists public.workspace_demo_starts (
  number bigint generated always as identity primary key,
  company_id uuid not null references public.companies(id) on delete cascade,
  requested_at timestamptz not null default now()
);

create index if not exists workspace_demo_starts_recent_idx
  on public.workspace_demo_starts (company_id, requested_at desc);

create index if not exists workspace_audit_chat_requests_idx
  on public.workspace_audit (company_id, actor_id) where action = 'chat.requested';

alter table public.workspace_demo_starts enable row level security;
revoke all on public.workspace_demo_starts from public, anon, authenticated;
revoke all on sequence public.workspace_demo_starts_number_seq from public, anon, authenticated;

commit;
