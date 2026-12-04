-- Client page: structured preferences, and the client's reaction to each property shown to them.
alter table public.crm_clients add column if not exists prefs jsonb not null default '{}'::jsonb;
alter table public.crm_client_sent add column if not exists reaction text;
alter table public.crm_client_sent add column if not exists reaction_note text;
alter table public.crm_client_sent drop constraint if exists crm_client_sent_reaction_check;
alter table public.crm_client_sent add constraint crm_client_sent_reaction_check check (reaction is null or reaction in ('like','maybe','no'));
alter table public.crm_client_sent drop constraint if exists crm_client_sent_status_check;
alter table public.crm_client_sent add constraint crm_client_sent_status_check check (status in ('sent','dismissed','viewed'));

-- Property page: who was sent / visited a property and what they thought (crm_property_feedback) – see the migration
-- "crm_property_feedback" applied Dec 4 2026: security definer, callable by the property's agents and admins,
-- another agent's client returned without a name.
