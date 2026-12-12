-- Personal CRM, stage 3. Ours.
--
-- 1. Cadence: a stage can be marked "waiting" (waiting for a reply). A touch
--    logged in a project while the person is in a waiting stage, with no
--    next step given, sets the next step to a nudge N days later (the
--    project's cadence.nudge_after_days), and counts nudges up to
--    cadence.max_nudges. After the last nudge, no new nudge is set.
-- 2. Relationships between people: "introduced_by" (from was introduced by
--    to) and "knows" (from knows to).
-- 3. contact_notes.external_ref: a bot's id for a touch (for example an
--    email message id), so a bot that reads the same email twice logs it once.

-- ------------------------------------------------------------ 1. cadence
create or replace function public.default_project_stages() returns jsonb
    language sql immutable
    set search_path to ''
    as $$
        select '[
            {"value": "to-contact",  "label": "To contact",   "color": "#b6bcc6"},
            {"value": "reached-out", "label": "Reached out",  "color": "#7dbde8", "waiting": true},
            {"value": "replied",     "label": "Replied",      "color": "#e8cb7d"},
            {"value": "meeting-set", "label": "Meeting set",  "color": "#c79be8"},
            {"value": "met",         "label": "Met",          "color": "#a4e87d"},
            {"value": "follow-up",   "label": "Follow-up",    "color": "#7de8d4", "waiting": true},
            {"value": "closed",      "label": "Closed",       "color": "#5b6270"}
        ]'::jsonb
    $$;

-- mark the two waiting stages on projects that still use the default values
update public.projects p
   set stages = (
       select jsonb_agg(
           case when s ->> 'value' in ('reached-out', 'follow-up') and not (s ? 'waiting')
                then s || '{"waiting": true}'::jsonb else s end
           order by ord)
       from jsonb_array_elements(p.stages) with ordinality as e(s, ord));

create or replace function public.hub_stage_waiting(stages jsonb, stage text) returns boolean
    language sql immutable
    set search_path to ''
    as $$
        select coalesce((
            select (s ->> 'waiting')::boolean from jsonb_array_elements($1) s
            where s ->> 'value' = $2 limit 1), false)
    $$;

grant execute on function public.hub_stage_waiting(jsonb, text) to authenticated, service_role;

-- A touch in a project: remember when; a first touch moves the person from
-- the first stage to the second; in a waiting stage with no next step given,
-- set the nudge.
create or replace function public.hub_touch_moves_project() returns trigger
    language plpgsql security definer
    set search_path to ''
    as $$
declare
    v_project public.projects;
    v_pp public.project_people;
    v_stage text;
    v_was_waiting boolean;
    v_days integer;
    v_max integer;
    v_nudges integer;
begin
    if new.project_id is null then
        return null;
    end if;
    select p.* into v_project from public.projects p where p.id = new.project_id;
    select pp.* into v_pp from public.project_people pp
     where pp.project_id = new.project_id and pp.contact_id = new.contact_id
     for update;
    if not found then
        return null;
    end if;

    v_was_waiting := public.hub_stage_waiting(v_project.stages, v_pp.stage);
    v_stage := case
        when v_pp.stage = v_project.stages -> 0 ->> 'value' and jsonb_array_length(v_project.stages) > 1
        then v_project.stages -> 1 ->> 'value'
        else v_pp.stage end;
    v_days := coalesce((v_project.cadence ->> 'nudge_after_days')::integer, 0);
    v_max := coalesce((v_project.cadence ->> 'max_nudges')::integer, 0);
    -- a touch while already waiting is a nudge
    v_nudges := v_pp.nudge_count + case when v_was_waiting then 1 else 0 end;

    if new.next_step is not null then
        update public.project_people pp
           set last_touch_at = greatest(coalesce(pp.last_touch_at, new.date), new.date),
               stage = v_stage, nudge_count = v_nudges,
               next_step = new.next_step, next_due = new.next_due
         where pp.id = v_pp.id;
    elsif public.hub_stage_waiting(v_project.stages, v_stage) and v_days > 0 and v_nudges < v_max then
        update public.project_people pp
           set last_touch_at = greatest(coalesce(pp.last_touch_at, new.date), new.date),
               stage = v_stage, nudge_count = v_nudges,
               next_step = case when v_nudges = 0 then 'Nudge if no reply'
                                else 'Nudge ' || (v_nudges + 1) || ' if no reply' end,
               next_due = (new.date at time zone 'UTC')::date + v_days
         where pp.id = v_pp.id;
    else
        update public.project_people pp
           set last_touch_at = greatest(coalesce(pp.last_touch_at, new.date), new.date),
               stage = v_stage, nudge_count = v_nudges,
               -- the last nudge is done: clear an automatic nudge step
               next_step = case when pp.next_step like 'Nudge%if no reply' then null else pp.next_step end,
               next_due = case when pp.next_step like 'Nudge%if no reply' then null else pp.next_due end
         where pp.id = v_pp.id;
    end if;
    return null;
end;
$$;

-- Leaving a waiting stage (for example the person replied) clears the
-- automatic nudge and resets the count.
create or replace function public.hub_project_people_stage() returns trigger
    language plpgsql
    set search_path to ''
    as $$
declare
    v_stages jsonb;
begin
    select p.stages into v_stages from public.projects p where p.id = new.project_id;
    if v_stages is null then
        raise exception 'no project has the id %', new.project_id;
    end if;
    if new.stage is null or btrim(new.stage) = '' then
        new.stage := v_stages -> 0 ->> 'value';
    end if;
    if not exists (select 1 from jsonb_array_elements(v_stages) s where s ->> 'value' = new.stage) then
        raise exception 'stage ''%'' is not a stage of this project: use %', left(new.stage, 40),
            (select string_agg(s ->> 'value', ', ') from jsonb_array_elements(v_stages) s);
    end if;
    if tg_op = 'UPDATE' then
        new.updated_at := now();
        if new.stage is distinct from old.stage
           and not public.hub_stage_waiting(v_stages, new.stage) then
            new.nudge_count := 0;
            if new.next_step like 'Nudge%if no reply' and new.next_step is not distinct from old.next_step then
                new.next_step := null;
                new.next_due := null;
            end if;
        end if;
    end if;
    return new;
end;
$$;

-- ------------------------------------------------------------ 2. relationships
create table public.relationships (
    id bigint generated always as identity primary key,
    from_contact_id bigint not null references public.contacts (id),
    to_contact_id bigint not null references public.contacts (id),
    type text not null,
    note text,
    created_at timestamp with time zone not null default now(),
    constraint relationships_type_known check (type in ('introduced_by', 'knows')),
    constraint relationships_not_self check (from_contact_id <> to_contact_id),
    constraint relationships_once unique (from_contact_id, to_contact_id, type)
);

create index relationships_to_idx on public.relationships (to_contact_id);

alter table public.relationships enable row level security;
create policy relationships_all on public.relationships for all to authenticated using (true) with check (true);
revoke all on table public.relationships from public, anon;
grant select, insert, update, delete on table public.relationships to authenticated, service_role;

create trigger zzz_hub_audit after insert or update or delete on public.relationships
    for each row execute function public.hub_audit_row();

-- Both directions of every link, with the other person's name, for a
-- person's page: filter on contact_id.
create view public.person_links with (security_invoker = on) as
    select r.id, r.from_contact_id as contact_id, r.to_contact_id as other_id,
           r.type, 'out'::text as direction, r.note,
           c.first_name, c.last_name, c.title, co.name as company_name
    from public.relationships r
        join public.contacts c on c.id = r.to_contact_id
        left join public.companies co on co.id = c.company_id
    union all
    select r.id, r.to_contact_id as contact_id, r.from_contact_id as other_id,
           r.type, 'in'::text as direction, r.note,
           c.first_name, c.last_name, c.title, co.name as company_name
    from public.relationships r
        join public.contacts c on c.id = r.from_contact_id
        left join public.companies co on co.id = c.company_id;

revoke all on table public.person_links from public, anon;
grant select on table public.person_links to authenticated, service_role;

-- ------------------------------------------------------------ 3. external_ref
alter table public.contact_notes add column external_ref text;
create unique index contact_notes_external_ref_key on public.contact_notes (external_ref)
    where external_ref is not null;
