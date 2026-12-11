// Meetings: the list at /meetings, one meeting at /meetings/:id, a new one
// at /meetings/new, and the "Meetings" section of a person's page. A meeting
// links to its Granola notes; the notes themselves stay in Granola.
import {
  useDataProvider,
  useGetList,
  useGetOne,
  useNotify,
  useRecordContext,
} from "ra-core";
import { useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { Button, buttonVariants } from "@/components/ui/button";
import { useIsMobile } from "@/hooks/use-mobile";
import { MobileContent } from "@/components/atomic-crm/layout/MobileContent";
import MobileHeader from "@/components/atomic-crm/layout/MobileHeader";

import { refusalText } from "../hubApi";
import { ProjectDot } from "../projects/ProjectTabs";
import { personName } from "../projects/types";
import { useProjects } from "../projects/useProjects";
import { MeetingForm } from "./MeetingForm";
import { whenText, type Meeting } from "./types";

const Page = ({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) => {
  const isMobile = useIsMobile();
  if (isMobile)
    return (
      <>
        <MobileHeader>
          <h1 className="text-xl font-semibold">{title}</h1>
        </MobileHeader>
        <MobileContent>{children}</MobileContent>
      </>
    );
  return (
    <div className="mt-2 flex flex-col gap-4 w-full min-w-0">{children}</div>
  );
};

const useMeetings = (enabled = true) =>
  useGetList<Meeting>(
    "meeting_list",
    {
      pagination: { page: 1, perPage: 1000 },
      sort: { field: "starts_at", order: "DESC" },
    },
    { enabled },
  );

const GranolaLink = ({ url }: { url?: string | null }) =>
  url ? (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="text-primary underline hover:no-underline whitespace-nowrap"
    >
      Granola notes
    </a>
  ) : null;

export const MeetingList = () => {
  const { data, error, isPending } = useMeetings();
  const { projects, byId } = useProjects();
  const [project, setProject] = useState("");
  const shown = useMemo(
    () =>
      (data ?? []).filter(
        (meeting) => !project || String(meeting.project_id) === project,
      ),
    [data, project],
  );
  return (
    <Page title="Meetings">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">Meetings</h1>
        <select
          className="border rounded px-2 py-1 text-sm bg-background ml-auto"
          value={project}
          onChange={(event) => setProject(event.target.value)}
          aria-label="Project"
        >
          <option value="">All projects</option>
          {projects.map((one) => (
            <option key={one.id} value={String(one.id)}>
              {one.name}
            </option>
          ))}
        </select>
        <Link to="/meetings/new" className={buttonVariants({ size: "sm" })}>
          New meeting
        </Link>
      </div>
      {error ? (
        <p className="text-sm text-destructive">{refusalText(error)}</p>
      ) : null}
      {!isPending && !shown.length ? (
        <p className="text-sm text-muted-foreground">No meeting yet.</p>
      ) : null}
      <ul className="flex flex-col divide-y" data-testid="meeting-list">
        {shown.map((meeting) => (
          <li
            key={meeting.id}
            className="py-2 flex flex-wrap gap-x-3 gap-y-1 text-sm items-center"
          >
            <span className="text-muted-foreground whitespace-nowrap tabular-nums">
              {whenText(meeting.starts_at)}
            </span>
            {meeting.project_id ? (
              <span className="flex items-center gap-1 text-muted-foreground">
                <ProjectDot
                  color={byId.get(String(meeting.project_id))?.color}
                />
                {meeting.project_name}
              </span>
            ) : null}
            <Link
              to={`/meetings/${meeting.id}`}
              className="font-medium underline hover:no-underline"
            >
              {meeting.title}
            </Link>
            <span className="text-muted-foreground">
              {meeting.people.map(personName).join(", ")}
            </span>
            <span className="ml-auto">
              <GranolaLink url={meeting.granola_url} />
            </span>
          </li>
        ))}
      </ul>
    </Page>
  );
};

export const MeetingCreate = () => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const contactId = params.get("contact");
  const projectId = params.get("project") ?? undefined;
  const { data: person } = useGetOne(
    "contacts",
    { id: contactId ?? "" },
    { enabled: !!contactId },
  );
  if (contactId && !person) return null;
  return (
    <Page title="New meeting">
      <h1 className="text-xl font-semibold">New meeting</h1>
      <div className="max-w-2xl">
        <MeetingForm
          initialProjectId={projectId}
          initialPeople={
            person
              ? [
                  {
                    contact_id: person.id,
                    first_name: person.first_name,
                    last_name: person.last_name,
                  },
                ]
              : []
          }
          onSaved={(id) => navigate(`/meetings/${id}`)}
        />
      </div>
    </Page>
  );
};

export const MeetingPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const notify = useNotify();
  const dataProvider = useDataProvider();
  const {
    data: meeting,
    refetch,
    isPending,
  } = useGetOne<Meeting>("meeting_list", { id: id ?? "" });
  const [editing, setEditing] = useState(false);
  if (isPending) return null;
  if (!meeting)
    return (
      <Page title="Meeting">
        <p className="text-sm text-muted-foreground">
          No meeting has this address.
        </p>
      </Page>
    );

  const remove = () => {
    if (!window.confirm("Delete this meeting? The people stay on file."))
      return;
    dataProvider
      .delete("meetings", { id: meeting.id, previousData: meeting })
      .then(() => navigate("/meetings"))
      .catch((err: unknown) => notify(refusalText(err), { type: "error" }));
  };

  return (
    <Page title="Meeting">
      <div className="flex items-center gap-2">
        <Link to="/meetings" className="text-sm underline">
          All meetings
        </Link>
        <div className="ml-auto flex gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setEditing(!editing)}
          >
            {editing ? "Cancel" : "Edit"}
          </Button>
          <Button size="sm" variant="outline" onClick={remove}>
            Delete
          </Button>
        </div>
      </div>
      <div className="max-w-2xl flex flex-col gap-3">
        {editing ? (
          <MeetingForm
            meeting={meeting}
            onSaved={() => {
              setEditing(false);
              refetch();
            }}
          />
        ) : (
          <>
            <h1 className="text-xl font-semibold">{meeting.title}</h1>
            <p className="text-sm text-muted-foreground">
              {whenText(meeting.starts_at)}
              {meeting.project_name ? ` · ${meeting.project_name}` : ""}
            </p>
            <p className="text-sm">
              <GranolaLink url={meeting.granola_url} />
              {!meeting.granola_url ? (
                <span className="text-muted-foreground">
                  No Granola link yet. Click Edit to paste one.
                </span>
              ) : null}
            </p>
            <section>
              <h2 className="text-sm font-semibold mb-1">People</h2>
              <ul className="text-sm">
                {meeting.people.map((person) => (
                  <li key={person.contact_id}>
                    <Link
                      to={`/contacts/${person.contact_id}/show`}
                      className="underline hover:no-underline"
                    >
                      {personName(person)}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
            {meeting.summary ? (
              <section>
                <h2 className="text-sm font-semibold mb-1">Summary</h2>
                <p className="text-sm whitespace-pre-wrap">{meeting.summary}</p>
              </section>
            ) : null}
          </>
        )}
      </div>
    </Page>
  );
};

export const PersonMeetings = ({ className }: { className?: string }) => {
  const person = useRecordContext<{ id: number }>();
  const { data } = useMeetings(person?.id != null);
  if (!person) return null;
  const mine = (data ?? []).filter((meeting) =>
    (meeting.contact_ids ?? []).some((id) => String(id) === String(person.id)),
  );
  return (
    <section data-testid="person-meetings" className={className}>
      <div className="flex items-center gap-2 mb-1">
        <h6 className="text-sm font-semibold">Meetings</h6>
        <Link
          to={`/meetings/new?contact=${person.id}`}
          className="text-xs underline text-muted-foreground"
        >
          Add a meeting
        </Link>
      </div>
      {!mine.length ? (
        <p className="text-sm text-muted-foreground">No meeting yet.</p>
      ) : (
        <ul className="text-sm">
          {mine.map((meeting) => (
            <li key={meeting.id} className="flex flex-wrap gap-x-3 py-0.5">
              <span className="text-muted-foreground tabular-nums">
                {whenText(meeting.starts_at).slice(0, 10)}
              </span>
              <Link
                to={`/meetings/${meeting.id}`}
                className="underline hover:no-underline"
              >
                {meeting.title}
              </Link>
              {meeting.project_name ? (
                <span className="text-muted-foreground">
                  {meeting.project_name}
                </span>
              ) : null}
              <GranolaLink url={meeting.granola_url} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};
