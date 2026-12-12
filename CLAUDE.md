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
- `audit_log`: every insert, update and delete on these tables, with old and new rows; `via = 'bot'` and `actor_handle` = the key's name for API calls. `undo_change(audit_id)` reverses one change; `undone_changes` records it.
- Bot keys: `hub_private.api_keys` (hash only). Made, listed and revoked on the app's Bots page (`create_api_key`, `list_api_keys`, `revoke_api_key`).

## The CRM API (crm-api): how Claude and the bots read and write

All agent reads and writes go through the Edge Function `crm-api`, never straight to the tables. It checks the key, applies the rules (dedupe, stages, cadence) and logs every change under the key's name, so the owner can undo it on the Activity page.

- REST: `POST https://<project>.supabase.co/functions/v1/crm-api/v1/<action>` with a JSON body. `GET .../crm-api/v1` lists the actions and their arguments.
- MCP: `https://<project>.supabase.co/functions/v1/crm-api/mcp` (streamable HTTP, JSON responses).
- Header: `Authorization: Bearer <key>`. Claude's key is in `~/.supabase/crm-claude-key` (scopes read, write, admin). Read it into a variable; never print it, never commit it. The project address is the `SUPABASE_URL` GitHub Secret; ask the owner if you do not have it, and never write it into a file in this repo.
- Actions: `get_projects`, `search_people`, `get_person`, `list_due` (read); `list_changes` (read); `upsert_person`, `add_to_project`, `move_stage`, `set_next_step`, `log_touch`, `add_meeting`, `link_granola`, `add_relationship` (write); `create_project`, `update_project` (admin). The descriptions are in `app/supabase/functions/crm-api/tools.ts`; the rules are in `public.crm_api()` (`app/supabase/migrations/*_crm_api.sql`).
- Always call `get_projects` first and follow the project's `strategy`. Search before you add. `upsert_person` matches by LinkedIn URL, then email, and only fills empty fields. Give `external_ref` on `log_touch` so a message is never logged twice. Never invent contact details.

## Add a new project tab (agent task)

When the user asks for a new tab, call `create_project` with `name`, a short `description` and a `strategy` (ask the user for them if they were not given). Use the default stages unless the user names others. No code change and no deploy are needed: the tab appears at once.

## Deploying database and function changes

Migrations in `app/supabase/migrations/` are applied to the live project through the Supabase Management API with the token in `~/.supabase/access-token` (never print it). The Edge Function is deployed with `npx supabase functions deploy crm-api --project-ref <ref> --no-verify-jwt --use-api --yes` and `SUPABASE_ACCESS_TOKEN` set from that file, after the owner approves the change.

## Git

1. Work in a clone of `github.com/juanjo-muela-cascallana/personal-crm` and push to `main`.
2. Stage only the files you wrote, by path. Never `git add -A`.
3. Run `sh scripts/test.sh` and `python3 scripts/scrub_check.py` before each commit.
4. Add one line to `docs/DEVLOG.md` for each change to the app, scripts, workflows or migrations.
5. Push. The deploy workflow runs the scrub check, builds, and publishes to GitHub Pages.

## Skills

- `/crm-new-project`: add a new project tab (name, description, strategy, stages).
- `/crm-load-people`: load people into a project from a list, a sheet or a page, with dedupe.
- `/crm-status`: what is due, overdue or waiting for a nudge; log what the user did.
- `/crm-meetings`: match Granola meetings to CRM people and attach the links.
- `/crm-templates`: write a project's outreach templates in the user's writing style and save them into the CRM.
- `/crm-ticket`: write a change to the system as issues.
- `/crm-router`: hand queued issues to workers and check their work.

`scripts/crm.py` is the command line for the CRM API that these skills use. `scripts/hub.py` is crm-kit's older client and is not used.
