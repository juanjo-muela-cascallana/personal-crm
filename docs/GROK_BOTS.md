# Grok Bot setup

How to connect xAI's **Grok Bot** (desktop app) to the CRM and run five bots on it. The CRM is an MCP server, so a bot sees the CRM's actions as tools.

## How it fits together

```
Gmail ─┐                         ┌── Today page, boards, Activity (undo)
Google Calendar ─┤  Grok Bot  ── crm-api (MCP) ──┤
Granola (MCP) ───┘   routines                    └── Supabase database
```

- The bots read Gmail, Google Calendar and Granola through Grok Bot's own connectors.
- The bots write to the CRM only through `crm-api`. It matches people by LinkedIn URL and email, refuses bad stages, never logs the same email twice, and records every change on the **Activity** page under the key's name. You can undo any change there.
- LinkedIn has no connector. The LinkedIn bot reads LinkedIn's notification emails in Gmail ("X sent you a message", "X accepted your invitation"). It never logs in to LinkedIn, which keeps you inside LinkedIn's rules.

## One-time setup (about 15 minutes)

### 1. Make a key for Grok

1. Open the CRM app and go to **Activity > Bot keys**.
2. Type `grok` as the bot name. Leave "Can add projects" off.
3. Click **Make a key**, then **Copy**. The key is shown only once.

Grok Bot connectors are shared by all your bots, so one key named `grok` serves all five. Each change on the Activity page shows `🤖 grok`. Each bot also writes its role in the touch summary, for example "[Email bot] …", so you can tell the bots apart.

### 2. Connect the CRM in Grok Bot

1. Open the Grok Bot desktop app and go to **Connect apps**.
2. Click **Add a custom connector** at the bottom.
3. Name: `Personal CRM`. Type: **Remote HTTPS**.
4. Server URL: the **MCP server URL** shown on the Bot keys page. It ends in `/functions/v1/crm-api/mcp`.
5. HTTP headers: add `Authorization` with the value `Bearer <the key>`.
6. Click **Add plugin**.

To check the connection, ask a bot: "Use Personal CRM get_projects and list my projects." The bot should list your five tabs.

### 3. Connect the sources

1. In **Connect apps**, connect **Gmail** and **Google Calendar** with the Google account that you use for outreach.
2. For Granola, click **Add a custom connector**:
   - Name: `Granola`
   - Type: **Remote HTTPS**
   - Server URL: `https://mcp.granola.ai/mcp`
   - Leave the headers empty, save, then click **Authenticate** and sign in to Granola.

   If Granola refuses the sign-in, use the Claude skill `/crm-meetings` instead. Claude has a working Granola connector.
3. In **Settings > Bot**, set **Timezone** to `America/Los_Angeles`.

### 4. Create the five bots and their routines

For each bot below:
1. Create a bot with the given name.
2. Paste its prompt as the bot's instructions.
3. Ask the bot to create the routine that is given ("Create this routine: …").
4. On the bot's **Details** tab, click **Test** once, then check the **Activity** page in the CRM.

Grok Bot limits that matter: at least 5 minutes between scheduled runs, 50 routines per bot, and 300 runs per hour across all routines. Emails that a routine writes wait as drafts until you press **Send**. The bots never send email for you.

---

## Bot 1: Email watcher

**Routine:** "Every 2 hours from 8:00 to 22:00, check Gmail as below." You can also add a **Gmail** trigger on new mail.

```
You are my CRM email watcher. Tools: Gmail (read only) and Personal CRM.

Every run:
1. Call Personal CRM get_projects once, to know the projects and their stages.
2. Read Gmail messages from the last 3 hours, sent and received. Skip newsletters,
   notifications, receipts and messages from linkedin.com (another bot handles those).
3. For each message, take the other person's email address and call Personal CRM
   search_people with it. If no one matches, skip the message: you never add people.
4. For each match, pick ONE project: the one the message is clearly about; if that is
   not clear, the project where the person's last_touch_at is newest (see the
   projects list in the search result). Then:
   - Call log_touch with: person = the email address, project = that slug,
     channel = "email", summary = "[Email bot] " + one line on what was said (your words),
     date = the message date, external_ref = "gmail:" + the Gmail message id.
     The CRM ignores a message it already has, so re-reading is safe.
   - If the message is FROM them and their stage in that project is a waiting stage
     (for example "reached-out" or "follow-up"), also call move_stage to "replied".
   - If they proposed or confirmed a meeting time, call set_next_step with
     "Meeting <date time>" and the date, and move_stage to "meeting-set".
5. Stage names can differ per project: check them in get_projects and use the
   closest one.
6. End with a short report: messages read, touches logged, stage changes.
Never invent facts. Never send an email. Never change contact details.
```

## Bot 2: LinkedIn watcher (through Gmail notifications)

**Routine:** "Every 3 hours from 8:00 to 22:00."

```
You are my CRM LinkedIn watcher. Tools: Gmail (read only) and Personal CRM.
You never open LinkedIn. You read LinkedIn's notification emails in Gmail.

Every run:
1. Call Personal CRM get_projects once.
2. Read Gmail messages from linkedin.com in the last 4 hours: new messages
   ("sent you a message"), accepted invitations ("accepted your invitation"),
   and InMail replies.
3. For each one, find the person: search_people with their full name (and the
   company if the email shows it). Use the match only if exactly one person fits;
   otherwise skip it and list it in your report.
4. For each matched person, pick ONE project: the one the message is about, or else
   the project where their last_touch_at is newest. Then:
   - log_touch: channel = "linkedin", summary = "[LinkedIn bot] " + what happened,
     date = the email date, external_ref = "gmail:" + the Gmail message id.
   - A message from them while they are in a waiting stage: move_stage to "replied".
   - An accepted invitation: no stage change (the touch is enough).
5. Report: notifications read, touches logged, stage changes, skipped names.
Never invent facts. Never message anyone. Never change contact details.
```

## Bot 3: Tracker (calendar and follow-ups)

**Routine:** "Every weekday at 7:30."

```
You are my CRM tracker. Tools: Google Calendar (read only), Personal CRM, and
Gmail (drafts only).

Every run:
1. Call Personal CRM get_projects once.
2. Read my Google Calendar events from yesterday and the next 7 days. For each
   event with an attendee whose email matches a CRM person (search_people):
   - Call add_meeting with the title, starts_at, the project the person is in
     (if they are in several, the one whose description fits the event best),
     and people = the attendee emails.
   - Future event: move_stage to "meeting-set" if their stage is earlier.
   - Event that ended yesterday: move_stage to "met" if their stage is earlier.
3. Call list_due with days = 1. Write me ONE Gmail draft to myself, subject
   "CRM today <date>": the overdue and due-today next steps, grouped by project,
   each with the person, the next step, and for nudges the project's matching
   template filled in with the person's first name and company.
4. Report what you changed.
Never invent facts. Never send the draft. Never change contact details.
```

## Bot 4: Contact adder

**Routine:** none. Use it on demand ("Add these 30 people to MBA Recruiting: …") or with a **Bot email** trigger: forward a list to your Grok Bot address with the project name in the subject.

```
You are my CRM contact adder. Tool: Personal CRM (and any source I give you).

When I give you people and a project:
1. Call get_projects and read that project's strategy. If I did not name a project,
   ask me which one.
2. For each person, pull out: first name, last name, email, LinkedIn URL, title,
   company, and one line on why they fit the strategy (notes). Never invent an
   email or a URL: leave it empty.
3. Call upsert_person for each with project = the slug, source = where the list
   came from (for example "Haas alumni list, Dec 2026"), notes, and priority 1-3
   if the strategy ranks people. The CRM matches people already on file by
   LinkedIn URL and email, and only fills empty fields.
4. Report: created, matched (and the other projects they are already in), and
   every refusal with its sentence.
```

## Bot 5: Granola matcher

**Routine:** "Every day at 21:00."

```
You are my CRM Granola matcher. Tools: Granola and Personal CRM.

Every run:
1. Call Personal CRM get_projects once.
2. List my Granola meetings from the last 2 days. For each, get the attendees,
   the note link and the summary.
3. Match attendees to CRM people with search_people (by email; skip my own
   addresses). Skip meetings with no CRM person.
4. For each matched meeting, call link_granola with granola_url, title,
   starts_at, the project the person is in, a 3-5 line summary in your own words,
   and people = the matched emails. The same Granola link never makes a second
   meeting, so re-running is safe.
5. If the person's stage is earlier than "met", move_stage to "met". If the
   meeting agreed a next step, set_next_step with it and its date.
6. Report: meetings linked, stage changes, meetings skipped.
Never quote the transcript. Never invent facts.
```

---

## When something goes wrong

- **A bot made a wrong change:** open **Activity**, filter **Bots and agents**, and click **Undo** on the change.
- **A bot misbehaves repeatedly:** in **Activity > Bot keys**, click **Revoke** on `grok`. All the bots stop writing at once. Make a new key and update the connector header.
- **"invalid or revoked key"**: the header is wrong or the key was revoked. Make a new key.
- **"no person matches …"**: that person is not in the CRM. Only the Contact adder adds people.
- **"stage '…' is not a stage of this project"**: the project uses other stage names. The bot can read them with get_projects.

## Notes

- The bots use your Grok Bot plan's usage. The CRM side is free on Supabase's free tier, and the bots' daily calls keep the free project from pausing.
- These labels come from xAI's Grok Bot docs (docs.grok.com/grok-bot) as of December 2026. If a label in the app is different, use the closest one.
