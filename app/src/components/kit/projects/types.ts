// Projects (one tab each) and a person's place in a project's pipeline.
// The database holds the rules (supabase/migrations/*_personal_projects.sql).
import type { Identifier } from "ra-core";

export type Stage = {
  value: string;
  label: string;
  color?: string;
  // waiting for a reply: a touch here sets an automatic nudge
  waiting?: boolean;
};

export type Template = { name: string; channel?: string; body: string };

export type Cadence = { nudge_after_days?: number; max_nudges?: number };

export type Project = {
  id: Identifier;
  slug: string;
  name: string;
  description?: string | null;
  color: string;
  position: number;
  stages: Stage[];
  templates: Template[];
  cadence: Cadence;
  strategy?: string | null;
  archived: boolean;
};

// One row of the view project_board: a membership with the person's fields.
export type BoardRow = {
  id: Identifier;
  project_id: Identifier;
  project_slug: string;
  project_name: string;
  contact_id: Identifier;
  stage: string;
  priority?: number | null;
  source?: string | null;
  next_step?: string | null;
  next_due?: string | null;
  nudge_count?: number;
  last_touch_at?: string | null;
  created_at?: string;
  updated_at?: string;
  first_name?: string | null;
  last_name?: string | null;
  title?: string | null;
  person_code?: string | null;
  category?: string | null;
  linkedin_url?: string | null;
  sales_id?: Identifier | null;
  company_id?: Identifier | null;
  company_name?: string | null;
  project_count?: number;
};

export const personName = (row?: {
  first_name?: string | null;
  last_name?: string | null;
}) => (row ? [row.first_name, row.last_name].filter(Boolean).join(" ") : "");

export const stageLabel = (project: Project | undefined, value: string) =>
  project?.stages.find((stage) => stage.value === value)?.label ?? value;

// A template with {first_name}, {last_name}, {name}, {title}, {company}
// filled in from the person.
export const fillTemplate = (
  body: string,
  person: {
    first_name?: string | null;
    last_name?: string | null;
    title?: string | null;
    company_name?: string | null;
  },
) =>
  body
    .replaceAll("{first_name}", person.first_name ?? "")
    .replaceAll("{last_name}", person.last_name ?? "")
    .replaceAll("{name}", personName(person))
    .replaceAll("{title}", person.title ?? "")
    .replaceAll("{company}", person.company_name ?? "");
