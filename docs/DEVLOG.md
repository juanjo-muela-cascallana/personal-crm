# Dev log

Append only. Newest at the bottom. One line per normal or heavy change: date, what changed, the pull request.

- YYYY-MM-DD Started from the CRM Kit template.
- 2026-12-11 Stage 0: GitHub Pages deploy workflow behind the scrub check; Google sign-in returns to the Pages sub-path.
- 2026-12-11 Stages 1 and 2: removed interviews, inbox, library and hypotheses; added projects (tabs), project_people, meetings, Today view, per-project boards and calendar filter.
- 2026-12-11 Fix: signed-in users could not add a person (missing EXECUTE grants on newer Supabase); same name allowed when contact details differ.
- 2026-12-11 A database permission refusal shows an error instead of signing the user out.
- 2026-12-11 Stage 3: follow-up cadence (waiting stages, automatic nudges), message templates per tab, connections between people, external_ref on touches.
- 2026-12-11 Stage 4: crm-api Edge Function (REST + MCP) over public.crm_api with per-bot keys, bot actor in the audit log, undo_change, Activity and Bot keys pages.
- 2026-12-11 Stages 5 and 6: scripts/crm.py, skills crm-new-project, crm-load-people, crm-status, crm-meetings (crm-kit's crm-setup and crm-outreach removed), docs/GROK_BOTS.md, docs/USER_GUIDE.md.
- 2026-12-11 Removed the Dashboard tab and page (hub.shows.dashboard = false).
- 2026-12-11 Grok squad redesign (docs/GROK_BOTS.md, docs/GROK_SQUAD_PROMPT.md); crm-api list_changes and update_project; skill crm-templates.
