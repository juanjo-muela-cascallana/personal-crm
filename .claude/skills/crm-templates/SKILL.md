---
name: crm-templates
description: Write outreach message templates for a CRM project in Juanjo's own writing style (first message, nudges, meeting follow-up, thank-you) and save them into the CRM tab, where "Copy a message" and the bots use them. Use when the user asks to create, write, improve or update CRM templates or outreach messages for a project.
---

# Write a project's message templates in my style

The templates live in the CRM project (`projects.templates`), never in a repo file. They are saved through the CRM API with `python3 scripts/crm.py` (the `claude` key has the admin scope that `update_project` needs).

## 1. Read the project

1. `python3 scripts/crm.py get_projects`. Pick the project the user named, or ask for it.
2. Note its `description`, `strategy`, `stages`, `cadence` (nudge after N days, at most M nudges) and existing `templates`.
3. If the strategy is empty or thin, ask the user for the missing points in step 2's survey: who they reach out to, what they ask for, what they offer, the tone.

## 2. Ask what to write (one AskUserQuestion survey, at most 4 questions)

- **Which templates** (multi-select). Recommended set: "First message", one "Nudge" for each allowed nudge (`max_nudges`), "Meeting follow-up" (thank-you + next step). Optional: "Intro request", "Re-engage" (after a long silence).
- **Channel**: LinkedIn, email, or both. A LinkedIn connection note has a 300-character limit; a LinkedIn message and an email do not.
- **Language**: English, Spanish, or both.
- **Existing templates**: keep and add, or replace them (only ask if the project already has templates).

## 3. Draft in the user's voice

1. Load the user's writing-style skill: invoke the Skill tool with `my-writing-style:my-writing-style`, and follow its guidance for outreach and networking messages in the chosen language. If that skill is not available, ask the user for 2 or 3 messages they sent before, and match their voice.
2. Write each template:
   - Use only these placeholders, exactly as written: `{first_name}`, `{last_name}`, `{name}`, `{title}`, `{company}`. The CRM fills them in. Use `[brackets]` for anything the user must personalize by hand (for example `[shared connection]`), and keep these to a minimum.
   - Ground every template in the project's strategy: why this person, what the user asks for, how much time it takes.
   - A nudge is shorter than the message before it, adds one new reason, and never guilt-trips.
   - For email, put the subject on the first line as `Subject: ...`.
   - Keep LinkedIn connection notes under 300 characters, with the placeholders filled with a long name.
   - Name templates plainly: "First message (LinkedIn)", "Nudge 1 (email)", "Meeting follow-up (email)". For two languages, add "(ES)" to the Spanish ones.
3. Show the drafts to the user, each with its name, channel and character count, and ask in one AskUserQuestion survey: save all, edit some (the user says which and how), or redo with a different tone. Repeat until the user approves.

## 4. Save into the CRM

Write the approved templates to a JSON file in the scratchpad (never inside the repo), then:

```bash
python3 scripts/crm.py update_project @/path/in/scratchpad/templates.json
```

with a body like:

```json
{"project": "<slug>", "mode": "merge",
 "templates": [{"name": "First message (LinkedIn)", "channel": "linkedin", "body": "Hi {first_name}, ..."}]}
```

`merge` replaces a template with the same name and keeps the others; use `"mode": "replace"` only if the user chose to replace all.

## 5. Confirm

Tell the user:
- the templates saved (names) and the project;
- where to use them: on a person's page, the project line's **Copy a message…**; to edit them, **Tab settings**;
- that the Grok squad and `/crm-status` read the same templates.
