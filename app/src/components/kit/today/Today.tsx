// The home page: what to do today, across every project.
//   Overdue and due today: next steps whose date has come.
//   Meetings: today and the next 7 days.
//   No reply yet: people reached out to, with no touch for longer than the
//     project's cadence (nudge_after_days, default 5).
//   This week: next steps due in the next 7 days.
import { addDays } from "date-fns";
import { useGetList } from "ra-core";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { Card, CardContent } from "@/components/ui/card";
import { useIsMobile } from "@/hooks/use-mobile";
import { MobileContent } from "@/components/atomic-crm/layout/MobileContent";
import MobileHeader from "@/components/atomic-crm/layout/MobileHeader";

import { dayKey } from "../calendar/items";
import { whenText, type Meeting } from "../meetings/types";
import { ProjectDot } from "../projects/ProjectTabs";
import {
  personName,
  stageLabel,
  type BoardRow,
  type Project,
} from "../projects/types";
import { useProjects } from "../projects/useProjects";

const STALE_STAGES = new Set(["reached-out", "follow-up"]);

export const Today = () => {
  const isMobile = useIsMobile();
  const [now] = useState(() => new Date());
  const body = <TodayBody now={now} />;
  if (isMobile)
    return (
      <>
        <MobileHeader>
          <h1 className="text-xl font-semibold">Today</h1>
        </MobileHeader>
        <MobileContent>{body}</MobileContent>
      </>
    );
  return body;
};

export const TodayBody = ({ now }: { now: Date }) => {
  const { byId } = useProjects();
  const { data: rows } = useGetList<BoardRow>("project_board", {
    pagination: { page: 1, perPage: 5000 },
    sort: { field: "next_due", order: "ASC" },
  });
  const { data: meetings } = useGetList<Meeting>("meeting_list", {
    pagination: { page: 1, perPage: 200 },
    sort: { field: "starts_at", order: "ASC" },
    filter: {
      "starts_at@gte": new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate(),
      ).toISOString(),
      "starts_at@lte": addDays(now, 8).toISOString(),
    },
  });

  const today = dayKey(now);
  const weekEnd = dayKey(addDays(now, 7));

  const groups = useMemo(() => {
    const all = rows ?? [];
    const due = all.filter((row) => row.next_due && row.next_due <= today);
    const week = all.filter(
      (row) => row.next_due && row.next_due > today && row.next_due <= weekEnd,
    );
    const stale = all.filter((row) => {
      if (
        !STALE_STAGES.has(row.stage) ||
        (row.next_due && row.next_due > today)
      )
        return false;
      const project = byId.get(String(row.project_id));
      const days = project?.cadence?.nudge_after_days ?? 5;
      const max = project?.cadence?.max_nudges ?? 2;
      if ((row.nudge_count ?? 0) >= max) return false;
      const last = row.last_touch_at ? new Date(row.last_touch_at) : null;
      return !last || addDays(last, days) <= now;
    });
    const dueIds = new Set(due.map((row) => row.id));
    return {
      due,
      week,
      stale: stale.filter((row) => !dueIds.has(row.id)),
    };
  }, [rows, byId, today, weekEnd, now]);

  return (
    <div
      className="mt-2 flex flex-col gap-4 w-full min-w-0"
      data-testid="today"
    >
      <h1 className="text-xl font-semibold">Today</h1>
      <div className="grid gap-4 lg:grid-cols-2">
        <Section
          title="Overdue and due today"
          empty="Nothing due. Well done."
          testId="today-due"
        >
          {groups.due.map((row) => (
            <PersonLine
              key={row.id}
              row={row}
              project={byId.get(String(row.project_id))}
              late={row.next_due! < today}
            />
          ))}
        </Section>
        <Section
          title="Meetings (next 7 days)"
          empty="No meeting planned."
          testId="today-meetings"
        >
          {(meetings ?? []).map((meeting) => (
            <li
              key={meeting.id}
              className="flex flex-wrap items-center gap-x-2 text-sm py-1"
            >
              <span className="tabular-nums text-muted-foreground">
                {whenText(meeting.starts_at)}
              </span>
              <ProjectDot color={byId.get(String(meeting.project_id))?.color} />
              <Link
                to={`/meetings/${meeting.id}`}
                className="underline hover:no-underline"
              >
                {meeting.title}
              </Link>
              <span className="text-muted-foreground truncate">
                {meeting.people.map(personName).join(", ")}
              </span>
            </li>
          ))}
        </Section>
        <Section
          title="No reply yet: time to nudge"
          empty="Nobody waits for a nudge."
          testId="today-stale"
        >
          {groups.stale.map((row) => (
            <PersonLine
              key={row.id}
              row={row}
              project={byId.get(String(row.project_id))}
              showLastTouch
            />
          ))}
        </Section>
        <Section
          title="Due this week"
          empty="Nothing else this week."
          testId="today-week"
        >
          {groups.week.map((row) => (
            <PersonLine
              key={row.id}
              row={row}
              project={byId.get(String(row.project_id))}
            />
          ))}
        </Section>
      </div>
    </div>
  );
};

const Section = ({
  title,
  empty,
  testId,
  children,
}: {
  title: string;
  empty: string;
  testId: string;
  children: React.ReactNode[];
}) => (
  <Card className="py-3" data-testid={testId}>
    <CardContent className="px-3">
      <h2 className="text-sm font-semibold mb-2">
        {title}
        {children.length ? (
          <span className="text-muted-foreground font-normal">
            {" "}
            · {children.length}
          </span>
        ) : null}
      </h2>
      {children.length ? (
        <ul className="flex flex-col divide-y">{children}</ul>
      ) : (
        <p className="text-sm text-muted-foreground">{empty}</p>
      )}
    </CardContent>
  </Card>
);

const PersonLine = ({
  row,
  project,
  late,
  showLastTouch,
}: {
  row: BoardRow;
  project?: Project;
  late?: boolean;
  showLastTouch?: boolean;
}) => (
  <li className="py-1 text-sm flex flex-col">
    <div className="flex flex-wrap items-center gap-x-2">
      <ProjectDot color={project?.color} />
      <Link
        to={`/contacts/${row.contact_id}/show`}
        className="font-medium underline hover:no-underline"
      >
        {personName(row)}
      </Link>
      <Link
        to={`/p/${row.project_slug}`}
        className="text-muted-foreground hover:underline"
      >
        {row.project_name}
      </Link>
      <span className="text-xs rounded bg-muted px-1">
        {stageLabel(project, row.stage)}
      </span>
      {row.next_due ? (
        <span
          className={`ml-auto text-xs tabular-nums ${late ? "text-destructive" : "text-muted-foreground"}`}
        >
          {row.next_due}
        </span>
      ) : null}
    </div>
    {row.next_step ? (
      <span className="text-muted-foreground">{row.next_step}</span>
    ) : null}
    {showLastTouch ? (
      <span className="text-xs text-muted-foreground">
        {row.last_touch_at
          ? `Last touch ${row.last_touch_at.slice(0, 10)}`
          : "No touch logged"}
      </span>
    ) : null}
  </li>
);
