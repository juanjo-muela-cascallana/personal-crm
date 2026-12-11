// "Add a person" on a project's board: pick someone already on file (the
// same person can be in many projects) or add a new person, then put them
// in this project's first stage. Most people arrive through Claude or a bot;
// this is the manual path.
import { useDataProvider, useGetList } from "ra-core";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

import { refusalText } from "../hubApi";
import { personName, type Project } from "./types";

type Found = {
  id: number;
  first_name?: string;
  last_name?: string;
  title?: string;
};

export const AddPersonToProject = ({
  project,
  onAdded,
}: {
  project: Project;
  onAdded: () => void;
}) => {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"existing" | "new">("existing");
  const [query, setQuery] = useState("");
  const [form, setForm] = useState({
    first_name: "",
    last_name: "",
    title: "",
    email: "",
    linkedin_url: "",
  });
  const [stage, setStage] = useState(project.stages[0]?.value ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const dataProvider = useDataProvider();

  const { data: found } = useGetList<Found>(
    "contacts",
    {
      pagination: { page: 1, perPage: 10 },
      sort: { field: "last_name", order: "ASC" },
      filter: { q: query },
    },
    { enabled: open && mode === "existing" && query.trim().length > 1 },
  );

  const reset = () => {
    setQuery("");
    setForm({
      first_name: "",
      last_name: "",
      title: "",
      email: "",
      linkedin_url: "",
    });
    setError(null);
    setBusy(false);
  };

  const addMembership = async (contactId: number) => {
    await dataProvider.create("project_people", {
      data: { project_id: project.id, contact_id: contactId, stage },
    });
    onAdded();
    setOpen(false);
    reset();
  };

  const pick = async (contactId: number) => {
    setBusy(true);
    setError(null);
    try {
      await addMembership(contactId);
    } catch (err) {
      const text = refusalText(err);
      setError(
        text.includes("project_people_one_per_project")
          ? "This person is already in this project."
          : text,
      );
      setBusy(false);
    }
  };

  const createAndAdd = async () => {
    setBusy(true);
    setError(null);
    try {
      const email = form.email.trim().toLowerCase();
      const { data } = await dataProvider.create("contacts", {
        data: {
          first_name: form.first_name.trim(),
          last_name: form.last_name.trim(),
          title: form.title.trim() || null,
          linkedin_url: form.linkedin_url.trim() || null,
          email_jsonb: email ? [{ email, type: "Work" }] : [],
          phone_jsonb: [],
          tags: [],
        },
      });
      await addMembership(data.id as number);
    } catch (err) {
      setError(refusalText(err));
      setBusy(false);
    }
  };

  const field = (key: keyof typeof form, label: string, type = "text") => (
    <label className="flex flex-col gap-1 text-sm">
      {label}
      <Input
        type={type}
        value={form[key]}
        onChange={(event) => setForm({ ...form, [key]: event.target.value })}
      />
    </label>
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) reset();
      }}
    >
      <Button size="sm" onClick={() => setOpen(true)}>
        Add a person
      </Button>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add a person to {project.name}</DialogTitle>
        </DialogHeader>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant={mode === "existing" ? "default" : "outline"}
            onClick={() => setMode("existing")}
          >
            Someone on file
          </Button>
          <Button
            size="sm"
            variant={mode === "new" ? "default" : "outline"}
            onClick={() => setMode("new")}
          >
            New person
          </Button>
          <label className="ml-auto flex items-center gap-2 text-sm">
            Stage
            <select
              className="border rounded px-2 py-1 bg-background"
              value={stage}
              onChange={(event) => setStage(event.target.value)}
            >
              {project.stages.map((one) => (
                <option key={one.value} value={one.value}>
                  {one.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        {mode === "existing" ? (
          <div className="flex flex-col gap-2">
            <Input
              placeholder="Type a name"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              autoFocus
            />
            <ul className="flex flex-col">
              {(query.trim().length > 1 ? (found ?? []) : []).map((one) => (
                <li key={one.id}>
                  <button
                    type="button"
                    disabled={busy}
                    className="w-full text-left text-sm px-2 py-1 rounded hover:bg-muted"
                    onClick={() => pick(one.id)}
                  >
                    {personName(one)}
                    {one.title ? (
                      <span className="text-muted-foreground">
                        {" "}
                        · {one.title}
                      </span>
                    ) : null}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {field("first_name", "First name")}
            {field("last_name", "Last name")}
            {field("title", "Role / title")}
            {field("email", "Email", "email")}
            <div className="col-span-2">
              {field("linkedin_url", "LinkedIn URL", "url")}
            </div>
          </div>
        )}
        {error ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}
        {mode === "new" ? (
          <DialogFooter>
            <Button
              disabled={
                busy || !(form.first_name.trim() || form.last_name.trim())
              }
              onClick={createAndAdd}
            >
              Add
            </Button>
          </DialogFooter>
        ) : null}
      </DialogContent>
    </Dialog>
  );
};
