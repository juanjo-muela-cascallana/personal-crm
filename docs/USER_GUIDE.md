# User guide

## Daily use

1. Open the app and look at **Today**: overdue and due next steps, meetings this week, and people to nudge.
2. Open a project from **Projects**. Drag a card when a person moves (for example to Replied).
3. Click a person to see all their projects, meetings, connections and touches.
4. When you send a message, log it on the person page (Notes, with the **Project** field set). In a "waiting" stage, the CRM then sets the next nudge for you.
5. To send a first message or a nudge, use **Copy a message…** on the person's project line. It fills in the tab's template.

## Ask Claude (in Claude Code, in this repo)

| Say | What happens |
|---|---|
| "Add a new CRM tab for X" | `/crm-new-project` creates the tab. It asks for the description and the strategy. |
| "Load these people into MBA Recruiting: …" | `/crm-load-people` shows a preview, then adds the people with dedupe. |
| "What is due in the CRM?" | `/crm-status` lists overdue and due items and logs what you did. |
| "Link my Granola meetings from this week" | `/crm-meetings` matches the meetings to people and attaches the links. |
| "Write the outreach templates for Nova Robotics" | `/crm-templates` drafts them in your writing style, shows them to you, and saves the approved ones into the tab. |

Claude uses its own key (`claude`, in `~/.supabase/crm-claude-key` on your Mac). Its changes show on **Activity** as `🤖 claude`.

## Grok bots

See [GROK_BOTS.md](GROK_BOTS.md) for the squad design and setup, and [GROK_SQUAD_PROMPT.md](GROK_SQUAD_PROMPT.md) for the prompt that builds it.

## Undo

**Activity** lists every change, newest first, with who made it. **Undo** reverses one change. Some changes cannot be undone: undo does not delete a new person or a new project. Remove the person from the project instead, or archive the project.

## Keys and secrets: where they are, how to rotate them

| Secret | Where it lives | Rotate it when | How |
|---|---|---|---|
| Bot key `grok` | Grok Bot connector header | a bot misbehaves, or every 6 months | **Activity > Bot keys**: Revoke, Make a key with the same name, paste `Bearer <key>` into the connector's header |
| Bot key `claude` | `~/.supabase/crm-claude-key` on your Mac | you change computers, or every 6 months | Revoke it on the Bot keys page, make a new `claude` key, and save it with: `read -s K && printf %s "$K" > ~/.supabase/crm-claude-key && chmod 600 ~/.supabase/crm-claude-key` |
| Supabase access token | `~/.supabase/access-token` on your Mac | after the build is done, or if it leaks | supabase.com > Account > Access tokens: delete it. Make a new one only when Claude must change the database |
| Supabase database password | your password manager | if it leaks | Supabase > Project Settings > Database > Reset password |
| Google OAuth client secret | Supabase > Authentication > Google | if it leaks | Google Cloud > Credentials: reset the secret, paste it into Supabase |
| Supabase publishable key, project URL | GitHub Secrets | not secret (the app needs them in the browser) | none needed |

**Warning:** never paste a key into a repo file, an issue or a chat. This repo is public.

## Who can sign in

Only the two allow-listed Google accounts can sign in. To add one, run this in the Supabase SQL editor:

```sql
select public.allow_signup_email('new.address@example.org');
select public.invite_teammate_email('new.address@example.org');
```

## Costs

- GitHub Pages and Supabase use their free tiers. A free Supabase project pauses after 7 days with no activity; the bots' daily calls keep it active.
- The Grok bots use your Grok Bot plan.
