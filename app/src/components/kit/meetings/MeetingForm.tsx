// Create or edit a meeting: title, when, project, Granola link, summary and
// the people in it. Used by the "New meeting" dialog and the meeting page.
import { useDataProvider, type Identifier } from "ra-core";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

import { refusalText } from "../hubApi";
import { personName } from "../projects/types";
import { useProjects } from "../projects/useProjects";
import { PersonPicker } from "./PersonPicker";
import { localInputValue, type Meeting, type MeetingPerson } from "./types";

export const MeetingForm = ({
  meeting,
  initialPeople = [],
  initialProjectId,
  onSaved,
}: {
  meeting?: Meeting;
  initialPeople?: MeetingPerson[];
  initialProjectId?: Identifier;
  onSaved: (id: Identifier) => void;
}) => {
  const dataProvider = useDataProvider();
  const { projects } = useProjects();
  const [title, setTitle] = useState(meeting?.title ?? "");
  const [when, setWhen] = useState(localInputValue(meeting?.starts_at));
  const [projectId, setProjectId] = useState(
    String(meeting?.project_id ?? initialProjectId ?? ""),
  );
  const [granola, setGranola] = useState(meeting?.granola_url ?? "");
  const [summary, setSummary] = useState(meeting?.summary ?? "");
  const [people, setPeople] = useState<MeetingPerson[]>(
    meeting?.people ?? initialPeople,
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const data = {
        title: title.trim(),
        starts_at: new Date(when).toISOString(),
        project_id: projectId ? Number(projectId) : null,
        granola_url: granola.trim() || null,
        summary: summary.trim() || null,
      };
      let id = meeting?.id;
      if (id == null) {
        const created = await dataProvider.create("meetings", { data });
        id = created.data.id;
      } else {
        await dataProvider.update("meetings", {
          id,
          data,
          previousData: { id },
        });
      }
      // people: add the new ones, remove the ones taken out
      const before = new Set(
        (meeting?.people ?? []).map((p) => String(p.contact_id)),
      );
      const after = new Set(people.map((p) => String(p.contact_id)));
      for (const person of people) {
        if (!before.has(String(person.contact_id))) {
          await dataProvider.create("meeting_people", {
            data: { meeting_id: id, contact_id: person.contact_id },
          });
        }
      }
      const removed = [...before].filter((one) => !after.has(one));
      if (removed.length) {
        const { data: links } = await dataProvider.getList("meeting_people", {
          pagination: { page: 1, perPage: 200 },
          sort: { field: "id", order: "ASC" },
          filter: { meeting_id: id },
        });
        const ids = links
          .filter((link) => removed.includes(String(link.contact_id)))
          .map((link) => link.id);
        if (ids.length)
          await dataProvider.deleteMany("meeting_people", { ids });
      }
      onSaved(id!);
    } catch (err) {
      setError(refusalText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm">
        Title
        <Input value={title} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="flex flex-col gap-1 text-sm">
          When
          <Input
            type="datetime-local"
            value={when}
            onChange={(e) => setWhen(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Project
          <select
            className="border rounded px-2 h-9 bg-background"
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
          >
            <option value="">No project</option>
            {projects.map((project) => (
              <option key={project.id} value={String(project.id)}>
                {project.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="flex flex-col gap-1 text-sm">
        Granola notes link
        <Input
          type="url"
          placeholder="https://notes.granola.ai/…"
          value={granola}
          onChange={(e) => setGranola(e.target.value)}
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Summary
        <Textarea
          rows={4}
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
        />
      </label>
      <div className="flex flex-col gap-1 text-sm">
        People
        <ul className="flex flex-wrap gap-1">
          {people.map((person) => (
            <li
              key={person.contact_id}
              className="rounded-full border px-2 py-0.5 flex items-center gap-1"
            >
              {personName(person)}
              <button
                type="button"
                aria-label={`Remove ${personName(person)}`}
                className="text-muted-foreground"
                onClick={() =>
                  setPeople(
                    people.filter(
                      (one) => one.contact_id !== person.contact_id,
                    ),
                  )
                }
              >
                ×
              </button>
            </li>
          ))}
        </ul>
        <PersonPicker
          exclude={people.map((person) => person.contact_id)}
          onPick={(one) =>
            setPeople([
              ...people,
              {
                contact_id: one.id,
                first_name: one.first_name,
                last_name: one.last_name,
              },
            ])
          }
        />
      </div>
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      <div>
        <Button disabled={busy || !title.trim() || !when} onClick={save}>
          Save meeting
        </Button>
      </div>
    </div>
  );
};
