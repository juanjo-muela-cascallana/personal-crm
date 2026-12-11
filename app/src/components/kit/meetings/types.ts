import type { Identifier } from "ra-core";

export type MeetingPerson = {
  contact_id: Identifier;
  first_name?: string | null;
  last_name?: string | null;
  person_code?: string | null;
};

// One row of the view meeting_list.
export type Meeting = {
  id: Identifier;
  project_id?: Identifier | null;
  project_slug?: string | null;
  project_name?: string | null;
  title: string;
  starts_at: string;
  granola_url?: string | null;
  summary?: string | null;
  people: MeetingPerson[];
  contact_ids?: Identifier[] | null;
};

// "2026-12-11T17:30:00+00:00" -> "2026-12-11 09:30" in the viewer's zone
export const whenText = (iso: string) => {
  const date = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

// For <input type="datetime-local">, in the viewer's zone
export const localInputValue = (iso?: string | null) => {
  if (!iso) return "";
  return whenText(iso).replace(" ", "T");
};
