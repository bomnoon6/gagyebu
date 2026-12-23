-- Supabase SQL Editor에 그대로 붙여넣고 실행합니다.
create table public.records (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  id      uuid not null,
  kind    text not null check (kind in ('cat','pay','tx','transfer','asset')),
  data    jsonb not null,
  primary key (user_id, id)
);

-- 로그인한 본인의 행만 읽고 쓸 수 있습니다.
alter table public.records enable row level security;

create policy "own rows" on public.records
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on public.records from anon;
grant select, insert, update, delete on public.records to authenticated;
