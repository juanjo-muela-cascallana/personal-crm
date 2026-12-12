# Grok Bot squad for the CRM

A squad of seven bots in xAI's **Grok Bot** keeps the CRM current. You talk only to the **CRM Manager**. Only two bots write to the CRM: the **CRM Action bot** changes people who are already on file, and the **Contact bot** adds new people. The other bots only read their sources and send messages.

To build the squad, paste [GROK_SQUAD_PROMPT.md](GROK_SQUAD_PROMPT.md) into Grok Bot. This page explains the design.

## The squad

| Bot | Job | Runs | Reads | Writes to the CRM |
|---|---|---|---|---|
| **CRM Manager** | Your contact point. Takes your "I had this conversation" notes, answers questions about the CRM, coordinates the squad, asks you about unclear matches, runs the health check, and answers the Log bot | when you write to it; 22:00 health check | CRM (read) | no: it sends requests to Action or Contact |
| **Email bot** | Asks your two email reviewers for the day's emails, picks the ones about CRM people or projects, and sends requests | 8:00 | the two reviewers' replies; CRM (read) | no |
| **LinkedIn bot** | Signs in to LinkedIn in the bots' browser, reads new messages and accepted invitations, and sends requests | 8:15, once a day | LinkedIn (read only); CRM (read) | no |
| **Meetings bot** | Finds the day's meetings with CRM people in Google Calendar and Granola, and sends requests with the Granola link | 21:00 | Google Calendar, Granola; CRM (read) | no |
| **CRM Action bot** | The only bot that changes existing records: stages, touches, next steps, meetings, Granola links, connections | when it gets a request | CRM | yes |
| **Contact bot** | The only bot that adds new people. It checks for duplicates and fit with the project strategy, adds the person, then passes the event on to the Action bot | when it gets a request | CRM | yes (new people only) |
| **Log bot** | Agentic Commerce only: asks the Manager for the day's changes and records them in the shared Google Drive tracker and in Linear | 21:30 | the Manager's reply; Drive; Linear | no |

Your two existing email reviewers (personal and school) stay as they are. They get one short add-on: answer the Email bot's 8:00 request.

## How a change flows

```
 You ──"I met Ana today"──▶ CRM Manager ─┐
 Email reviewers ──▶ Email bot ──────────┤   CRM-REQUEST (known person)    ┌──────────────┐
 LinkedIn ─────────▶ LinkedIn bot ───────┼──────────────────────────────▶ │ CRM Action   │──▶ CRM
 Calendar+Granola ─▶ Meetings bot ───────┤                                 └──────┬───────┘
                                         │   CRM-NEW-PERSON (not on file)  ┌──────▼───────┐
                                         └──────────────────────────────▶ │ Contact bot  │──▶ CRM
                                                                           └──────────────┘
 Unclear match or project ──▶ CRM Manager ──▶ asks you (one list)
 21:30 Log bot ──"what changed in agentic-commerce?"──▶ Manager ──list_changes──▶ Drive tracker + Linear
 22:00 Manager health check: every request sent today has a DONE, ADDED or UNCLEAR reply
```

## The message protocol

The bots send each other direct messages in a fixed format, so every request can be traced. Each sender also appends its message to a shared ledger file on the bots' computer: `/workspace/crm-squad/ledger.md`. This is a safety net, because the Grok Bot docs do not say how reliably bots message each other during an unattended routine.

**To the Action bot (a person already in the CRM):**
```
CRM-REQUEST <id>
from: <bot name>
project: <project slug, or "unsure">
person: <email | LinkedIn URL | person code | full name + company>
event: <what happened, 1-2 lines, own words>
source: email | linkedin | meeting | conversation
ref: <Gmail message id | LinkedIn thread link | Granola URL | none>
suggested: <stage move, next step with date, meeting time | none>
```

**To the Contact bot (a person not yet in the CRM):**
```
CRM-NEW-PERSON <id>
from: <bot name>
project: <project slug, or "unsure">
first_name / last_name / email / linkedin_url / title / company: <what is known; never invented>
why: <why they fit the project's strategy>
then: <the CRM-REQUEST to send to the Action bot once the person is added | none>
```

**Replies** (to the sender and to the CRM Manager):
- `CRM-DONE <id>: <what changed>`
- `CRM-ADDED <id>: <person code>`
- `CRM-UNCLEAR <id>: <the question>` (to the Manager only, who asks you)

Ids are `<bot>-<YYYYMMDD>-<n>`, for example `email-20261212-3`. The `ref` lets the CRM refuse the same email or Granola note twice, so a resend is safe.

## Why it is built this way

- **Two writers only.** Grok Bot connectors are shared by all bots on the account, so every bot could technically write to the CRM. The prompts limit writing to the Action and Contact bots. Every write shows on the CRM's **Activity** page, where you can **Undo** it.
- **Writes go through the CRM connector (MCP),** not the Claude CLI. The connector already enforces the CRM's rules (dedupe, stages, nudges, activity log), needs no install, and costs nothing extra. Claude stays available in Claude Code for bigger jobs (`/crm-load-people`, `/crm-meetings`).
- **Read-only bots.** The Email, LinkedIn and Meetings bots never change their sources. They never send, reply, connect or like.

## One-time setup

1. **CRM key:** in the CRM app, open **Activity > Bot keys** and make a key named `grok`. Copy it.
2. **CRM connector:** in Grok Bot, open **Connect apps > Add a custom connector**:
   - Name: `Personal CRM`
   - Type: **Remote HTTPS**
   - Server URL: the MCP URL shown on the Bot keys page (it ends in `/functions/v1/crm-api/mcp`)
   - HTTP header: `Authorization` = `Bearer <key>`
   - Click **Add plugin**.
3. **Other connectors:**
   - Google Calendar.
   - Google Drive, with write access.
   - Linear.
   - Granola: a custom connector, **Remote HTTPS**, URL `https://mcp.granola.ai/mcp`. Then click **Authenticate**.
4. **Time zone:** in **Settings > Bot**, set **Timezone** to `America/Los_Angeles`.
5. **Build the squad:** paste [GROK_SQUAD_PROMPT.md](GROK_SQUAD_PROMPT.md) into your primary Grok Bot. It creates the bots, routines and ledger, and asks you for the rest:
   - the names of your two email reviewers;
   - the Drive tracker folder;
   - the Linear team;
   - the LinkedIn sign-in, through **Open computer > Take control**.
6. **Test:** run **Test** on each routine once, then check the CRM's **Activity** page.

## LinkedIn

You chose to let the LinkedIn bot sign in to LinkedIn on the bots' cloud computer.

**Caution:** LinkedIn can restrict accounts that it thinks are automated.

The prompt keeps the risk low:
- one run a day;
- read only;
- slow scrolling;
- at most 30 conversations a run.

If LinkedIn shows a security check, the bot stops and asks you to take control. It never tries to work around the check.

## Daily schedule (America/Los_Angeles)

| Time | What runs |
|---|---|
| 8:00 | Email bot asks both reviewers, then sends requests |
| 8:15 | LinkedIn bot reads messages and accepted invitations |
| when a request comes | Action bot and Contact bot |
| 21:00 | Meetings bot (Google Calendar and Granola of the day) |
| 21:30 | Log bot (Agentic Commerce: Drive tracker and Linear) |
| 22:00 | CRM Manager health check, and your list of unclear items |

## When something goes wrong

- **A wrong change:** in the CRM, open **Activity**, filter **Bots and agents**, and click **Undo**.
- **A bot misbehaves:** in **Activity > Bot keys**, revoke `grok`. All writes stop at once. Make a new key and update the connector header.
- **A request without a reply:** the 22:00 health check lists it. Ask the Manager to resend it. The `ref` makes a resend safe.
- **The CRM refuses a request:** the Action or Contact bot passes the CRM's one-sentence reason to the Manager as `CRM-UNCLEAR`.

These labels come from xAI's Grok Bot docs (docs.grok.com/grok-bot) as of December 2026. If a label in the app is different, use the closest one.
