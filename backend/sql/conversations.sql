-- Shared conversation history for Dash Intelligence.
-- Apply after Supabase Auth is enabled. The application should always write
-- company_id and owner_id from the authenticated server session.
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies(id) on delete cascade,
  owner_id uuid references auth.users(id) on delete cascade,
  actor_key text not null default 'demo',
  title text not null,
  title_renamed boolean not null default false,
  is_pinned boolean not null default false,
  messages jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.conversations add column if not exists title_renamed boolean not null default false;
alter table public.conversations add column if not exists is_pinned boolean not null default false;

create index if not exists conversations_company_updated_idx
  on public.conversations(company_id, updated_at desc);
create index if not exists conversations_demo_updated_idx
  on public.conversations(actor_key, is_pinned desc, updated_at desc);

create table if not exists public.conversation_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'system')),
  content text not null,
  sources jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists conversation_messages_thread_idx
  on public.conversation_messages(conversation_id, created_at);

insert into public.conversation_messages (conversation_id, role, content, sources, created_at)
select c.id,
       case when item.value->>'role' in ('user', 'assistant', 'system') then item.value->>'role' else 'user' end,
       coalesce(item.value->>'content', item.value->>'text', ''),
       coalesce(item.value->'sources', '[]'::jsonb),
       c.created_at + (item.ordinality * interval '1 microsecond')
from public.conversations c
cross join lateral jsonb_array_elements(case when jsonb_typeof(c.messages) = 'array' then c.messages else '[]'::jsonb end) with ordinality as item(value, ordinality)
where not exists (select 1 from public.conversation_messages m where m.conversation_id = c.id);

alter table public.conversations enable row level security;
alter table public.conversation_messages enable row level security;

-- FastAPI mediates access for signed-in users with an active membership.
drop policy if exists conversations_owner_select on public.conversations;
drop policy if exists conversations_owner_write on public.conversations;
drop policy if exists conversation_messages_owner_select on public.conversation_messages;
drop policy if exists conversation_messages_owner_write on public.conversation_messages;
revoke all on public.conversations, public.conversation_messages from public, anon, authenticated;
