-- While You Slept: shared neighbourhood.
-- The browser uses the publishable key, so these rules are the whole security model:
-- anyone may read rooms, add a room and add a run. Nobody may change or delete anything.
-- Runs are not tied to people. We store no names, accounts or worry text.

create table if not exists public.rooms (
  id uuid primary key,
  slot int not null unique check (slot between 20 and 5000),
  seed bigint not null check (seed between 0 and 4294967295),
  spec jsonb not null check (jsonb_typeof(spec) = 'object' and pg_column_size(spec) < 4096),
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.runs (
  id bigint generated always as identity primary key,
  room_id text not null check (room_id ~ '^(starter-[0-9]{1,2}|[0-9a-f-]{36})$'),
  won boolean not null,
  steps int not null check (steps between 1 and 72),
  cause text check (cause in ('worry', 'spikes', 'lane', 'patrol', 'dawn')),
  created_at timestamptz not null default now()
);
create index if not exists runs_room on public.runs (room_id, created_at);

alter table public.rooms enable row level security;
alter table public.runs enable row level security;
create policy "read visible rooms" on public.rooms for select to anon using (not hidden);
create policy "leave a room" on public.rooms for insert to anon with check (not hidden);
create policy "read runs" on public.runs for select to anon using (true);
create policy "record a run" on public.runs for insert to anon with check (true);

revoke all on public.rooms, public.runs from anon, authenticated;
grant select on public.rooms, public.runs to anon;
grant insert (id, slot, seed, spec) on public.rooms to anon;
grant insert (room_id, won, steps, cause) on public.runs to anon;

-- One row per room with its totals. Starter rooms live in the code, so they only have totals here.
create or replace view public.town with (security_invoker = true) as
with totals as (select room_id, count(*)::int as faced, count(*) filter (where won)::int as beaten from public.runs group by room_id)
select r.id::text as id, r.spec, r.seed, r.slot, coalesce(t.faced, 0) as faced, coalesce(t.beaten, 0) as beaten
from public.rooms r left join totals t on t.room_id = r.id::text
union all
select t.room_id, null, 0, -1, t.faced, t.beaten from totals t where t.room_id like 'starter-%';
grant select on public.town to anon;
