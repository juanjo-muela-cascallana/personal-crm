---
name: crm-status
description: Brief the user on the personal CRM: what is due or overdue, who waits for a nudge, and the pipeline of each project. Use when the user asks what to do today in the CRM, for a CRM status, or about follow-ups.
---

# CRM status

1. `python3 scripts/crm.py get_projects` (projects and stages).
2. `python3 scripts/crm.py list_due '{"days": 7}'` (next steps due in 7 days, overdue first).
3. For a project the user names: `python3 scripts/crm.py search_people '{"query": "<words>", "project": "<slug>"}'` or `get_person` for one person.
4. Answer short:
   - **Overdue**: person, project, next step, due date.
   - **This week**: the same.
   - **Per project**: the number of people in each stage, from the `people` count and the search results.
   - One suggested action for each overdue item (for example "nudge with template X").
5. If the user says something was done (for example "I messaged Ana"), log it with `log_touch` (project, channel, a one-line summary) and confirm the new stage and next step that the CRM set.

The app has the same view on its **Today** page.
