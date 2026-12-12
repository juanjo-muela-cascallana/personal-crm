---
name: crm-meetings
description: Match recent Granola meetings to people in the personal CRM and attach the Granola links and short summaries as CRM meetings. Use when the user asks to sync, link or log Granola meetings in the CRM.
---

# Link Granola meetings to the CRM

Claude has the Granola connector. The Grok "Granola matcher" bot does the same job on a schedule (see `docs/GROK_BOTS.md`); this skill is the manual path.

1. Ask for the date range if the user did not give one (default: the last 7 days).
2. Find the meetings: Granola `search_meetings` with `from_date`/`to_date` and `attended_only: true`. Read each one with `get_meetings` for the attendees, the note URL and the summary.
3. For each meeting, match attendees to CRM people: `python3 scripts/crm.py search_people '{"query": "<email>"}'` for each attendee email (skip the user's own addresses). Skip a meeting with no CRM person in it, and list it at the end.
4. Pick the project: the one the matched person is in. If they are in several, ask in one AskUserQuestion survey for all such meetings together.
5. Write it (the same Granola URL never makes a second meeting):
   ```bash
   python3 scripts/crm.py link_granola '{"granola_url": "...", "title": "...", "starts_at": "<ISO>", "project": "<slug>", "summary": "<3 to 5 lines in your own words>", "people": ["<email>"]}'
   ```
6. If the person's stage in that project is before "met", move them: `move_stage` to `met` (or the project's equivalent stage), and set a next step if the meeting agreed one (`set_next_step`).
7. Report: meetings linked, people moved, meetings skipped.

Summaries are your own words, never quotes from the transcript.
