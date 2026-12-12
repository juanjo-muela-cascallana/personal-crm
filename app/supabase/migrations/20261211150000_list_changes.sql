-- Personal CRM. Ours.
--
-- Two actions on top of stage 4's crm_api:
--   list_changes (read): what changed since a time, for all projects or one.
--     The CRM Manager uses it for the Log bot and its health check.
--   update_project (admin): a project's templates (merge by name, or
--     replace), strategy, description and cadence. The /crm-templates skill
--     saves the templates it writes with it.
-- public.crm_api becomes a thin wrapper that serves these two and passes
-- every other action to the unchanged public.crm_api_core.

alter function public.crm_api(text, text, jsonb) rename to crm_api_core;
revoke all on function public.crm_api_core(text, text, jsonb) from public, anon, authenticated, service_role;

create function public.crm_api(key_hash text, action text, args jsonb default '{}'::jsonb)
    returns jsonb
    language plpgsql security definer
    set search_path to ''
    as $$
declare
    v_key hub_private.api_keys;
    v_args jsonb := coalesce($3, '{}'::jsonb);
    v_project public.projects;
    v_since timestamptz;
    v_result jsonb;
    v_action text := lower(btrim(coalesce($2, '')));
    v_templates jsonb;
    v_t jsonb;
begin
    if v_action not in ('list_changes', 'update_project') then
        return public.crm_api_core($1, $2, $3);
    end if;

    select k.* into v_key from hub_private.api_keys k where k.key_hash = $1 and k.revoked_at is null;
    if not found then
        raise exception 'invalid or revoked key' using errcode = '28000';
    end if;
    if not ((case when v_action = 'list_changes' then 'read' else 'admin' end) = any (v_key.scopes)) then
        raise exception 'the key % has no % scope', v_key.name,
            case when v_action = 'list_changes' then 'read' else 'admin' end using errcode = '42501';
    end if;
    update hub_private.api_keys k set last_used_at = now() where k.id = v_key.id;

    if v_action = 'update_project' then
        perform pg_catalog.set_config('hub.action', 'api:update_project', true);
        perform pg_catalog.set_config('hub.via', 'bot', true);
        perform pg_catalog.set_config('hub.actor', v_key.name, true);
        v_project := public.api_project(v_args ->> 'project');
        v_templates := v_project.templates;
        if v_args ? 'templates' then
            if jsonb_typeof(v_args -> 'templates') <> 'array' then
                raise exception 'templates must be a list of {name, channel, body}';
            end if;
            for v_t in select jsonb_array_elements(v_args -> 'templates') loop
                if btrim(coalesce(v_t ->> 'name', '')) = '' or btrim(coalesce(v_t ->> 'body', '')) = '' then
                    raise exception 'each template needs a name and a body';
                end if;
            end loop;
            if coalesce(v_args ->> 'mode', 'merge') = 'replace' then
                v_templates := v_args -> 'templates';
            else
                -- merge: a template with the same name is replaced, others are kept
                select coalesce(jsonb_agg(t order by ord), '[]'::jsonb) into v_templates
                from (
                    select t, ord from jsonb_array_elements(v_project.templates) with ordinality as e(t, ord)
                    where not exists (select 1 from jsonb_array_elements(v_args -> 'templates') n
                                      where lower(n ->> 'name') = lower(t ->> 'name'))
                    union all
                    select n, 1000 + ord from jsonb_array_elements(v_args -> 'templates') with ordinality as e(n, ord)
                ) x;
            end if;
        end if;
        update public.projects p set
            templates = v_templates,
            strategy = coalesce(public.api_text(v_args, 'strategy', 5000), p.strategy),
            description = coalesce(public.api_text(v_args, 'description', 500), p.description),
            cadence = coalesce(v_args -> 'cadence', p.cadence)
        where p.id = v_project.id
        returning * into v_project;
        return jsonb_build_object('slug', v_project.slug, 'templates', v_project.templates,
                                  'strategy', v_project.strategy, 'cadence', v_project.cadence);
    end if;

    v_since := coalesce((v_args ->> 'since')::timestamptz, now() - interval '24 hours');
    if v_args ? 'project' then
        v_project := public.api_project(v_args ->> 'project');
    end if;

    with changes as (
        select a.id, a.at, a.via, a.actor_handle, a.action, a.table_name,
               a.old_row, a.new_row, coalesce(a.new_row, a.old_row) as r,
               exists (select 1 from public.undone_changes u where u.audit_id = a.id) as undone
        from public.audit_log a
        where a.at >= v_since
          and a.table_name in ('project_people', 'contact_notes', 'meetings', 'meeting_people',
                               'relationships', 'contacts')
          and a.action <> 'undo'
    ), scoped as (
        select c.*,
               case c.table_name
                   when 'meeting_people' then (select m.project_id from public.meetings m where m.id = (c.r ->> 'meeting_id')::bigint)
                   when 'contacts' then null
                   when 'relationships' then null
                   else (c.r ->> 'project_id')::bigint end as project_id,
               coalesce((c.r ->> 'contact_id')::bigint,
                        case when c.table_name = 'contacts' then (c.r ->> 'id')::bigint end,
                        (c.r ->> 'from_contact_id')::bigint) as contact_id
        from changes c
    )
    select coalesce(jsonb_agg(jsonb_build_object(
            'change_id', s.id,
            'at', s.at,
            'by', case when s.via = 'bot' then 'bot:' || coalesce(s.actor_handle, '?')
                       else coalesce(s.actor_handle, s.via) end,
            'what', case
                when s.old_row is null then 'added ' || s.table_name
                when s.new_row is null then 'removed ' || s.table_name
                else 'changed ' || s.table_name end,
            'project', p.slug,
            'person', nullif(btrim(coalesce(ct.first_name, '') || ' ' || coalesce(ct.last_name, '')), ''),
            'person_code', ct.person_code,
            'stage_from', case when s.table_name = 'project_people' then s.old_row ->> 'stage' end,
            'stage_to', case when s.table_name = 'project_people' then s.new_row ->> 'stage' end,
            'next_step', case when s.table_name = 'project_people' then s.new_row ->> 'next_step' end,
            'next_due', case when s.table_name = 'project_people' then s.new_row ->> 'next_due' end,
            'touch', case when s.table_name = 'contact_notes'
                          then jsonb_build_object('channel', s.r ->> 'channel', 'text', left(s.r ->> 'text', 300)) end,
            'meeting', case when s.table_name = 'meetings'
                            then jsonb_build_object('title', s.r ->> 'title', 'starts_at', s.r ->> 'starts_at',
                                                    'granola_url', s.r ->> 'granola_url') end,
            'undone', s.undone) order by s.id), '[]'::jsonb)
    into v_result
    from scoped s
        left join public.projects p on p.id = s.project_id
        left join public.contacts ct on ct.id = s.contact_id
    where v_project.id is null or s.project_id = v_project.id;
    return v_result;
end;
$$;

revoke all on function public.crm_api(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.crm_api(text, text, jsonb) to service_role;
