// A tab's settings at /p/:slug/settings: name, description, color, the
// strategy the agents read, and the tab's own stages. The database refuses
// to remove a stage that people still sit in.
import { useDataProvider, useNotify } from "ra-core";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

import { refusalText } from "../hubApi";
import { ProjectTabs } from "./ProjectTabs";
import type { Project, Stage } from "./types";
import { useProjects } from "./useProjects";

const slugOf = (label: string) =>
  label
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/^([^a-z])/, "s-$1")
    .slice(0, 40);

export const ProjectSettings = () => {
  const { slug } = useParams();
  const { bySlug, isPending } = useProjects();
  const project = slug ? bySlug.get(slug) : undefined;
  return (
    <div className="w-full min-w-0 mt-2">
      <ProjectTabs current={slug} />
      {isPending ? null : project ? (
        <SettingsForm project={project} key={project.id} />
      ) : (
        <p className="text-sm text-muted-foreground">
          No project has the address {slug}.
        </p>
      )}
    </div>
  );
};

const SettingsForm = ({ project }: { project: Project }) => {
  const dataProvider = useDataProvider();
  const notify = useNotify();
  const queryClient = useQueryClient();
  const [name, setName] = useState(project.name);
  const [description, setDescription] = useState(project.description ?? "");
  const [color, setColor] = useState(project.color);
  const [strategy, setStrategy] = useState(project.strategy ?? "");
  const [stages, setStages] = useState<Stage[]>(project.stages);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => setStages(project.stages), [project.stages]);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await dataProvider.update("projects", {
        id: project.id,
        data: {
          name: name.trim(),
          description: description.trim() || null,
          color,
          strategy: strategy.trim() || null,
          stages: stages.map((stage) => ({
            ...stage,
            label: stage.label.trim(),
          })),
        },
        previousData: project,
      });
      await queryClient.invalidateQueries();
      notify("Saved", { type: "success" });
    } catch (err) {
      setError(refusalText(err));
    } finally {
      setBusy(false);
    }
  };

  const move = (index: number, by: number) => {
    const next = [...stages];
    const [one] = next.splice(index, 1);
    next.splice(index + by, 0, one);
    setStages(next);
  };

  return (
    <div className="max-w-2xl flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Tab settings</h1>
        <Link to={`/p/${project.slug}`} className="text-sm underline">
          Back to the board
        </Link>
      </div>
      <label className="flex flex-col gap-1 text-sm">
        Name
        <Input value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Description
        <Input
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </label>
      <label className="flex items-center gap-2 text-sm">
        Color
        <input
          type="color"
          value={color}
          onChange={(e) => setColor(e.target.value)}
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Strategy (Claude and the bots read this before they load or contact
        people)
        <Textarea
          rows={5}
          value={strategy}
          onChange={(e) => setStrategy(e.target.value)}
        />
      </label>
      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold">Stages</h2>
        {stages.map((stage, index) => (
          <div key={stage.value} className="flex items-center gap-2">
            <input
              type="color"
              value={stage.color ?? "#9ca3af"}
              onChange={(e) =>
                setStages(
                  stages.map((one, i) =>
                    i === index ? { ...one, color: e.target.value } : one,
                  ),
                )
              }
            />
            <Input
              value={stage.label}
              onChange={(e) =>
                setStages(
                  stages.map((one, i) =>
                    i === index ? { ...one, label: e.target.value } : one,
                  ),
                )
              }
            />
            <span className="text-xs text-muted-foreground font-mono w-28 truncate">
              {stage.value}
            </span>
            <Button
              size="sm"
              variant="outline"
              disabled={index === 0}
              onClick={() => move(index, -1)}
            >
              ↑
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={index === stages.length - 1}
              onClick={() => move(index, 1)}
            >
              ↓
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={stages.length < 2}
              onClick={() => setStages(stages.filter((_, i) => i !== index))}
            >
              Remove
            </Button>
          </div>
        ))}
        <div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              const label = window.prompt("Name of the new stage");
              if (!label?.trim()) return;
              const value = slugOf(label);
              if (!value || stages.some((one) => one.value === value)) {
                setError("A stage with that name already exists.");
                return;
              }
              setStages([...stages, { value, label: label.trim() }]);
            }}
          >
            Add a stage
          </Button>
        </div>
      </section>
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      <div>
        <Button disabled={busy || !name.trim()} onClick={save}>
          Save
        </Button>
      </div>
    </div>
  );
};
