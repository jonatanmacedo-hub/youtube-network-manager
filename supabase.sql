-- YouTube Network Manager Cloud - esquema inicial
-- Ejecuta todo este archivo en Supabase > SQL Editor.

create extension if not exists pgcrypto;

create table if not exists public.niches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  created_at timestamptz not null default now()
);

create table if not exists public.channels (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  niche_id uuid not null references public.niches(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 160),
  publish_days smallint[] not null default '{}',
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  constraint valid_publish_days check (
    publish_days <@ array[0,1,2,3,4,5,6]::smallint[]
    and cardinality(publish_days) > 0
  )
);

create table if not exists public.publication_slots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  channel_id uuid not null references public.channels(id) on delete cascade,
  publication_date date not null,
  status text not null default 'gray'
    check (status in ('gray','orange','yellow','green')),
  title text,
  notes text,
  youtube_url text,
  updated_at timestamptz not null default now(),
  unique(channel_id, publication_date)
);

create index if not exists niches_user_id_idx on public.niches(user_id);
create index if not exists channels_user_id_idx on public.channels(user_id);
create index if not exists channels_niche_id_idx on public.channels(niche_id);
create index if not exists slots_user_id_idx on public.publication_slots(user_id);
create index if not exists slots_channel_date_idx on public.publication_slots(channel_id, publication_date);

alter table public.niches enable row level security;
alter table public.channels enable row level security;
alter table public.publication_slots enable row level security;

drop policy if exists "niches_owner_all" on public.niches;
create policy "niches_owner_all"
on public.niches for all
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

drop policy if exists "channels_owner_all" on public.channels;
create policy "channels_owner_all"
on public.channels for all
to authenticated
using ((select auth.uid()) = user_id)
with check (
  (select auth.uid()) = user_id
  and exists (
    select 1 from public.niches n
    where n.id = niche_id and n.user_id = (select auth.uid())
  )
);

drop policy if exists "slots_owner_all" on public.publication_slots;
create policy "slots_owner_all"
on public.publication_slots for all
to authenticated
using ((select auth.uid()) = user_id)
with check (
  (select auth.uid()) = user_id
  and exists (
    select 1 from public.channels c
    where c.id = channel_id and c.user_id = (select auth.uid())
  )
);

grant select, insert, update, delete on public.niches to authenticated;
grant select, insert, update, delete on public.channels to authenticated;
grant select, insert, update, delete on public.publication_slots to authenticated;

-- Realtime: permite que un cambio hecho en un dispositivo aparezca en los demás.
do $$
begin
  alter publication supabase_realtime add table public.niches;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.channels;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.publication_slots;
exception when duplicate_object then null;
end $$;
