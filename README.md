# Personal CRM

A personal, multi-project CRM for high-volume outreach. Each project is a tab with its own pipeline. People are shared: one person can be in several projects, at a different stage in each, and the person page shows all of them.

It started from [crm-kit](https://github.com/yitzybitzyspider/crm-kit), which is built on [Atomic CRM](https://github.com/marmelab/atomic-crm) (MIT).

## What it has

- **Today:** what to do now, across all projects: overdue next steps, meetings this week, and people who did not reply (time to nudge).
- **Project tabs:** one people board per project, with the project's own stages. Drag a card to move a person to a new stage.
- **Person page:** contact details, every project with its stage, priority and next step, meetings, and the log of touches.
- **Meetings:** date, people, project, a short summary and a link to the Granola notes.
- **Calendar:** next steps and meetings by day, for all projects or one.
- **Activity:** every change by you, Claude or a bot, with **Undo**.
- **Bot keys and API:** `crm-api` serves the CRM as REST and as an MCP server, so xAI Grok bots and Claude can read and update it. Each bot has its own key.
- **Outreach tools:** message templates and a follow-up cadence per tab, automatic nudges, and connections between people (introduced by, knows).

## Guides

- [User guide](docs/USER_GUIDE.md): daily use, Claude commands, undo, keys and rotation.
- [Grok Bot squad](docs/GROK_BOTS.md): the seven-bot squad (CRM Manager, Email, LinkedIn, Meetings, CRM Action, Contact, Log) and its setup; [the generator prompt](docs/GROK_SQUAD_PROMPT.md).

## Where things live

| What | Where |
|---|---|
| Code | this repo (public) |
| App | GitHub Pages, deployed by `.github/workflows/deploy.yml` on each push to `main` |
| Data | Supabase (Postgres, auth, row-level security). **Never in this repo.** |
| Config | GitHub Secrets: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` |

## Privacy guardrail

This repo is public. Real names, emails, organizations, notes and meetings must never be committed. `scripts/scrub_check.py` runs before every deploy and blocks real email addresses and Supabase project addresses. Test data uses `example.org` and invented names only.

## Add a project tab

A tab is a row in the `projects` table, so adding one needs no code change. Ask Claude: "add a new CRM tab called X" (`/crm-new-project`). See `CLAUDE.md`.

## Database changes

Migrations are in `app/supabase/migrations/`. The baseline is crm-kit's schema. `20261211100000_personal_projects.sql` removes the customer-discovery parts and adds projects, project_people, meetings and meeting_people.
