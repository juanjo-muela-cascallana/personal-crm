---
name: crm-load-people
description: Load people into a project tab of the personal CRM from a source (a list, a pasted table, a Google Sheet, a web page, a LinkedIn search export), following that project's strategy. Use when the user asks to add, load, import or pre-load people or contacts into the CRM.
---

# Load people into a project

All writes go through the CRM API with `python3 scripts/crm.py`. Never write people into a repo file, not even a temporary one inside the repo: use the scratchpad if you need a file.

1. Run `python3 scripts/crm.py get_projects`. Pick the project the user named; read its `strategy`, `stages` and `templates`.
2. Read the source the user gave (pasted text, a Google Sheet or Doc through its connector, a file, a web page). Pull out for each person: first name, last name, email, LinkedIn URL, title, company, and why they fit (`notes`). Never invent an email or a URL: leave it empty.
3. Show the user a short preview table (name, title, company, which details you have, fit) with the count, and ask in one AskUserQuestion survey:
   - load all, or only some;
   - the starting stage (default: the project's first stage);
   - the priority, if the strategy ranks people;
   - the `source` label (for example "Haas alumni list, Dec 2026").
4. For each person, one call:
   ```bash
   python3 scripts/crm.py upsert_person '{"first_name": "...", "last_name": "...", "email": "...", "linkedin_url": "...", "title": "...", "company": "...", "project": "<slug>", "source": "...", "notes": "...", "priority": 2}'
   ```
   The API matches an existing person by LinkedIn URL, then email, and only fills empty fields. A refusal (for example a same-name person with no details on either side) prints one sentence: collect these and go on.
5. Report: how many were created, how many matched people already on file (and in which other projects they already are: `projects` in the result), and every refusal with its sentence.
6. Offer the next step: copy the project's first-message template for the P1 people, or set next steps.
