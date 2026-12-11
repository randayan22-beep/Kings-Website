-- WhatsApp client sync: agents link their WhatsApp (pairing code) to the bridge service on the office Mac;
-- the bridge pulls contact names + last-chat dates (never message content) into wa_contacts,
-- and the agent approves who becomes a client in the existing "ייבוא הלקוחות שלי" flow.

create table if not exists public.wa_links (
  agent_key text primary key references public.crm_profiles(key) on delete cascade,
  phone text,
  status text not null default 'new',          -- new | pairing | linked | unlinking | unlinked | error
  pairing_code text,
  consent_at timestamptz,
  allow_admin boolean not null default false,  -- agent lets management press "sync" for them
  linked_at timestamptz,
  last_sync_at timestamptz,
  reviewed_at timestamptz,
  contacts_n int,
  error text,
  updated_at timestamptz not null default now()
);

create table if not exists public.wa_jobs (
  id bigserial primary key,
  agent_key text not null references public.crm_profiles(key) on delete cascade,
  kind text not null check (kind in ('pair','sync','unlink')),
  status text not null default 'queued',       -- queued | running | done | error
  requested_by text,
  result jsonb,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  done_at timestamptz
);
create index if not exists wa_jobs_q on public.wa_jobs(status, created_at);

create table if not exists public.wa_contacts (
  agent_key text not null references public.crm_profiles(key) on delete cascade,
  phone text not null,                         -- digits, international (9725...)
  name text,                                   -- name saved in the agent's phone
  push_name text,                              -- name the contact set in WhatsApp
  last_chat_at timestamptz,
  state text not null default 'new',           -- new | skip | added
  seen_at timestamptz not null default now(),
  primary key (agent_key, phone)
);

create table if not exists public.wa_bridge (
  id int primary key default 1 check (id = 1),
  token text not null,
  last_beat timestamptz,
  version text
);
insert into public.wa_bridge (id, token)
  values (1, replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
  on conflict (id) do nothing;

alter table public.wa_links enable row level security;
alter table public.wa_jobs enable row level security;
alter table public.wa_contacts enable row level security;
alter table public.wa_bridge enable row level security;   -- no policies: only the functions below touch it

drop policy if exists wa_links_read on public.wa_links;
create policy wa_links_read on public.wa_links for select using (agent_key = public.crm_me() or public.crm_is_admin());
drop policy if exists wa_jobs_read on public.wa_jobs;
create policy wa_jobs_read on public.wa_jobs for select using (agent_key = public.crm_me() or public.crm_is_admin());
-- contacts are private to the agent (management cannot read them)
drop policy if exists wa_contacts_own on public.wa_contacts;
create policy wa_contacts_own on public.wa_contacts for select using (agent_key = public.crm_me());
drop policy if exists wa_contacts_upd on public.wa_contacts;
create policy wa_contacts_upd on public.wa_contacts for update using (agent_key = public.crm_me()) with check (agent_key = public.crm_me());

-- ---------- called by the CRM (signed-in agent) ----------
create or replace function public.wa_request(p_kind text, p_agent text default null, p_phone text default null, p_allow_admin boolean default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_me text := crm_me(); v_ag text := coalesce(nullif(p_agent, ''), crm_me()); l wa_links; v_id bigint; v_ph text;
begin
  if v_me is null then raise exception 'not signed in'; end if;
  if v_ag <> v_me and not crm_is_admin() then raise exception 'not allowed'; end if;
  select * into l from wa_links where agent_key = v_ag;

  if p_kind = 'pair' then
    if v_ag <> v_me then raise exception 'only the agent can link their own WhatsApp'; end if;
    v_ph := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
    if v_ph like '0%' then v_ph := '972' || substr(v_ph, 2); end if;
    if length(v_ph) < 10 then raise exception 'bad phone'; end if;
    insert into wa_links (agent_key, phone, status, consent_at, allow_admin, pairing_code, error, updated_at)
      values (v_ag, v_ph, 'pairing', now(), coalesce(p_allow_admin, false), null, null, now())
      on conflict (agent_key) do update set phone = excluded.phone, status = 'pairing', consent_at = now(),
        allow_admin = coalesce(p_allow_admin, wa_links.allow_admin), pairing_code = null, error = null, updated_at = now();
    update wa_jobs set status = 'error', result = '{"msg":"replaced"}', done_at = now() where agent_key = v_ag and status in ('queued','running') and kind = 'pair';
    insert into wa_jobs (agent_key, kind, requested_by) values (v_ag, 'pair', v_me) returning id into v_id;

  elsif p_kind = 'sync' then
    if l.status is distinct from 'linked' then raise exception 'not linked'; end if;
    if v_ag <> v_me and not l.allow_admin then raise exception 'agent did not allow management sync'; end if;
    select id into v_id from wa_jobs where agent_key = v_ag and kind = 'sync' and status in ('queued','running') limit 1;
    if v_id is null then insert into wa_jobs (agent_key, kind, requested_by) values (v_ag, 'sync', v_me) returning id into v_id; end if;

  elsif p_kind = 'unlink' then
    update wa_links set status = 'unlinking', updated_at = now() where agent_key = v_ag;
    insert into wa_jobs (agent_key, kind, requested_by) values (v_ag, 'unlink', v_me) returning id into v_id;

  elsif p_kind = 'allow' then
    if v_ag <> v_me then raise exception 'only the agent can change this'; end if;
    update wa_links set allow_admin = coalesce(p_allow_admin, false), updated_at = now() where agent_key = v_ag;

  elsif p_kind = 'reviewed' then
    update wa_links set reviewed_at = now() where agent_key = v_ag;

  else raise exception 'unknown kind %', p_kind; end if;
  return jsonb_build_object('job', v_id);
end $$;

create or replace function public.wa_status()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'bridge_ok', coalesce((select last_beat > now() - interval '3 minutes' from wa_bridge where id = 1), false),
    'bridge_beat', (select last_beat from wa_bridge where id = 1),
    'links', coalesce((select jsonb_agg(to_jsonb(l) - 'pairing_code' || jsonb_build_object('pairing_code', case when l.agent_key = crm_me() then l.pairing_code end))
                       from wa_links l where l.agent_key = crm_me() or crm_is_admin()), '[]'::jsonb),
    'jobs', coalesce((select jsonb_agg(to_jsonb(j)) from (select * from wa_jobs where (agent_key = crm_me() or crm_is_admin()) and created_at > now() - interval '1 day' order by id desc limit 30) j), '[]'::jsonb))
  where crm_me() is not null;
$$;

-- ---------- called by the bridge service on the office Mac (token-guarded) ----------
create or replace function public.wa_svc_ok(p_token text) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from wa_bridge where id = 1 and token = p_token) $$;

create or replace function public.wa_svc_poll(p_token text, p_version text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  if not wa_svc_ok(p_token) then raise exception 'bad token'; end if;
  update wa_bridge set last_beat = now(), version = coalesce(p_version, version) where id = 1;
  -- a job stuck "running" for 10 minutes (service restarted) goes back to the queue
  update wa_jobs set status = 'queued', started_at = null where status = 'running' and started_at < now() - interval '10 minutes';
  with c as (update wa_jobs set status = 'running', started_at = now()
             where id in (select id from wa_jobs where status = 'queued' order by id limit 10 for update skip locked) returning *)
  select jsonb_build_object(
    'jobs', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'agent', c.agent_key, 'kind', c.kind, 'phone', l.phone) order by c.id) from c left join wa_links l using (agent_key)), '[]'::jsonb),
    'linked', coalesce((select jsonb_agg(agent_key) from wa_links where status in ('linked','pairing')), '[]'::jsonb))
  into r;
  return r;
end $$;

create or replace function public.wa_svc_link(p_token text, p_agent text, p_fields jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not wa_svc_ok(p_token) then raise exception 'bad token'; end if;
  update wa_links set
    status = coalesce(p_fields->>'status', status),
    pairing_code = case when p_fields ? 'pairing_code' then p_fields->>'pairing_code' else pairing_code end,
    linked_at = case when p_fields->>'status' = 'linked' and status <> 'linked' then now() else linked_at end,
    error = case when p_fields ? 'error' then p_fields->>'error' else error end,
    updated_at = now()
  where agent_key = p_agent;
end $$;

create or replace function public.wa_svc_job(p_token text, p_id bigint, p_status text, p_result jsonb default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not wa_svc_ok(p_token) then raise exception 'bad token'; end if;
  update wa_jobs set status = p_status, result = p_result, done_at = case when p_status in ('done','error') then now() end where id = p_id;
end $$;

create or replace function public.wa_svc_contacts(p_token text, p_agent text, p_rows jsonb, p_final boolean default false)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not wa_svc_ok(p_token) then raise exception 'bad token'; end if;
  insert into wa_contacts (agent_key, phone, name, push_name, last_chat_at, seen_at)
    select p_agent, x->>'phone', nullif(x->>'name', ''), nullif(x->>'push', ''), (x->>'last')::timestamptz, now()
    from jsonb_array_elements(p_rows) x where length(x->>'phone') >= 9
  on conflict (agent_key, phone) do update set
    name = coalesce(excluded.name, wa_contacts.name), push_name = coalesce(excluded.push_name, wa_contacts.push_name),
    last_chat_at = greatest(excluded.last_chat_at, wa_contacts.last_chat_at), seen_at = now();
  get diagnostics n = row_count;
  if p_final then
    update wa_links set last_sync_at = now(), contacts_n = (select count(*) from wa_contacts where agent_key = p_agent) where agent_key = p_agent;
  end if;
  return n;
end $$;

create or replace function public.wa_svc_clear(p_token text, p_agent text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not wa_svc_ok(p_token) then raise exception 'bad token'; end if;
  delete from wa_contacts where agent_key = p_agent;
  update wa_links set status = 'unlinked', pairing_code = null, contacts_n = 0, updated_at = now() where agent_key = p_agent;
end $$;

revoke all on function public.wa_request(text, text, text, boolean), public.wa_status() from public, anon;
grant execute on function public.wa_request(text, text, text, boolean), public.wa_status() to authenticated;
grant execute on function public.wa_svc_poll(text, text), public.wa_svc_link(text, text, jsonb), public.wa_svc_job(text, bigint, text, jsonb),
  public.wa_svc_contacts(text, text, jsonb, boolean), public.wa_svc_clear(text, text) to anon, authenticated;
revoke all on function public.wa_svc_ok(text) from public, anon, authenticated;

-- ---------- later the same day ----------
-- bridge remote log + self-update: wa_bridge.log / want_version; wa_svc_poll(p_token, p_version, p_log) returns {jobs, linked, want}
alter table public.wa_bridge add column if not exists log text, add column if not exists want_version text;
-- wa_svc_contacts (p_final): the agent's existing clients whose phone matches a newer WhatsApp chat get a 'wachat'
-- entry in crm_activities at the chat time, and crm_clients.last_contact_at moves to it (see migration whatsapp_sync_contact_log).
-- AI reading of chats (migration whatsapp_chat_ai): wa_contacts.ai/ai_at/ai_upto; wa_bridge.ai_day/ai_neurons/ai_cap/ai_chats;
-- wa_svc_ai_left, wa_svc_ai_save, wa_svc_done_phones (bridge); wa_ai_usage (management); allow_admin always true.
