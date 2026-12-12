-- Personal CRM. Ours.
--
-- crm-kit revoked EXECUTE from PUBLIC on several functions and relied on
-- Supabase granting them to the API roles explicitly. Newer Supabase projects
-- do not, so a signed-in user could not add a contact: the contacts.fts
-- generated column calls search_document(), and is_admin() is used by the
-- sales policies. Grant back exactly the functions crm-kit never meant to
-- lock from signed-in users. The hub_* helpers and the sign-up list stay
-- locked. merge_contacts stays off: a merge deletes a person.
grant execute on function
    public.is_admin(),
    public.search_document(text[]),
    public.search_query(text),
    public.search_unaccent(text),
    public.search_attachment_titles(jsonb[]),
    public.lowercase_email_jsonb(),
    public.set_sales_id_default(),
    public.handle_tag_deleted(),
    public.handle_contact_note_created_or_updated()
to authenticated, service_role;
