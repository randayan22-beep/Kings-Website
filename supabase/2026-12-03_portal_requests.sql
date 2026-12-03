-- Yad2 / Madlan publishing requests (CRM). Apply before deploying the matching crm/app.js.
alter table public.crm_properties add column if not exists listing jsonb not null default '{}'::jsonb;
alter table public.crm_properties add column if not exists portals jsonb not null default '{}'::jsonb;

-- Only Ran (the Yad2 / Madlan account holder) decides on portal publishing.
create or replace function public.crm_portal_admin() returns boolean
language sql stable security definer set search_path to 'public'
as $$ select coalesce(public.crm_me() = 'ran', false) $$;

-- Agents cannot change the "published" state themselves.
create or replace function public.crm_portals_guard() returns trigger
language plpgsql security definer set search_path to 'public'
as $$
begin
  if auth.uid() is null or public.crm_portal_admin() then return new; end if;
  if tg_op = 'INSERT' then new.portals := '{}'::jsonb;
  elsif new.portals is distinct from old.portals then new.portals := old.portals; end if;
  return new;
end $$;
drop trigger if exists t_portals_guard on public.crm_properties;
create trigger t_portals_guard before insert or update on public.crm_properties for each row execute function public.crm_portals_guard();

create table if not exists public.crm_portal_requests (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  property_id text not null references public.crm_properties(id) on delete cascade,
  agent_key text not null,
  portals text[] not null check (portals <@ array['yad2','madlan']::text[] and cardinality(portals) > 0),
  note text,
  status text not null default 'pending' check (status in ('pending','published','rejected','cancelled')),
  decided_by text, decided_at timestamptz, reject_reason text
);
create index if not exists crm_portal_requests_prop on public.crm_portal_requests(property_id);
alter table public.crm_portal_requests enable row level security;

-- The filters: exclusive (not expired), one open request per property, at most 2 open requests per agent.
create or replace function public.crm_portal_request_check() returns trigger
language plpgsql security definer set search_path to 'public'
as $$
declare p public.crm_properties; n int;
begin
  select * into p from public.crm_properties where id = new.property_id;
  if not found then raise exception 'הנכס לא נמצא'; end if;
  if not public.crm_is_admin() and not (p.owner_key = new.agent_key or new.agent_key = any(p.co_keys)) then
    raise exception 'אפשר לבקש פרסום רק לנכס שלך'; end if;
  if not coalesce(p.exclusive, false) or (p.excl_until is not null and p.excl_until < current_date) then
    raise exception 'פרסום ביד2 ובמדלן רק לנכס בבלעדיות בתוקף'; end if;
  if exists (select 1 from public.crm_portal_requests where property_id = new.property_id and status = 'pending') then
    raise exception 'כבר יש בקשה פתוחה לנכס הזה'; end if;
  select count(*) into n from public.crm_portal_requests where agent_key = new.agent_key and status = 'pending';
  if n >= 2 then raise exception 'יש לך כבר 2 בקשות פתוחות – אפשר לשלוח חדשה אחרי שאחת תטופל'; end if;
  return new;
end $$;
drop trigger if exists t_portal_request_check on public.crm_portal_requests;
create trigger t_portal_request_check before insert on public.crm_portal_requests for each row execute function public.crm_portal_request_check();

drop policy if exists portal_select on public.crm_portal_requests;
create policy portal_select on public.crm_portal_requests for select to authenticated using (public.crm_is_admin() or agent_key = public.crm_me());
drop policy if exists portal_insert on public.crm_portal_requests;
create policy portal_insert on public.crm_portal_requests for insert to authenticated
  with check (agent_key = public.crm_me() and status = 'pending' and decided_by is null and decided_at is null);
drop policy if exists portal_cancel_own on public.crm_portal_requests;
create policy portal_cancel_own on public.crm_portal_requests for update to authenticated
  using (agent_key = public.crm_me() and status = 'pending')
  with check (agent_key = public.crm_me() and status in ('pending','cancelled') and decided_by is null);
drop policy if exists portal_decide on public.crm_portal_requests;
create policy portal_decide on public.crm_portal_requests for update to authenticated
  using (public.crm_portal_admin()) with check (public.crm_portal_admin());

-- Dec 3 (later): more portals – Komo, Homeless, onmap, Janglo
alter table public.crm_portal_requests drop constraint if exists crm_portal_requests_portals_check;
alter table public.crm_portal_requests add constraint crm_portal_requests_portals_check
  check (portals <@ array['yad2','madlan','komo','homeless','onmap','janglo']::text[] and cardinality(portals) > 0);
