-- Personal CRM, stage 4. Ours.
--
-- The API for bots (xAI Grok) and agents (Claude). The Edge Function
-- crm-api (supabase/functions/crm-api) is a thin door: it hashes the
-- caller's key and calls public.crm_api(key_hash, action, args). Everything
-- else is here, so it is one place to read and test.
--
--   api keys      hub_private.api_keys: name, sha256 of the key, scopes.
--                 A key is shown once, when made in the app (Bots page).
--   actions       read: get_projects, search_people, get_person, list_due
--                 write: upsert_person, add_to_project, move_stage,
--                        set_next_step, log_touch, add_meeting,
--                        link_granola, add_relationship
--                 admin: create_project
--   activity      every write is in audit_log with via = 'bot' and the
--                 key's name as the actor. undo_change(audit id) restores
--                 the row as it was.

-- ------------------------------------------------------------ audit: bot
alter table public.audit_log drop constraint audit_log_via_known;
alter table public.audit_log add constraint audit_log_via_known
    check (via in ('ui', 'claude', 'job', 'dashboard', 'bot'));

-- The audit trigger learns the bot's name from the setting hub.actor.
create or replace function public.hub_audit_row() returns trigger
    language plpgsql security definer
    set search_path to ''
    as $$
declare
    v_old jsonb;
    v_new jsonb;
    v_row jsonb;
    v_id text;
    v_uid uuid;
    v_handle text;
    v_action text;
    v_via text;
    v_role text;
begin
    if tg_op = 'TRUNCATE' then
        v_id := '*';
    else
        if tg_op <> 'INSERT' then
            v_old := to_jsonb(old);
        end if;
        if tg_op <> 'DELETE' then
            v_new := to_jsonb(new);
        end if;
        if tg_op = 'UPDATE' and v_old = v_new then
            return null;
        end if;
        v_row := coalesce(v_new, v_old);
        v_id := v_row ->> 'id';
    end if;

    begin
        v_uid := auth.uid();
        v_role := nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role';
    exception when others then
        v_uid := null;
        v_role := null;
    end;
    if v_uid is not null then
        select s.handle into v_handle from public.sales s where s.user_id = v_uid;
    end if;

    v_action := nullif(current_setting('hub.action', true), '');
    v_via := nullif(current_setting('hub.via', true), '');
    if v_via = 'bot' then
        v_handle := nullif(current_setting('hub.actor', true), '');
    end if;
    if v_action is null or v_via is null or v_via not in ('ui', 'claude', 'bot') then
        v_action := lower(tg_op);
        v_via := case
            when v_uid is not null then 'ui'
            when current_setting('role', true) = 'service_role'
                or v_role = 'service_role'
                or session_user in ('authenticator', 'service_role', 'supabase_auth_admin',
                                    'supabase_storage_admin') then 'job'
            else 'dashboard'
        end;
    end if;

    insert into public.audit_log (actor_user_id, actor_handle, via, action, table_name, row_id, old_row, new_row)
    values (v_uid, v_handle, v_via, v_action, tg_table_name, coalesce(v_id, '?'), v_old, v_new);
    return null;
end;
$$;

-- ------------------------------------------------------------ keys
create table hub_private.api_keys (
    id bigint generated always as identity primary key,
    name text not null unique,
    key_hash text not null unique,
    key_hint text not null,
    scopes text[] not null default array['read', 'write'],
    created_at timestamp with time zone not null default now(),
    last_used_at timestamp with time zone,
    revoked_at timestamp with time zone,
    constraint api_keys_name_shape check (name ~ '^[a-z][a-z0-9-]{1,40}$'),
    constraint api_keys_scopes_known check (scopes <@ array['read', 'write', 'admin'])
);
revoke all on table hub_private.api_keys from public, anon, authenticated, service_role;

-- Make a key: only a signed-in administrator. Returns the key once.
create function public.create_api_key(name text, scopes text[] default array['read', 'write'])
    returns jsonb
    language plpgsql security definer
    set search_path to ''
    as $$
declare
    v_key text := 'crm_' || pg_catalog.encode(extensions.gen_random_bytes(24), 'hex');
    v_name text := lower(btrim(coalesce($1, '')));
begin
    if not coalesce(public.is_admin(), false) then
        raise exception 'only the administrator can make a bot key';
    end if;
    if v_name !~ '^[a-z][a-z0-9-]{1,40}$' then
        raise exception 'the bot name must be lowercase letters, digits or -, for example linkedin-bot';
    end if;
    if exists (select 1 from hub_private.api_keys k where k.name = v_name and k.revoked_at is null) then
        raise exception 'a bot named % already has a key: revoke it first, or pick another name', v_name;
    end if;
    -- a revoked key of the same name makes room for the new one
    delete from hub_private.api_keys k where k.name = v_name and k.revoked_at is not null;
    insert into hub_private.api_keys (name, key_hash, key_hint, scopes)
    values (v_name, public.hub_sha256(v_key), right(v_key, 4), coalesce($2, array['read', 'write']));
    return jsonb_build_object('name', v_name, 'key', v_key, 'scopes', coalesce($2, array['read', 'write']));
end;
$$;

create function public.revoke_api_key(name text) returns void
    language plpgsql security definer
    set search_path to ''
    as $$
begin
    if not coalesce(public.is_admin(), false) then
        raise exception 'only the administrator can revoke a bot key';
    end if;
    update hub_private.api_keys k set revoked_at = now()
     where k.name = lower(btrim($1)) and k.revoked_at is null;
    if not found then
        raise exception 'no active bot key has the name %', $1;
    end if;
end;
$$;

create function public.list_api_keys() returns table (
        name text, key_hint text, scopes text[], created_at timestamptz,
        last_used_at timestamptz, revoked_at timestamptz)
    language plpgsql security definer stable
    set search_path to ''
    as $$
begin
    if not coalesce(public.is_admin(), false) then
        raise exception 'only the administrator can list bot keys';
    end if;
    return query select k.name, k.key_hint, k.scopes, k.created_at, k.last_used_at, k.revoked_at
                 from hub_private.api_keys k order by k.created_at;
end;
$$;

revoke all on function public.create_api_key(text, text[]) from public, anon;
revoke all on function public.revoke_api_key(text) from public, anon;
revoke all on function public.list_api_keys() from public, anon;
grant execute on function public.create_api_key(text, text[]) to authenticated;
grant execute on function public.revoke_api_key(text) to authenticated;
grant execute on function public.list_api_keys() to authenticated;

-- ------------------------------------------------------------ helpers
-- A project by slug or id (text).
create function public.api_project(ref text) returns public.projects
    language plpgsql stable
    set search_path to ''
    as $$
declare
    v public.projects;
begin
    select p.* into v from public.projects p
     where p.slug = lower(btrim(coalesce($1, ''))) or p.id::text = btrim(coalesce($1, ''));
    if not found then
        raise exception 'no project %: use one of %', coalesce($1, '(none)'),
            (select string_agg(p.slug, ', ' order by p.position) from public.projects p where not p.archived);
    end if;
    return v;
end;
$$;

-- A person by person code, contact id, email or LinkedIn URL. Null if none.
create function public.api_find_contact(ref text) returns public.contacts
    language plpgsql stable
    set search_path to ''
    as $$
declare
    v public.contacts;
    v_ref text := btrim(coalesce($1, ''));
begin
    if v_ref = '' then
        return null;
    end if;
    select c.* into v from public.contacts c
     where c.person_code = upper(v_ref)
        or c.id::text = v_ref
        or c.contact_key = lower(v_ref)
        or lower(rtrim(c.linkedin_url, '/')) = lower(rtrim(v_ref, '/'))
        or exists (select 1 from jsonb_array_elements(coalesce(c.email_jsonb, '[]'::jsonb)) e
                    where lower(e ->> 'email') = lower(v_ref))
     order by c.id
     limit 1;
    if not found then
        return null;
    end if;
    return v;
end;
$$;

create function public.api_contact(ref text) returns public.contacts
    language plpgsql stable
    set search_path to ''
    as $$
declare
    v public.contacts := public.api_find_contact($1);
begin
    if v.id is null then
        raise exception 'no person matches %: give a person code, an email or a LinkedIn URL', coalesce($1, '(none)');
    end if;
    return v;
end;
$$;

-- A person as JSON, with their projects.
create function public.api_person_json(contact_id bigint) returns jsonb
    language sql stable
    set search_path to ''
    as $$
        select jsonb_build_object(
            'person_code', c.person_code,
            'id', c.id,
            'first_name', c.first_name,
            'last_name', c.last_name,
            'title', c.title,
            'company', co.name,
            'emails', coalesce((select jsonb_agg(e ->> 'email') from jsonb_array_elements(c.email_jsonb) e), '[]'::jsonb),
            'linkedin_url', c.linkedin_url,
            'projects', coalesce((
                select jsonb_agg(jsonb_build_object(
                    'project', b.project_slug, 'stage', b.stage, 'priority', b.priority,
                    'next_step', b.next_step, 'next_due', b.next_due,
                    'last_touch_at', b.last_touch_at, 'nudge_count', b.nudge_count,
                    'source', b.source) order by b.project_id)
                from public.project_board b where b.contact_id = c.id), '[]'::jsonb))
        from public.contacts c left join public.companies co on co.id = c.company_id
        where c.id = $1
    $$;

-- The owner's sales row: touches and meetings made by a bot are filed under it.
create function public.api_owner_id() returns bigint
    language sql stable
    set search_path to ''
    as $$ select s.id from public.sales s where s.administrator order by s.id limit 1 $$;

create function public.api_text(args jsonb, key text, max_length integer default 2000) returns text
    language plpgsql immutable
    set search_path to ''
    as $$
declare
    v text := nullif(btrim(coalesce($1 ->> $2, '')), '');
begin
    if v is not null and char_length(v) > $3 then
        raise exception '% is too long: % characters, the limit is %', $2, char_length(v), $3;
    end if;
    return v;
end;
$$;

-- ------------------------------------------------------------ the API
create function public.crm_api(key_hash text, action text, args jsonb default '{}'::jsonb)
    returns jsonb
    language plpgsql security definer
    set search_path to ''
    as $$
declare
    v_key hub_private.api_keys;
    v_action text := lower(btrim(coalesce($2, '')));
    v_args jsonb := coalesce($3, '{}'::jsonb);
    v_scope text;
    v_project public.projects;
    v_c public.contacts;
    v_pp public.project_people;
    v_result jsonb;
    v_email text;
    v_linkedin text;
    v_matched text;
    v_id bigint;
    v_company bigint;
    v_date timestamptz;
    v_people jsonb;
    v_ref text;
begin
    select k.* into v_key from hub_private.api_keys k where k.key_hash = $1 and k.revoked_at is null;
    if not found then
        raise exception 'invalid or revoked key' using errcode = '28000';
    end if;

    v_scope := case
        when v_action in ('get_projects', 'search_people', 'get_person', 'list_due') then 'read'
        when v_action in ('upsert_person', 'add_to_project', 'move_stage', 'set_next_step', 'log_touch',
                          'add_meeting', 'link_granola', 'add_relationship') then 'write'
        when v_action in ('create_project') then 'admin'
        else null end;
    if v_scope is null then
        raise exception 'unknown action %', left(v_action, 60);
    end if;
    if not (v_scope = any (v_key.scopes)) then
        raise exception 'the key % has no % scope', v_key.name, v_scope using errcode = '42501';
    end if;

    update hub_private.api_keys k set last_used_at = now() where k.id = v_key.id;
    perform pg_catalog.set_config('hub.action', 'api:' || v_action, true);
    perform pg_catalog.set_config('hub.via', 'bot', true);
    perform pg_catalog.set_config('hub.actor', v_key.name, true);

    -- ---------------------------------------------------------- read
    if v_action = 'get_projects' then
        select coalesce(jsonb_agg(jsonb_build_object(
            'slug', p.slug, 'name', p.name, 'description', p.description,
            'stages', p.stages, 'templates', p.templates, 'cadence', p.cadence,
            'strategy', p.strategy,
            'people', (select count(*) from public.project_people pp where pp.project_id = p.id))
            order by p.position), '[]'::jsonb)
        into v_result from public.projects p where not p.archived;
        return v_result;

    elsif v_action = 'search_people' then
        v_ref := public.api_text(v_args, 'query', 200);
        if v_ref is null then
            raise exception 'query is empty: give a name, an email, a company or a LinkedIn URL';
        end if;
        if v_args ? 'project' then
            v_project := public.api_project(v_args ->> 'project');
        end if;
        select coalesce(jsonb_agg(public.api_person_json(c.id) order by c.last_name, c.first_name), '[]'::jsonb)
        into v_result
        from (
            select c.* from public.contacts c left join public.companies co on co.id = c.company_id
            where (c.fts @@ public.search_query(v_ref)
                   or c.contact_key = lower(v_ref)
                   or lower(c.linkedin_url) like '%' || lower(v_ref) || '%'
                   or co.name ilike '%' || v_ref || '%')
              and (v_project.id is null or exists (
                   select 1 from public.project_people pp where pp.contact_id = c.id and pp.project_id = v_project.id))
            order by c.id limit 25) c;
        return v_result;

    elsif v_action = 'get_person' then
        v_c := public.api_contact(v_args ->> 'person');
        v_result := public.api_person_json(v_c.id) || jsonb_build_object(
            'touches', coalesce((select jsonb_agg(jsonb_build_object(
                    'date', n.date, 'channel', n.channel, 'text', left(n.text, 500),
                    'project', p.slug, 'external_ref', n.external_ref) order by n.date desc)
                from (select * from public.contact_notes n2 where n2.contact_id = v_c.id order by n2.date desc limit 20) n
                left join public.projects p on p.id = n.project_id), '[]'::jsonb),
            'meetings', coalesce((select jsonb_agg(jsonb_build_object(
                    'id', m.id, 'title', m.title, 'starts_at', m.starts_at, 'project', m.project_slug,
                    'granola_url', m.granola_url) order by m.starts_at desc)
                from public.meeting_list m where v_c.id = any (m.contact_ids)), '[]'::jsonb),
            'connections', coalesce((select jsonb_agg(jsonb_build_object(
                    'type', l.type, 'direction', l.direction, 'other', l.first_name || ' ' || l.last_name,
                    'other_id', l.other_id))
                from public.person_links l where l.contact_id = v_c.id), '[]'::jsonb));
        return v_result;

    elsif v_action = 'list_due' then
        if v_args ? 'project' then
            v_project := public.api_project(v_args ->> 'project');
        end if;
        select coalesce(jsonb_agg(jsonb_build_object(
                'person_code', b.person_code, 'name', b.first_name || ' ' || b.last_name,
                'project', b.project_slug, 'stage', b.stage, 'next_step', b.next_step,
                'next_due', b.next_due, 'overdue', b.next_due < current_date) order by b.next_due), '[]'::jsonb)
        into v_result
        from public.project_board b
        where b.next_due is not null
          and b.next_due <= current_date + coalesce((v_args ->> 'days')::integer, 7)
          and (v_project.id is null or b.project_id = v_project.id);
        return v_result;

    -- ---------------------------------------------------------- write
    elsif v_action = 'upsert_person' then
        v_email := lower(public.api_text(v_args, 'email', 200));
        v_linkedin := public.api_text(v_args, 'linkedin_url', 300);
        if v_linkedin is not null then
            v_c := public.api_find_contact(v_linkedin);
            v_matched := case when v_c.id is not null then 'linkedin_url' end;
        end if;
        if v_c.id is null and v_email is not null then
            v_c := public.api_find_contact(v_email);
            v_matched := case when v_c.id is not null then 'email' end;
        end if;
        if v_args ? 'company' and public.api_text(v_args, 'company', 200) is not null then
            select co.id into v_company from public.companies co
             where lower(co.name) = lower(public.api_text(v_args, 'company', 200)) limit 1;
            if v_company is null then
                insert into public.companies (name, sales_id)
                values (public.api_text(v_args, 'company', 200), public.api_owner_id())
                returning id into v_company;
            end if;
        end if;
        if v_c.id is null then
            insert into public.contacts (first_name, last_name, title, company_id, linkedin_url,
                                         email_jsonb, phone_jsonb, tags, sales_id, background)
            values (public.api_text(v_args, 'first_name', 100), public.api_text(v_args, 'last_name', 100),
                    public.api_text(v_args, 'title', 200), v_company, v_linkedin,
                    case when v_email is null then '[]'::jsonb
                         else jsonb_build_array(jsonb_build_object('email', v_email, 'type', 'Work')) end,
                    '[]'::jsonb, '{}', public.api_owner_id(), public.api_text(v_args, 'background', 5000))
            returning * into v_c;
        else
            -- fill blanks only: a bot never overwrites what is on file
            update public.contacts c set
                title = coalesce(c.title, public.api_text(v_args, 'title', 200)),
                company_id = coalesce(c.company_id, v_company),
                linkedin_url = coalesce(nullif(c.linkedin_url, ''), v_linkedin),
                email_jsonb = case
                    when v_email is not null and not exists (
                        select 1 from jsonb_array_elements(coalesce(c.email_jsonb, '[]'::jsonb)) e
                        where lower(e ->> 'email') = v_email)
                    then coalesce(c.email_jsonb, '[]'::jsonb) || jsonb_build_array(jsonb_build_object('email', v_email, 'type', 'Work'))
                    else c.email_jsonb end
            where c.id = v_c.id;
        end if;
        if v_args ? 'project' then
            v_project := public.api_project(v_args ->> 'project');
            insert into public.project_people (project_id, contact_id, stage, priority, source, notes)
            values (v_project.id, v_c.id, public.api_text(v_args, 'stage', 60),
                    (v_args ->> 'priority')::smallint, public.api_text(v_args, 'source', 300),
                    public.api_text(v_args, 'notes', 5000))
            on conflict (project_id, contact_id) do nothing;
        end if;
        return public.api_person_json(v_c.id) || jsonb_build_object(
            'created', v_matched is null, 'matched_by', v_matched);

    elsif v_action = 'add_to_project' then
        v_c := public.api_contact(v_args ->> 'person');
        v_project := public.api_project(v_args ->> 'project');
        insert into public.project_people (project_id, contact_id, stage, priority, source, notes)
        values (v_project.id, v_c.id, public.api_text(v_args, 'stage', 60),
                (v_args ->> 'priority')::smallint, public.api_text(v_args, 'source', 300),
                public.api_text(v_args, 'notes', 5000))
        on conflict (project_id, contact_id) do nothing;
        return public.api_person_json(v_c.id);

    elsif v_action in ('move_stage', 'set_next_step') then
        v_c := public.api_contact(v_args ->> 'person');
        v_project := public.api_project(v_args ->> 'project');
        select pp.* into v_pp from public.project_people pp
         where pp.project_id = v_project.id and pp.contact_id = v_c.id;
        if not found then
            raise exception '% is not in the project %: add_to_project first', v_c.person_code, v_project.slug;
        end if;
        if v_action = 'move_stage' then
            if public.api_text(v_args, 'stage', 60) is null then
                raise exception 'stage is empty: use one of %',
                    (select string_agg(s ->> 'value', ', ') from jsonb_array_elements(v_project.stages) s);
            end if;
            update public.project_people pp set stage = public.api_text(v_args, 'stage', 60) where pp.id = v_pp.id;
        else
            update public.project_people pp
               set next_step = public.api_text(v_args, 'next_step', 300),
                   next_due = case when public.api_text(v_args, 'next_step', 300) is null then null
                                   else (v_args ->> 'next_due')::date end
             where pp.id = v_pp.id;
        end if;
        return public.api_person_json(v_c.id);

    elsif v_action = 'log_touch' then
        v_c := public.api_contact(v_args ->> 'person');
        v_ref := public.api_text(v_args, 'external_ref', 300);
        if v_ref is not null then
            select n.id into v_id from public.contact_notes n where n.external_ref = v_ref;
            if v_id is not null then
                return public.api_person_json(v_c.id) || jsonb_build_object('touch_id', v_id, 'duplicate', true);
            end if;
        end if;
        if v_args ? 'project' then
            v_project := public.api_project(v_args ->> 'project');
        end if;
        v_date := coalesce((v_args ->> 'date')::timestamptz, now());
        insert into public.contact_notes (contact_id, date, sales_id, channel, text, project_id,
                                          next_step, next_due, external_ref)
        values (v_c.id, v_date, public.api_owner_id(),
                coalesce(public.api_text(v_args, 'channel', 20), 'other'),
                coalesce(public.api_text(v_args, 'summary', 10000), '(no text)'),
                v_project.id, public.api_text(v_args, 'next_step', 300),
                case when public.api_text(v_args, 'next_step', 300) is null then null
                     else (v_args ->> 'next_due')::date end,
                v_ref)
        returning id into v_id;
        if v_args ? 'stage' and v_project.id is not null then
            update public.project_people pp set stage = public.api_text(v_args, 'stage', 60)
             where pp.project_id = v_project.id and pp.contact_id = v_c.id;
        end if;
        return public.api_person_json(v_c.id) || jsonb_build_object('touch_id', v_id, 'duplicate', false);

    elsif v_action in ('add_meeting', 'link_granola') then
        v_ref := public.api_text(v_args, 'granola_url', 500);
        if v_action = 'link_granola' and v_ref is null then
            raise exception 'granola_url is empty';
        end if;
        if v_args ? 'project' then
            v_project := public.api_project(v_args ->> 'project');
        end if;
        -- the same Granola note is one meeting
        if v_ref is not null then
            select m.id into v_id from public.meetings m where m.granola_url = v_ref;
        end if;
        if v_id is null and v_args ? 'meeting_id' then
            select m.id into v_id from public.meetings m where m.id = (v_args ->> 'meeting_id')::bigint;
        end if;
        if v_id is null then
            if public.api_text(v_args, 'title', 200) is null or v_args ->> 'starts_at' is null then
                raise exception 'a new meeting needs a title and starts_at';
            end if;
            insert into public.meetings (title, starts_at, project_id, granola_url, summary, sales_id)
            values (public.api_text(v_args, 'title', 200), (v_args ->> 'starts_at')::timestamptz,
                    v_project.id, v_ref, public.api_text(v_args, 'summary', 20000), public.api_owner_id())
            returning id into v_id;
        else
            update public.meetings m set
                granola_url = coalesce(v_ref, m.granola_url),
                summary = coalesce(public.api_text(v_args, 'summary', 20000), m.summary),
                project_id = coalesce(m.project_id, v_project.id)
            where m.id = v_id;
        end if;
        for v_people in select jsonb_array_elements(coalesce(v_args -> 'people', '[]'::jsonb)) loop
            v_c := public.api_contact(v_people #>> '{}');
            insert into public.meeting_people (meeting_id, contact_id) values (v_id, v_c.id)
            on conflict (meeting_id, contact_id) do nothing;
        end loop;
        select to_jsonb(m) into v_result from public.meeting_list m where m.id = v_id;
        return v_result;

    elsif v_action = 'add_relationship' then
        v_c := public.api_contact(v_args ->> 'person');
        v_id := (public.api_contact(v_args ->> 'other')).id;
        insert into public.relationships (from_contact_id, to_contact_id, type, note)
        values (v_c.id, v_id, coalesce(public.api_text(v_args, 'type', 20), 'knows'),
                public.api_text(v_args, 'note', 1000))
        on conflict (from_contact_id, to_contact_id, type) do nothing;
        return public.api_person_json(v_c.id);

    -- ---------------------------------------------------------- admin
    elsif v_action = 'create_project' then
        insert into public.projects (slug, name, description, color, position, strategy, stages)
        values (
            coalesce(public.api_text(v_args, 'slug', 41),
                     trim(both '-' from left(regexp_replace(lower(public.api_text(v_args, 'name', 80)), '[^a-z0-9]+', '-', 'g'), 41))),
            public.api_text(v_args, 'name', 80),
            public.api_text(v_args, 'description', 500),
            coalesce(public.api_text(v_args, 'color', 7), '#7dbde8'),
            (select coalesce(max(p.position), 0) + 1 from public.projects p),
            public.api_text(v_args, 'strategy', 5000),
            coalesce(v_args -> 'stages', public.default_project_stages()))
        returning * into v_project;
        return to_jsonb(v_project);
    end if;
    raise exception 'unknown action %', v_action;
end;
$$;

revoke all on function public.crm_api(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.crm_api(text, text, jsonb) to service_role;

-- helpers run inside crm_api (security definer, as the owner): no grants
revoke all on function public.api_project(text), public.api_find_contact(text), public.api_contact(text),
    public.api_person_json(bigint), public.api_owner_id(), public.api_text(jsonb, text, integer)
    from public, anon, authenticated, service_role;

-- ------------------------------------------------------------ undo
create table public.undone_changes (
    id bigint generated always as identity unique,
    audit_id bigint primary key references public.audit_log (id),
    undone_at timestamp with time zone not null default now(),
    undone_by uuid
);
alter table public.undone_changes enable row level security;
create policy undone_read on public.undone_changes for select to authenticated using (true);
revoke all on table public.undone_changes from public, anon, authenticated, service_role;
grant select on table public.undone_changes to authenticated, service_role;

-- Undo one change from the activity log: an update is reversed, an insert
-- is deleted, a delete is put back. Contacts are never deleted, so undoing
-- the creation of a person is refused (remove them from the project instead).
create function public.undo_change(audit_id bigint) returns jsonb
    language plpgsql security definer
    set search_path to ''
    as $$
declare
    v public.audit_log;
    v_cols text;
begin
    if auth.uid() is null or not exists (select 1 from public.sales s where s.user_id = auth.uid()) then
        raise exception 'sign in first';
    end if;
    select a.* into v from public.audit_log a where a.id = $1;
    if not found then
        raise exception 'no change has the id %', $1;
    end if;
    if exists (select 1 from public.undone_changes u where u.audit_id = v.id) then
        raise exception 'this change is already undone';
    end if;
    if v.table_name not in ('project_people', 'projects', 'meetings', 'meeting_people', 'relationships',
                            'contacts', 'contact_notes', 'companies') then
        raise exception 'a change to % cannot be undone here', v.table_name;
    end if;

    perform pg_catalog.set_config('hub.action', 'undo', true);
    perform pg_catalog.set_config('hub.via', 'ui', true);

    if v.action like '%insert%' or (v.old_row is null and v.new_row is not null) then
        if v.table_name in ('contacts', 'projects', 'companies') then
            raise exception 'a new % is not deleted by undo: archive or edit it instead', v.table_name;
        end if;
        execute format('delete from public.%I where id = $1', v.table_name) using (v.row_id)::bigint;
    elsif v.new_row is null and v.old_row is not null then
        -- put a deleted row back, with its id
        select string_agg(format('%I', c.column_name), ', ' order by c.ordinal_position) into v_cols
        from information_schema.columns c
        where c.table_schema = 'public' and c.table_name = v.table_name and c.is_generated = 'NEVER'
          and v.old_row ? c.column_name;
        execute format('insert into public.%I (%s) overriding system value select %s from jsonb_populate_record(null::public.%I, $1)',
                       v.table_name, v_cols, v_cols, v.table_name) using v.old_row;
    else
        -- an update: set back every column that changed
        select string_agg(format('%I = r.%I', c.column_name, c.column_name), ', ') into v_cols
        from information_schema.columns c
        where c.table_schema = 'public' and c.table_name = v.table_name and c.is_generated = 'NEVER'
          and c.column_name not in ('id', 'updated_at', 'fts')
          and (v.old_row -> c.column_name) is distinct from (v.new_row -> c.column_name);
        if v_cols is null then
            raise exception 'this change has nothing to undo';
        end if;
        execute format('update public.%I t set %s from jsonb_populate_record(null::public.%I, $1) r where t.id = $2',
                       v.table_name, v_cols, v.table_name) using v.old_row, (v.row_id)::bigint;
    end if;
    insert into public.undone_changes (audit_id, undone_by) values (v.id, auth.uid());
    perform pg_catalog.set_config('hub.action', '', true);
    perform pg_catalog.set_config('hub.via', '', true);
    return jsonb_build_object('undone', v.id, 'table', v.table_name);
end;
$$;

revoke all on function public.undo_change(bigint) from public, anon;
grant execute on function public.undo_change(bigint) to authenticated;
