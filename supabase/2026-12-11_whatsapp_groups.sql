-- WhatsApp groups → CRM (bridge 1.4). Kings group: only an office agent's post that explicitly says exclusive goes to
-- crm_inbox (cls 'משרד') for approval; every other post, and every post in "market" groups, goes to market_listings.
create table if not exists public.wa_groups (
  jid text primary key, name text, size int, archived boolean not null default false,
  role text not null default 'off' check (role in ('office','market','off')),
  role_auto boolean not null default true, seen_by text, posts int not null default 0, last_post_at timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.wa_groups enable row level security;
drop policy if exists wa_groups_admin on public.wa_groups;
create policy wa_groups_admin on public.wa_groups for select using (public.crm_is_admin());

create or replace function public.wa_svc_groups(p_token text, p_agent text, p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not wa_svc_ok(p_token) then raise exception 'bad token'; end if;
  insert into wa_groups (jid, name, size, archived, role, seen_by)
    select x->>'jid', x->>'name', (x->>'size')::int, coalesce((x->>'archived')::boolean, false),
      case when coalesce(x->>'name','') ~* '(קינגס|kings)' then 'office'
           when coalesce((x->>'archived')::boolean, false) and (coalesce((x->>'size')::int, 0) >= 40 or coalesce(x->>'name','') ~* '(נדל|דירות|נכסים|תיווך|מתווכ|השכרה|מכירה|real ?estate|apartments|ירושלים|jerusalem)') then 'market'
           else 'off' end,
      p_agent
    from jsonb_array_elements(p_rows) x where x->>'jid' like '%@g.us'
  on conflict (jid) do update set name = coalesce(excluded.name, wa_groups.name), size = coalesce(excluded.size, wa_groups.size),
    archived = excluded.archived, updated_at = now(),
    role = case when wa_groups.role_auto and wa_groups.role = 'off' and excluded.role <> 'off' then excluded.role else wa_groups.role end;
  return coalesce((select jsonb_object_agg(jid, role) from wa_groups where role <> 'off'), '{}'::jsonb);
end $$;

create or replace function public.wa_svc_group_roles(p_token text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not wa_svc_ok(p_token) then raise exception 'bad token'; end if;
  return coalesce((select jsonb_object_agg(jid, role) from wa_groups where role <> 'off'), '{}'::jsonb);
end $$;

create or replace function public.wa_svc_group_posts(p_token text, p_rows jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare x jsonb; g wa_groups; v_id text; v_agent text; v_src text; n int := 0; v_day date;
begin
  if not wa_svc_ok(p_token) then raise exception 'bad token'; end if;
  for x in select * from jsonb_array_elements(p_rows) loop
    select * into g from wa_groups where jid = x->>'group';
    if g.role is null or g.role = 'off' then continue; end if;
    v_id := 'wa-' || substr(md5(regexp_replace(lower(coalesce(x->>'text', '')), '\s+', ' ', 'g')), 1, 16);
    v_day := coalesce((x->>'t')::timestamptz, now())::date;
    select full_name into v_agent from crm_profiles
      where active and length(regexp_replace(coalesce(phone, ''), '\D', '', 'g')) >= 9
        and right(regexp_replace(phone, '\D', '', 'g'), 9) = right(coalesce(x->>'phone', ''), 9) limit 1;
    update wa_groups set posts = posts + 1, last_post_at = greatest(last_post_at, (x->>'t')::timestamptz) where jid = g.jid;
    if g.role = 'office' and v_agent is not null and coalesce((x->>'exclusive')::boolean, false) then
      insert into crm_inbox (id, received_at, poster, posts, cls, price, sqm, rooms, hood, address, exclusive, body)
        values (v_id, v_day, v_agent, 1, 'משרד', (x->>'price')::bigint, (x->>'sqm')::int, (x->>'rooms')::numeric, x->>'hood', x->>'address', true, x->>'text')
        on conflict (id) do update set posts = crm_inbox.posts + 1;
    else
      v_src := 'וואטסאפ: ' || coalesce(nullif(g.name, ''), 'קבוצה');
      insert into market_sources (source, started) values (v_src, current_date) on conflict do nothing;
      insert into market_listings (id, source, url, title, hood, type, rooms, sqm, price, deal, first_seen, last_seen, raw, baseline, expired)
        values (v_id, v_src, case when length(coalesce(x->>'phone', '')) >= 9 then 'https://wa.me/' || (x->>'phone') else null end,
          left(coalesce(nullif(x->>'title', ''), split_part(x->>'text', E'\n', 1)), 90), x->>'hood', coalesce(x->>'type', 'דירה'),
          (x->>'rooms')::numeric, (x->>'sqm')::int, (x->>'price')::bigint, coalesce(x->>'deal', 'מכירה'), v_day, v_day,
          jsonb_build_object('text', x->>'text', 'poster', coalesce(v_agent, x->>'name'), 'phone', x->>'phone', 'group', g.name, 'address', x->>'address'), false, false)
        on conflict (id) do update set last_seen = greatest(market_listings.last_seen, excluded.last_seen),
          price = coalesce(excluded.price, market_listings.price), removed_at = null, expired = false;
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.wa_group_set(p_jid text, p_role text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not crm_is_admin() then raise exception 'not allowed'; end if;
  if p_role not in ('office','market','off') then raise exception 'bad role'; end if;
  update wa_groups set role = p_role, role_auto = false, updated_at = now() where jid = p_jid;
end $$;

grant execute on function public.wa_svc_groups(text, text, jsonb), public.wa_svc_group_roles(text), public.wa_svc_group_posts(text, jsonb) to anon, authenticated;
revoke all on function public.wa_group_set(text, text) from public, anon;
grant execute on function public.wa_group_set(text, text) to authenticated;
