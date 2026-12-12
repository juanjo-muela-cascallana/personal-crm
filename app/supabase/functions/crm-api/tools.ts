// The actions of the CRM API, described once for the REST index and for the
// MCP tool list. The rules themselves are in the database: public.crm_api()
// (supabase/migrations/*_crm_api.sql).

const person = {
  type: "string",
  description:
    "The person: a person code (for example JM-12), an email address or a LinkedIn URL.",
};
const project = {
  type: "string",
  description:
    "The project slug, for example agentic-commerce. get_projects lists them.",
};

export type Tool = {
  name: string;
  description: string;
  scope: "read" | "write" | "admin";
  inputSchema: Record<string, unknown>;
};

const schema = (
  properties: Record<string, unknown>,
  required: string[] = [],
) => ({ type: "object", properties, required, additionalProperties: false });

export const tools: Tool[] = [
  {
    name: "get_projects",
    scope: "read",
    description:
      "List the CRM's projects (tabs): slug, name, description, stages, message templates, follow-up cadence, the strategy to follow, and how many people each has. Call this first.",
    inputSchema: schema({}),
  },
  {
    name: "search_people",
    scope: "read",
    description:
      "Find people by name, email, LinkedIn URL or company. Returns each person with their projects and stages.",
    inputSchema: schema(
      {
        query: { type: "string", description: "Words to search for." },
        project: { ...project, description: "Only people in this project." },
      },
      ["query"],
    ),
  },
  {
    name: "get_person",
    scope: "read",
    description:
      "One person in full: contact details, projects with stage and next step, the 20 latest touches, meetings and connections.",
    inputSchema: schema({ person }, ["person"]),
  },
  {
    name: "list_due",
    scope: "read",
    description:
      "Next steps due within N days (default 7), overdue ones included, for all projects or one.",
    inputSchema: schema({
      project,
      days: { type: "integer", description: "How many days ahead." },
    }),
  },
  {
    name: "list_changes",
    scope: "read",
    description:
      "What changed in the CRM since a time (default: the last 24 hours), for all projects or one: who made each change (you, claude, or bot:<name>), the person, stage moves, next steps, touches and meetings. Use it for logs and to check that requested changes were made.",
    inputSchema: schema({
      since: { type: "string", description: "ISO date-time" },
      project,
    }),
  },
  {
    name: "upsert_person",
    scope: "write",
    description:
      "Add a person, or update the person already on file. A person is matched by LinkedIn URL first, then by email. On a match, only empty fields are filled in: nothing on file is overwritten. With project, the person is also added to that project (at its first stage unless stage is given). Returns created: true or false.",
    inputSchema: schema(
      {
        first_name: { type: "string" },
        last_name: { type: "string" },
        email: { type: "string" },
        linkedin_url: { type: "string" },
        title: { type: "string", description: "Role or job title." },
        company: { type: "string", description: "Organization name." },
        background: {
          type: "string",
          description: "Short notes on who they are.",
        },
        project,
        stage: { type: "string", description: "A stage value of the project." },
        priority: { type: "integer", enum: [1, 2, 3] },
        source: {
          type: "string",
          description:
            "Where this lead came from, for example 'Haas alumni list'.",
        },
        notes: { type: "string", description: "Notes for this project." },
      },
      ["first_name", "last_name"],
    ),
  },
  {
    name: "add_to_project",
    scope: "write",
    description:
      "Put a person already on file into a project (no change if they are already in it).",
    inputSchema: schema(
      {
        person,
        project,
        stage: { type: "string" },
        priority: { type: "integer", enum: [1, 2, 3] },
        source: { type: "string" },
        notes: { type: "string" },
      },
      ["person", "project"],
    ),
  },
  {
    name: "move_stage",
    scope: "write",
    description:
      "Move a person to another stage in one project, for example to 'replied' when they answered. Other projects are not changed.",
    inputSchema: schema(
      {
        person,
        project,
        stage: { type: "string", description: "A stage value of the project." },
      },
      ["person", "project", "stage"],
    ),
  },
  {
    name: "set_next_step",
    scope: "write",
    description:
      "Set or clear a person's next step and its due date in one project.",
    inputSchema: schema(
      {
        person,
        project,
        next_step: { type: "string", description: "Empty to clear." },
        next_due: { type: "string", description: "YYYY-MM-DD" },
      },
      ["person", "project"],
    ),
  },
  {
    name: "log_touch",
    scope: "write",
    description:
      "Log a message or other contact with a person (the outreach log). With project, the first touch moves the person from the first stage to the second; in a 'waiting' stage it sets an automatic nudge. Give external_ref (for example the email message id) so the same message is never logged twice. Optional stage moves the person too.",
    inputSchema: schema(
      {
        person,
        project,
        channel: {
          type: "string",
          enum: [
            "email",
            "linkedin",
            "phone",
            "text",
            "intro",
            "in-person",
            "other",
          ],
        },
        summary: { type: "string", description: "What was said or sent." },
        date: { type: "string", description: "ISO date-time; default now." },
        next_step: { type: "string" },
        next_due: { type: "string", description: "YYYY-MM-DD" },
        stage: { type: "string" },
        external_ref: { type: "string" },
      },
      ["person", "channel", "summary"],
    ),
  },
  {
    name: "add_meeting",
    scope: "write",
    description:
      "Add a meeting with its people, or update it. A meeting with the same Granola URL is the same meeting (no duplicate).",
    inputSchema: schema(
      {
        title: { type: "string" },
        starts_at: { type: "string", description: "ISO date-time" },
        project,
        granola_url: { type: "string" },
        summary: { type: "string" },
        people: { type: "array", items: person },
      },
      ["title", "starts_at"],
    ),
  },
  {
    name: "link_granola",
    scope: "write",
    description:
      "Attach Granola notes (URL and optional summary) to a meeting: by meeting_id, or create the meeting when title and starts_at are given. Add people to link them.",
    inputSchema: schema(
      {
        granola_url: { type: "string" },
        meeting_id: { type: "integer" },
        title: { type: "string" },
        starts_at: { type: "string" },
        project,
        summary: { type: "string" },
        people: { type: "array", items: person },
      },
      ["granola_url"],
    ),
  },
  {
    name: "add_relationship",
    scope: "write",
    description:
      "Link two people: type 'introduced_by' (person was introduced by other) or 'knows'.",
    inputSchema: schema(
      {
        person,
        other: person,
        type: { type: "string", enum: ["introduced_by", "knows"] },
        note: { type: "string" },
      },
      ["person", "other"],
    ),
  },
  {
    name: "update_project",
    scope: "admin",
    description:
      "Change a project's message templates, strategy, description or follow-up cadence. Templates are merged by name (same name = replaced) unless mode is 'replace'. Template bodies may use {first_name}, {last_name}, {name}, {title} and {company}. Needs a key with the admin scope.",
    inputSchema: schema(
      {
        project,
        templates: {
          type: "array",
          items: {
            type: "object",
            properties: {
              name: { type: "string" },
              channel: { type: "string", enum: ["email", "linkedin", "text"] },
              body: { type: "string" },
            },
            required: ["name", "body"],
          },
        },
        mode: { type: "string", enum: ["merge", "replace"] },
        strategy: { type: "string" },
        description: { type: "string" },
        cadence: {
          type: "object",
          properties: {
            nudge_after_days: { type: "integer" },
            max_nudges: { type: "integer" },
          },
        },
      },
      ["project"],
    ),
  },
  {
    name: "create_project",
    scope: "admin",
    description: "Add a new project tab. Needs a key with the admin scope.",
    inputSchema: schema(
      {
        name: { type: "string" },
        slug: { type: "string" },
        description: { type: "string" },
        strategy: { type: "string" },
        color: { type: "string", description: "#rrggbb" },
      },
      ["name"],
    ),
  },
];
