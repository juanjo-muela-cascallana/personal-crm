-- Personal CRM, stages 1 and 2. Ours, not upstream's or crm-kit's.
--
-- 1. Removes crm-kit's customer discovery parts: interviews, transcripts,
--    hypotheses, the recording inbox and the library, with their actions.
-- 2. Adds projects (one tab each), project_people (one person in one
--    project's pipeline, with its own stage and next step), meetings (with
--    a Granola link) and meeting_people. A person stays one global row in
--    contacts and can be in many projects.
-- 3. Seeds the five starting projects. Names only: no person is ever seeded.
--
-- Every new table has the audit trigger, so each change (by you, Claude or
-- a bot) is in audit_log with its old and new row.

-- ------------------------------------------------------------ 1. remove
do $$
declare
    f record;
begin
    for f in
        select p.oid::regprocedure as sig
        from pg_catalog.pg_proc p
        where p.pronamespace = 'public'::regnamespace
          and p.proname in (
            'save_interview', 'update_overview', 'submit_recording',
            'inbox_suggestions', 'confirm_recording', 'dismiss_recording',
            'link_interviews', 'library_sync', 'hub_check_quotes',
            'hub_missing_quote', 'hub_check_transcript', 'hub_check_hypotheses',
            'hub_recording_on_file', 'hub_write_interview', 'hub_suggestions',
            'hub_interview_needs_transcript', 'hub_kind', 'hub_consent_refusal',
            'hub_check_text', 'hub_check_overview', 'hub_same_conversation',
            'hub_refuse_transcript_update')
    loop
        execute format('drop function %s cascade', f.sig);
    end loop;
end;
$$;

drop table if exists public.interview_hypotheses cascade;
drop table if exists public.interview_transcripts cascade;
drop table if exists public.interviews cascade;
drop table if exists public.call_inbox cascade;
drop table if exists public.library_pages cascade;

-- The global status no longer needs an interview on file. Stages live per
-- project now; contacts.status stays as a person-wide flag (for example
-- do-not-contact).
create or replace function public.hub_contact_status_rule() returns trigger
    language plpgsql security definer
    set search_path to ''
    as $$
begin
    return new;
end;
$$;

-- set_status asked for an interview before 'interviewed'.
create or replace function public.set_status(person_code text, status text, via text default 'ui')
    returns jsonb
    language plpgsql security definer
    set search_path to ''
    as $$
declare
    v_me public.sales := public.hub_begin('set_status', $3);
    v_p public.contacts := public.hub_person($1);
    v_status text := lower(btrim(coalesce($2, '')));
begin
    if v_status not in ('to-contact', 'contacted', 'replied', 'scheduled', 'interviewed', 'declined', 'do-not-contact') then
        raise exception 'status ''%'' is not allowed: use to-contact, contacted, replied, scheduled, interviewed, declined or do-not-contact',
            left(v_status, 40);
    end if;
    update public.contacts c set status = v_status where c.id = v_p.id;
    perform public.hub_end();
    return jsonb_build_object('person_code', v_p.person_code, 'status', v_status);
end;
$$;

-- ------------------------------------------------------------ 2. projects
create function public.default_project_stages() returns jsonb
    language sql immutable
    set search_path to ''
    as $$
        select '[
            {"value": "to-contact",  "label": "To contact",   "color": "#b6bcc6"},
            {"value": "reached-out", "label": "Reached out",  "color": "#7dbde8"},
            {"value": "replied",     "label": "Replied",      "color": "#e8cb7d"},
            {"value": "meeting-set", "label": "Meeting set",  "color": "#c79be8"},
            {"value": "met",         "label": "Met",          "color": "#a4e87d"},
            {"value": "follow-up",   "label": "Follow-up",    "color": "#7de8d4"},
            {"value": "closed",      "label": "Closed",       "color": "#5b6270"}
        ]'::jsonb
    $$;

-- true when stages is a non-empty array of {value, label} with unique
-- lowercase slug values
create function public.hub_stages_ok(stages jsonb) returns boolean
    language sql immutable
    set search_path to ''
    as $$
        select jsonb_typeof($1) = 'array'
           and jsonb_array_length($1) > 0
           and not exists (
                select 1 from jsonb_array_elements($1) s
                where jsonb_typeof(s) <> 'object'
                   or coalesce(s ->> 'value', '') !~ '^[a-z][a-z0-9-]{0,40}$'
                   or btrim(coalesce(s ->> 'label', '')) = '')
           and (select count(distinct s ->> 'value') from jsonb_array_elements($1) s)
               = jsonb_array_length($1)
    $$;

create table public.projects (
    id bigint generated always as identity primary key,
    slug text not null unique,
    name text not null,
    description text,
    color text not null default '#7dbde8',
    position integer not null default 0,
    stages jsonb not null default public.default_project_stages(),
    -- [{ "name": "First message", "channel": "linkedin", "body": "Hi {first_name}, ..." }]
    templates jsonb not null default '[]'::jsonb,
    -- follow-up rule: nudge after N days without reply, at most M nudges
    cadence jsonb not null default '{"nudge_after_days": 5, "max_nudges": 2}'::jsonb,
    -- free text the agents read before they load or message people
    strategy text,
    archived boolean not null default false,
    created_at timestamp with time zone not null default now(),
    updated_at timestamp with time zone not null default now(),
    constraint projects_slug_shape check (slug ~ '^[a-z][a-z0-9-]{1,40}$'),
    constraint projects_name_shape check (btrim(name) <> '' and char_length(name) <= 80),
    constraint projects_stages_shape check (public.hub_stages_ok(stages)),
    constraint projects_templates_shape check (jsonb_typeof(templates) = 'array'),
    constraint projects_cadence_shape check (jsonb_typeof(cadence) = 'object')
);

create function public.hub_touch_updated_at() returns trigger
    language plpgsql
    set search_path to ''
    as $$
begin
    new.updated_at := now();
    return new;
end;
$$;

create trigger hub_updated_at before update on public.projects
    for each row execute function public.hub_touch_updated_at();

-- ------------------------------------------------------------ project_people
create table public.project_people (
    id bigint generated always as identity primary key,
    project_id bigint not null references public.projects (id),
    contact_id bigint not null references public.contacts (id),
    stage text not null,
    priority smallint,
    source text,
    notes text,
    next_step text,
    next_due date,
    nudge_count integer not null default 0,
    last_touch_at timestamp with time zone,
    created_at timestamp with time zone not null default now(),
    updated_at timestamp with time zone not null default now(),
    constraint project_people_one_per_project unique (project_id, contact_id),
    constraint project_people_priority_range check (priority is null or priority between 1 and 3),
    constraint project_people_due_needs_step check (
        next_due is null or (next_step is not null and btrim(next_step) <> ''))
);

create index project_people_contact_idx on public.project_people (contact_id);
create index project_people_due_idx on public.project_people (next_due) where next_due is not null;

-- The stage must be one of the project's stages. No stage given: the first.
create function public.hub_project_people_stage() returns trigger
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
    end if;
    return new;
end;
$$;

create trigger hub_stage before insert or update on public.project_people
    for each row execute function public.hub_project_people_stage();

-- A project's stage that people still sit in cannot be removed.
create function public.hub_project_stages_in_use() returns trigger
    language plpgsql
    set search_path to ''
    as $$
declare
    v_missing text;
begin
    if new.stages is not distinct from old.stages then
        return new;
    end if;
    select string_agg(distinct pp.stage, ', ') into v_missing
    from public.project_people pp
    where pp.project_id = new.id
      and not exists (select 1 from jsonb_array_elements(new.stages) s where s ->> 'value' = pp.stage);
    if v_missing is not null then
        raise exception 'people are still in the stage(s) %: move them first', v_missing;
    end if;
    return new;
end;
$$;

create trigger hub_stages_in_use before update on public.projects
    for each row execute function public.hub_project_stages_in_use();

-- ------------------------------------------------------------ touches per project
alter table public.contact_notes
    add column project_id bigint references public.projects (id);

create index contact_notes_project_idx on public.contact_notes (project_id);

-- A touch in a project: remember when, and a first touch moves the person
-- from the project's first stage to its second.
create function public.hub_touch_moves_project() returns trigger
    language plpgsql security definer
    set search_path to ''
    as $$
declare
    v_stages jsonb;
begin
    if new.project_id is null then
        return null;
    end if;
    select p.stages into v_stages from public.projects p where p.id = new.project_id;
    update public.project_people pp
       set last_touch_at = greatest(coalesce(pp.last_touch_at, new.date), new.date),
           stage = case
               when pp.stage = v_stages -> 0 ->> 'value' and jsonb_array_length(v_stages) > 1
               then v_stages -> 1 ->> 'value'
               else pp.stage end,
           next_step = coalesce(new.next_step, pp.next_step),
           next_due = case when new.next_step is not null then new.next_due else pp.next_due end
     where pp.project_id = new.project_id and pp.contact_id = new.contact_id;
    return null;
end;
$$;

revoke all on function public.hub_touch_moves_project() from public, anon, authenticated, service_role;

create trigger hub_touch_project after insert on public.contact_notes
    for each row execute function public.hub_touch_moves_project();

-- ------------------------------------------------------------ meetings
create table public.meetings (
    id bigint generated always as identity primary key,
    project_id bigint references public.projects (id),
    title text not null,
    starts_at timestamp with time zone not null,
    granola_url text,
    summary text,
    sales_id bigint references public.sales (id),
    created_at timestamp with time zone not null default now(),
    updated_at timestamp with time zone not null default now(),
    constraint meetings_title_shape check (btrim(title) <> '' and char_length(title) <= 200),
    constraint meetings_granola_https check (granola_url is null or granola_url ~ '^https://')
);

create index meetings_starts_idx on public.meetings (starts_at);

create trigger hub_updated_at before update on public.meetings
    for each row execute function public.hub_touch_updated_at();

create table public.meeting_people (
    id bigint generated always as identity primary key,
    meeting_id bigint not null references public.meetings (id) on delete cascade,
    contact_id bigint not null references public.contacts (id),
    constraint meeting_people_once unique (meeting_id, contact_id)
);

create index meeting_people_contact_idx on public.meeting_people (contact_id);

-- ------------------------------------------------------------ views
create view public.project_board with (security_invoker = on) as
    select pp.id,
           pp.project_id,
           p.slug as project_slug,
           p.name as project_name,
           pp.contact_id,
           pp.stage,
           pp.priority,
           pp.source,
           pp.next_step,
           pp.next_due,
           pp.nudge_count,
           pp.last_touch_at,
           pp.created_at,
           pp.updated_at,
           c.first_name,
           c.last_name,
           c.title,
           c.person_code,
           c.category,
           c.linkedin_url,
           c.sales_id,
           c.company_id,
           co.name as company_name,
           (select count(*) from public.project_people o where o.contact_id = pp.contact_id) as project_count
    from public.project_people pp
        join public.projects p on p.id = pp.project_id
        join public.contacts c on c.id = pp.contact_id
        left join public.companies co on co.id = c.company_id;

create view public.meeting_list with (security_invoker = on) as
    select m.id,
           m.project_id,
           p.slug as project_slug,
           p.name as project_name,
           m.title,
           m.starts_at,
           m.granola_url,
           m.summary,
           m.created_at,
           coalesce((
               select jsonb_agg(jsonb_build_object(
                   'contact_id', c.id, 'first_name', c.first_name, 'last_name', c.last_name,
                   'person_code', c.person_code) order by c.last_name, c.first_name)
               from public.meeting_people mp join public.contacts c on c.id = mp.contact_id
               where mp.meeting_id = m.id), '[]'::jsonb) as people,
           (select array_agg(mp.contact_id) from public.meeting_people mp where mp.meeting_id = m.id)
               as contact_ids
    from public.meetings m
        left join public.projects p on p.id = m.project_id;

-- ------------------------------------------------------------ security
alter table public.projects enable row level security;
alter table public.project_people enable row level security;
alter table public.meetings enable row level security;
alter table public.meeting_people enable row level security;

-- Only signed-in accounts on the allow list exist, so every signed-in
-- account is the owner: full access for authenticated, none for anon.
create policy projects_all on public.projects for all to authenticated using (true) with check (true);
create policy project_people_all on public.project_people for all to authenticated using (true) with check (true);
create policy meetings_all on public.meetings for all to authenticated using (true) with check (true);
create policy meeting_people_all on public.meeting_people for all to authenticated using (true) with check (true);

revoke all on table public.projects, public.project_people, public.meetings, public.meeting_people,
    public.project_board, public.meeting_list from public, anon;
grant select, insert, update on table public.projects to authenticated, service_role;
grant select, insert, update, delete on table public.project_people to authenticated, service_role;
grant select, insert, update, delete on table public.meetings to authenticated, service_role;
grant select, insert, update, delete on table public.meeting_people to authenticated, service_role;
grant select on table public.project_board, public.meeting_list to authenticated, service_role;

-- a project is archived, never deleted
create trigger hub_no_delete before delete on public.projects
    for each row execute function public.hub_refuse_delete();

create trigger zzz_hub_audit after insert or update or delete on public.projects
    for each row execute function public.hub_audit_row();
create trigger zzz_hub_audit after insert or update or delete on public.project_people
    for each row execute function public.hub_audit_row();
create trigger zzz_hub_audit after insert or update or delete on public.meetings
    for each row execute function public.hub_audit_row();
create trigger zzz_hub_audit after insert or update or delete on public.meeting_people
    for each row execute function public.hub_audit_row();

-- ------------------------------------------------------------ 3. seed
insert into public.projects (slug, name, description, color, position) values
    ('agentic-commerce', 'Agentic Commerce',
     'AI Entrepreneurship class: customer discovery interviews.', '#7dbde8', 1),
    ('mba-recruiting', 'MBA Recruiting',
     'Reach-outs for an MBA job, mostly startups.', '#a4e87d', 2),
    ('nova-robotics', 'Nova Robotics Club',
     'Industry reach-out for the club.', '#e8cb7d', 3),
    ('concert-companion', 'Concert Companion',
     'Orchestra people, to check the program.', '#c79be8', 4),
    ('ja-board-fellows', 'JA NorCal Board Fellows',
     'Interviews for the Junior Achievement of Northern California project.', '#e88b7d', 5)
on conflict (slug) do nothing;
