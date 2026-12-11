// What the calendar shows: next steps with a due date (one per person per
// project, from the view project_board) and meetings. Pure, so the rules
// read in one place.
import type { Identifier } from "ra-core";

import type { Meeting } from "../meetings/types";
import { personName, type BoardRow } from "../projects/types";

export type CalendarItem = {
  key: string;
  // where the entry links to
  to: string;
  projectId: Identifier | null;
  name: string;
  detail: string;
  // YYYY-MM-DD in the viewer's zone, or null for a next step with no date
  due: string | null;
  kind: "next-step" | "meeting";
};

export const dayKey = (date: Date) => {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

export const buildItems = (
  rows: BoardRow[],
  meetings: Meeting[],
): CalendarItem[] => {
  const items: CalendarItem[] = [];
  for (const row of rows) {
    if (!row.next_step) continue;
    items.push({
      key: `n-${row.id}`,
      to: `/contacts/${row.contact_id}/show`,
      projectId: row.project_id,
      name: personName(row),
      detail: row.next_step,
      due: row.next_due ? row.next_due.slice(0, 10) : null,
      kind: "next-step",
    });
  }
  for (const meeting of meetings) {
    items.push({
      key: `m-${meeting.id}`,
      to: `/meetings/${meeting.id}`,
      projectId: meeting.project_id ?? null,
      name: meeting.title,
      detail: meeting.people.map(personName).join(", "),
      due: dayKey(new Date(meeting.starts_at)),
      kind: "meeting",
    });
  }
  return items;
};

// A next step due before today. Past meetings are not overdue.
export const isOverdue = (item: CalendarItem, today: string) =>
  item.kind === "next-step" && item.due != null && item.due < today;
