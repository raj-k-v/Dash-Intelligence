-- Run after db/init/01_schema.sql and backend/sql/conversations.sql.
begin;

create table if not exists public.workspace_memberships (
  company_id uuid not null references public.companies(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('master_admin', 'executive')),
  enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (company_id, user_id)
);

create unique index if not exists workspace_one_master_idx
  on public.workspace_memberships(company_id) where role = 'master_admin';

create table if not exists public.workspace_audit (
  id bigint generated always as identity primary key,
  company_id uuid not null references public.companies(id) on delete cascade,
  actor_id uuid not null,
  actor_email text not null,
  action text not null,
  target_id uuid,
  created_at timestamptz not null default now()
);

create index if not exists workspace_audit_recent_idx
  on public.workspace_audit(company_id, created_at desc, id desc);
create index if not exists conversations_owner_recent_idx
  on public.conversations(company_id, owner_id, is_pinned desc, updated_at desc);

alter table public.workspace_memberships enable row level security;
alter table public.workspace_audit enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_messages enable row level security;
revoke all on public.workspace_memberships, public.workspace_audit,
  public.conversations, public.conversation_messages from public, anon, authenticated;
revoke all on public.companies, public.employees, public.customers, public.products,
  public.subscriptions, public.orders, public.order_items, public.expenses, public.campaigns,
  public.sales_targets, public.documents, public.document_chunks from public, anon, authenticated;
drop policy if exists conversations_owner_select on public.conversations;
drop policy if exists conversations_owner_write on public.conversations;
drop policy if exists conversation_messages_owner_select on public.conversation_messages;
drop policy if exists conversation_messages_owner_write on public.conversation_messages;

commit;
