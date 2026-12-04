-- Apply after setup.sql. Only the public revision counter is published.
begin;

create table if not exists public.catalog_revision (
  id smallint primary key check (id = 1),
  revision bigint not null default 0
);

insert into public.catalog_revision (id) values (1) on conflict (id) do nothing;
alter table public.catalog_revision enable row level security;
revoke all on public.catalog_revision from public, anon, authenticated;
grant select on public.catalog_revision to anon, authenticated;

drop policy if exists catalog_revision_visible on public.catalog_revision;
create policy catalog_revision_visible on public.catalog_revision
  for select to anon, authenticated using (true);

create or replace function public.itda_advance_catalog_revision()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  update public.catalog_revision set revision = revision + 1 where id = 1;
  return null;
end;
$$;

revoke all on function public.itda_advance_catalog_revision() from public, anon, authenticated;

-- Approval status and catalog changes are committed together by review_report.
drop trigger if exists itda_catalog_revision_on_approval on public.reports;
create trigger itda_catalog_revision_on_approval
  after update of status on public.reports for each row
  when (new.status = 'approved' and old.status is distinct from new.status)
  execute function public.itda_advance_catalog_revision();

do $$
begin
  if not exists (
    select 1 from pg_catalog.pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'catalog_revision'
  ) then
    alter publication supabase_realtime add table public.catalog_revision;
  end if;
end;
$$;

commit;
