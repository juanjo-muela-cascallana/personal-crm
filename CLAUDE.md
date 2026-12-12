# Personal CRM: rules for Claude

A personal, multi-project CRM. Each project is a tab with its own pipeline; people are shared across projects. Read `README.md` for the product overview.

## Hard rule: no personal data in the repo

This repo is **public**. Never write a real person's name, email, phone, LinkedIn URL, organization, note or meeting into any file. Never write the Supabase project address or the owner's emails into a file. Those live only in the Supabase database and in GitHub Secrets. Test data uses invented names and `example.org` addresses. `python3 scripts/scrub_check.py` must pass before any commit.

## Data model (Supabase)

- `projects`: one row per tab. `slug`, `name`, `description`, `color`, `position`, `stages` (JSON array of `{value, label, color, waiting}`; `waiting: true` marks a stage that waits for a reply), `templates` (JSON array of `{name, channel, body}` with `{first_name}`, `{last_name}`, `{name}`, `{title}`, `{company}`), `cadence` (`{nudge_after_days, max_nudges}`), `strategy` (free text that agents read before they load or contact people), `archived`.
- `contacts`: one row per person, global. The database refuses a second person with the same first contact detail (email, LinkedIn or phone). Two people may share a name only when both have a contact detail and the details differ. Each refusal names the person already on file.
- `project_people`: a person's place in one project: `stage` (must be one of the project's stages), `priority` (1-3), `source`, `notes`, `next_step`, `next_due`, `nudge_count`, `last_touch_at`. Unique per (project, person).
- `contact_notes`: touches (the outreach log). `project_id` links a touch to a project; `external_ref` (unique) is a bot's id for the touch, such as an email message id. A touch in a project moves a person from the first stage to the second and copies its next step onto the membership. In a waiting stage with no next step given, it sets an automatic nudge ("Nudge if no reply") `nudge_after_days` later, up to `max_nudges`.
- `relationships`: `from_contact_id`, `to_contact_id`, `type` (`introduced_by`: from was introduced by to; `knows`). View `person_links` shows both directions per person.
- `meetings` and `meeting_people`: a meeting has a title, `starts_at`, an optional project, a `granola_url` and a `summary`.
- Views: `project_board` (memberships with person fields), `meeting_list` (meetings with their people).
- `audit_log`: every insert, update and delete on these tables, with old and new rows.

## Add a new project tab (agent task)

When the user asks for a new tab, insert one row into `projects`. Pick a lowercase slug (`^[a-z][a-z0-9-]{1,40}$`), the next `position`, and a color. Use the default stages unless the user names others. Ask for a short description and a strategy if the user did not give them. No code change and no deploy are needed: the tab appears at once.

```sql
insert into public.projects (slug, name, description, color, position)
values ('new-slug', 'New Project', 'One line on what it is for.', '#7dbde8',
        (select coalesce(max(position), 0) + 1 from public.projects));
```

Until the `crm-api` function exists (stage 4), run SQL through the Supabase Management API with the access token in `~/.supabase/access-token` (never print the token).

## Git

1. Work in a clone of `github.com/juanjo-muela-cascallana/personal-crm` and push to `main`.
2. Stage only the files you wrote, by path. Never `git add -A`.
3. Run `sh scripts/test.sh` and `python3 scripts/scrub_check.py` before each commit.
4. Add one line to `docs/DEVLOG.md` for each change to the app, scripts, workflows or migrations.
5. Push. The deploy workflow runs the scrub check, builds, and publishes to GitHub Pages.

## Skills

- `/crm-setup`: crm-kit's original setup walk-through (to be replaced by a personal setup in stage 5).
- `/crm-outreach`: crm-kit's outreach logging through `scripts/hub.py` (to be replaced in stage 5).
- `/crm-ticket`: write a change to the system as issues.
- `/crm-router`: hand queued issues to workers and check their work.
