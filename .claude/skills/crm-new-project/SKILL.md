---
name: crm-new-project
description: Add a new project tab to the personal CRM (its own pipeline, stages, strategy). Use when the user asks for a new CRM tab, project, pipeline or sub-CRM.
---

# Add a new project tab

A tab is a row in the CRM's `projects` table. It needs no code change and no deploy.

1. Read `CLAUDE.md` (the privacy rule and the API).
2. Run `python3 scripts/crm.py get_projects` to see the tabs that exist. Do not make a duplicate.
3. Collect, in one AskUserQuestion survey if anything is missing:
   - the name of the tab;
   - one line on what it is for (`description`);
   - the strategy: who to reach, why, how many, which channel, the tone (`strategy`; the agents read it before they load or contact people);
   - whether the default stages fit (To contact, Reached out, Replied, Meeting set, Met, Follow-up, Closed), or which stages to use instead.
4. Create it:
   ```bash
   python3 scripts/crm.py create_project '{"name": "...", "description": "...", "strategy": "..."}'
   ```
   For custom stages, add `"stages": [{"value": "to-contact", "label": "To contact"}, {"value": "applied", "label": "Applied", "waiting": true}, ...]`. Values are lowercase slugs; `waiting: true` marks a stage that waits for a reply (automatic nudges).
5. Tell the user the tab is live at `/p/<slug>` in the app, and that message templates and the follow-up cadence are in the tab's **Tab settings**.

Never put the project's people or contact details in a repo file.
