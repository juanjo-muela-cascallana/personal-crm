-- Personal CRM. Ours.
--
-- Two people may share a name when both have a contact detail (email,
-- LinkedIn or phone) and the details differ, for example two different
-- "David Kim". A same-name person with no detail on either side is still
-- refused, and a same contact detail is always refused (one person).

alter table public.contacts drop constraint if exists contacts_name_key_key;
create index if not exists contacts_name_key_idx on public.contacts (name_key);

CREATE OR REPLACE FUNCTION public.hub_contact_before_insert()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
    v_prefix text;
    v_name text;
    v_fold text;
    v_key text;
    v_other text;
    v_detail text;
    v_n integer;
    v_code text;
    v_base text;
    v_slug text;
    v_i integer := 1;
begin
    select s.id_prefix into v_prefix from public.sales s where s.id = new.sales_id;
    if v_prefix is null then
        raise exception 'this teammate has no handle yet';
    end if;

    v_name := btrim(coalesce(new.first_name, '') || ' ' || coalesce(new.last_name, ''));
    v_fold := public.hub_name_fold(v_name);
    v_key := public.hub_name_key(v_name);
    if v_key = '' then
        raise exception 'a person needs a name';
    end if;

    if new.status is null then
        new.status := 'to-contact';
    end if;

    -- The first contact detail given. One passed as contact_key is also filed
    -- under its kind; without one, the first email, phone or LinkedIn address
    -- of the row is taken.
    v_detail := nullif(btrim(coalesce(new.contact_key, '')), '');
    if v_detail is not null then
        if position('@' in v_detail) > 0 then
            if new.email_jsonb is null or jsonb_typeof(new.email_jsonb) <> 'array'
                or jsonb_array_length(new.email_jsonb) = 0 then
                new.email_jsonb := jsonb_build_array(
                    jsonb_build_object('email', lower(v_detail), 'type', 'Work'));
            end if;
        elsif lower(v_detail) like '%linkedin.com%' then
            if coalesce(btrim(new.linkedin_url), '') = '' then
                new.linkedin_url := v_detail;
            end if;
        elsif v_detail ~ '^[0-9 +()-]+$' and v_detail ~ '[0-9]' then
            if new.phone_jsonb is null or jsonb_typeof(new.phone_jsonb) <> 'array'
                or jsonb_array_length(new.phone_jsonb) = 0 then
                new.phone_jsonb := jsonb_build_array(
                    jsonb_build_object('number', v_detail, 'type', 'Work'));
            end if;
        end if;
    else
        if jsonb_typeof(new.email_jsonb) = 'array' then
            v_detail := nullif(btrim(coalesce(new.email_jsonb -> 0 ->> 'email', '')), '');
        end if;
        if v_detail is null and jsonb_typeof(new.phone_jsonb) = 'array' then
            v_detail := nullif(btrim(coalesce(new.phone_jsonb -> 0 ->> 'number', '')), '');
        end if;
        if v_detail is null then
            v_detail := nullif(btrim(coalesce(new.linkedin_url, '')), '');
        end if;
    end if;
    new.contact_key := lower(v_detail);

    -- One insert of a person at a time, so two at once can neither share a
    -- number nor both pass the duplicate checks.
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('hub.contacts.identity', 0));

    -- Same name: a different person only when both have a contact detail
    -- (email, LinkedIn or phone) and the details differ. Otherwise refused.
    select c.person_code into v_other from public.contacts c
    where c.name_key = v_key
      and (new.contact_key is null or c.contact_key is null)
    limit 1;
    if v_other is not null then
        raise exception 'this person is already on file as % (same name; add an email or LinkedIn URL to both to tell them apart)', v_other;
    end if;
    if new.contact_key is not null then
        select c.person_code into v_other from public.contacts c
        where c.contact_key = new.contact_key limit 1;
        if v_other is not null then
            raise exception 'this contact detail is already on file for %', v_other;
        end if;
    end if;

    select coalesce(max(substring(c.person_code from '[0-9]+$')::integer), 0) + 1
    into v_n
    from public.contacts c
    where c.person_code like v_prefix || '-%';
    v_code := v_prefix || '-' || case when v_n < 10 then '0' || v_n::text else v_n::text end;

    v_base := rtrim(left(replace(v_fold, ' ', '-'), 80), '-');
    if v_base = '' then
        v_base := 'person-' || lower(v_code);
    end if;
    v_slug := v_base;
    while exists (select 1 from public.contacts c where c.slug = v_slug) loop
        v_i := v_i + 1;
        v_slug := v_base || '-' || v_i::text;
    end loop;

    new.person_code := v_code;
    new.slug := v_slug;
    new.name_key := v_key;
    return new;
end;
$function$;
