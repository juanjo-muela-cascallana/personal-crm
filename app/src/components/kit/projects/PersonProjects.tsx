// The "Projects" section of a person's page: one line per project the person
// is in, each with its own stage, next step and due date. The same person
// can be at "Met" in one project and "To contact" in another.
import {
  useDataProvider,
  useGetList,
  useNotify,
  useRecordContext,
} from "ra-core";
import { useState } from "react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { refusalText } from "../hubApi";
import { ProjectDot } from "./ProjectTabs";
import { fillTemplate, type BoardRow, type Project } from "./types";
import { useProjects } from "./useProjects";

export const PersonProjects = ({ className }: { className?: string }) => {
  const person = useRecordContext<{ id: number }>();
  const { projects, byId } = useProjects();
  const dataProvider = useDataProvider();
  const notify = useNotify();
  const { data: rows, refetch } = useGetList<BoardRow>(
    "project_board",
    {
      pagination: { page: 1, perPage: 100 },
      sort: { field: "project_id", order: "ASC" },
      filter: { contact_id: person?.id },
    },
    { enabled: person?.id != null },
  );
  const [adding, setAdding] = useState("");

  if (!person) return null;

  const inProjects = new Set((rows ?? []).map((row) => String(row.project_id)));
  const free = projects.filter(
    (project) => !inProjects.has(String(project.id)),
  );

  const fail = (err: unknown) => {
    const message = refusalText(err);
    notify(message, { type: "error", messageArgs: { _: message } });
  };

  const update = (row: BoardRow, data: Record<string, unknown>) =>
    dataProvider
      .update("project_people", {
        id: row.id,
        data,
        previousData: { id: row.id },
      })
      .then(() => refetch())
      .catch(fail);

  const add = () => {
    if (!adding) return;
    dataProvider
      .create("project_people", {
        data: { project_id: Number(adding), contact_id: person.id },
      })
      .then(() => {
        setAdding("");
        refetch();
      })
      .catch(fail);
  };

  const remove = (row: BoardRow) => {
    if (
      !window.confirm(
        `Remove this person from ${row.project_name}? Their touches stay on file.`,
      )
    )
      return;
    dataProvider
      .delete("project_people", { id: row.id, previousData: row })
      .then(() => refetch())
      .catch(fail);
  };

  return (
    <section data-testid="person-projects" className={className}>
      <h6 className="text-sm font-semibold mb-1">Projects</h6>
      {rows && rows.length === 0 ? (
        <p className="text-sm text-muted-foreground mb-2">
          Not in any project yet.
        </p>
      ) : null}
      <div className="flex flex-col gap-2">
        {(rows ?? []).map((row) => (
          <ProjectLine
            key={row.id}
            row={row}
            project={byId.get(String(row.project_id))}
            onChange={(data) => update(row, data)}
            onRemove={() => remove(row)}
          />
        ))}
      </div>
      {free.length ? (
        <div className="flex gap-2 mt-2 items-center">
          <select
            className="border rounded px-2 py-1 text-sm bg-background"
            value={adding}
            onChange={(event) => setAdding(event.target.value)}
            aria-label="Add to a project"
          >
            <option value="">Add to a project…</option>
            {free.map((project) => (
              <option key={project.id} value={String(project.id)}>
                {project.name}
              </option>
            ))}
          </select>
          <Button size="sm" variant="outline" disabled={!adding} onClick={add}>
            Add
          </Button>
        </div>
      ) : null}
    </section>
  );
};

const ProjectLine = ({
  row,
  project,
  onChange,
  onRemove,
}: {
  row: BoardRow;
  project?: Project;
  onChange: (data: Record<string, unknown>) => void;
  onRemove: () => void;
}) => {
  const [nextStep, setNextStep] = useState(row.next_step ?? "");
  const [nextDue, setNextDue] = useState(row.next_due ?? "");
  const notify = useNotify();
  const templates = project?.templates ?? [];
  const copy = async (index: string) => {
    const template = templates[Number(index)];
    if (!template) return;
    try {
      await navigator.clipboard.writeText(fillTemplate(template.body, row));
      notify(`"${template.name}" copied`, { type: "success" });
    } catch {
      notify("The message could not be copied", { type: "error" });
    }
  };
  const dirty =
    nextStep !== (row.next_step ?? "") || nextDue !== (row.next_due ?? "");
  return (
    <div className="rounded border p-2 text-sm flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <ProjectDot color={project?.color} />
        <Link
          to={`/p/${row.project_slug}`}
          className="font-medium underline hover:no-underline"
        >
          {row.project_name}
        </Link>
        <select
          className="border rounded px-2 py-0.5 bg-background"
          value={row.stage}
          aria-label={`Stage in ${row.project_name}`}
          onChange={(event) => onChange({ stage: event.target.value })}
        >
          {(project?.stages ?? [{ value: row.stage, label: row.stage }]).map(
            (stage) => (
              <option key={stage.value} value={stage.value}>
                {stage.label}
              </option>
            ),
          )}
        </select>
        <select
          className="border rounded px-2 py-0.5 bg-background"
          value={row.priority ?? ""}
          aria-label="Priority"
          onChange={(event) =>
            onChange({
              priority: event.target.value ? Number(event.target.value) : null,
            })
          }
        >
          <option value="">No priority</option>
          <option value="1">P1</option>
          <option value="2">P2</option>
          <option value="3">P3</option>
        </select>
        {row.last_touch_at ? (
          <span className="text-xs text-muted-foreground">
            Last touch {row.last_touch_at.slice(0, 10)}
          </span>
        ) : null}
        {templates.length ? (
          <select
            className="border rounded px-2 py-0.5 bg-background text-xs"
            value=""
            aria-label="Copy a message"
            onChange={(event) => copy(event.target.value)}
          >
            <option value="">Copy a message…</option>
            {templates.map((template, index) => (
              <option key={index} value={String(index)}>
                {template.name}
              </option>
            ))}
          </select>
        ) : null}
        <button
          type="button"
          className="ml-auto text-xs text-muted-foreground underline"
          onClick={onRemove}
        >
          Remove
        </button>
      </div>
      <div className="flex flex-wrap gap-2 items-center">
        <Input
          className="flex-1 min-w-40 h-8"
          placeholder="Next step"
          value={nextStep}
          onChange={(event) => setNextStep(event.target.value)}
        />
        <Input
          className="w-40 h-8"
          type="date"
          value={nextDue}
          disabled={!nextStep.trim()}
          onChange={(event) => setNextDue(event.target.value)}
        />
        {dirty ? (
          <Button
            size="sm"
            onClick={() =>
              onChange({
                next_step: nextStep.trim() || null,
                next_due: nextStep.trim() && nextDue ? nextDue : null,
              })
            }
          >
            Save
          </Button>
        ) : null}
      </div>
    </div>
  );
};
