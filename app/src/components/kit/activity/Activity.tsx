// Activity (/activity): every change to the CRM, newest first, by you, Claude
// or a bot, with an Undo for each. Bots (/bots): make, list and revoke the
// keys the bots and agents use to call crm-api.
import { useGetList, useNotify } from "ra-core";
import { useState } from "react";
import { Link } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useIsMobile } from "@/hooks/use-mobile";
import { MobileContent } from "@/components/atomic-crm/layout/MobileContent";
import MobileHeader from "@/components/atomic-crm/layout/MobileHeader";
import { config } from "@/components/atomic-crm/root/config";

import { refusalText, useHubAction } from "../hubApi";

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

type AuditRow = {
  id: number;
  at: string;
  actor_handle?: string | null;
  via: string;
  action: string;
  table_name: string;
  row_id: string;
  old_row?: Record<string, unknown> | null;
  new_row?: Record<string, unknown> | null;
};

const TABLE_LABELS: Record<string, string> = {
  contacts: "person",
  project_people: "project membership",
  contact_notes: "touch",
  meetings: "meeting",
  meeting_people: "meeting attendee",
  relationships: "connection",
  projects: "project",
  companies: "organization",
};

const UNDOABLE = new Set(Object.keys(TABLE_LABELS));
const SKIP_FIELDS = new Set(["updated_at", "fts", "name_key", "contact_key"]);

// "stage: reached-out → replied"
export const describeChange = (row: AuditRow) => {
  const what = TABLE_LABELS[row.table_name] ?? row.table_name;
  if (!row.old_row && row.new_row) {
    const name =
      [row.new_row.first_name, row.new_row.last_name]
        .filter(Boolean)
        .join(" ") ||
      (row.new_row.title as string | undefined) ||
      (row.new_row.name as string | undefined) ||
      (row.new_row.stage as string | undefined) ||
      "";
    return `added a ${what}${name ? `: ${name}` : ""}`;
  }
  if (row.old_row && !row.new_row) return `removed a ${what}`;
  const changes = Object.keys(row.new_row ?? {})
    .filter((key) => !SKIP_FIELDS.has(key))
    .filter(
      (key) =>
        JSON.stringify(row.old_row?.[key]) !==
        JSON.stringify(row.new_row?.[key]),
    )
    .map((key) => {
      const show = (value: unknown) =>
        value == null
          ? "empty"
          : typeof value === "object"
            ? "…"
            : String(value).slice(0, 40);
      return `${key}: ${show(row.old_row?.[key])} → ${show(row.new_row?.[key])}`;
    });
  return `changed a ${what}${changes.length ? ` (${changes.join("; ")})` : ""}`;
};

export const Activity = () => {
  const [who, setWho] = useState("");
  const act = useHubAction();
  const notify = useNotify();
  const queryClient = useQueryClient();
  const { data, refetch } = useGetList<AuditRow>("audit_log", {
    pagination: { page: 1, perPage: 200 },
    sort: { field: "id", order: "DESC" },
    filter: who === "bots" ? { via: "bot" } : who === "me" ? { via: "ui" } : {},
  });
  const { data: undone } = useGetList<{ id: number; audit_id: number }>(
    "undone_changes",
    {
      pagination: { page: 1, perPage: 1000 },
      sort: { field: "audit_id", order: "DESC" },
    },
  );
  const undoneIds = new Set((undone ?? []).map((row) => row.audit_id));

  const undo = async (row: AuditRow) => {
    try {
      await act("undo_change", { audit_id: row.id });
      notify("Undone", { type: "success" });
      await queryClient.invalidateQueries();
      refetch();
    } catch (err) {
      notify(refusalText(err), { type: "error" });
    }
  };

  return (
    <Page title="Activity">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">Activity</h1>
        <select
          className="border rounded px-2 py-1 text-sm bg-background ml-auto"
          value={who}
          onChange={(event) => setWho(event.target.value)}
          aria-label="Who"
        >
          <option value="">Everyone</option>
          <option value="me">Me (in the app)</option>
          <option value="bots">Bots and agents</option>
        </select>
        <Link to="/bots" className="text-sm underline">
          Bot keys
        </Link>
      </div>
      <ul className="flex flex-col divide-y" data-testid="activity">
        {(data ?? [])
          .filter((row) => UNDOABLE.has(row.table_name))
          .map((row) => (
            <li
              key={row.id}
              className="py-2 text-sm flex flex-wrap items-baseline gap-x-3"
            >
              <span className="text-muted-foreground tabular-nums whitespace-nowrap">
                {row.at.slice(0, 16).replace("T", " ")}
              </span>
              <span className="font-medium">
                {row.via === "bot"
                  ? `🤖 ${row.actor_handle ?? "bot"}`
                  : (row.actor_handle ?? row.via)}
              </span>
              <span className="min-w-0 break-words flex-1">
                {describeChange(row)}
              </span>
              {undoneIds.has(row.id) ? (
                <span className="text-xs text-muted-foreground">undone</span>
              ) : row.action === "undo" ? null : (
                <button
                  type="button"
                  className="text-xs underline text-muted-foreground"
                  onClick={() => undo(row)}
                >
                  Undo
                </button>
              )}
            </li>
          ))}
      </ul>
    </Page>
  );
};

type KeyRow = {
  name: string;
  key_hint: string;
  scopes: string[];
  created_at: string;
  last_used_at?: string | null;
  revoked_at?: string | null;
};

export const Bots = () => {
  const act = useHubAction();
  const [name, setName] = useState("");
  const [admin, setAdmin] = useState(false);
  const [readOnly, setReadOnly] = useState(false);
  const [made, setMade] = useState<{ name: string; key: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const keys = useQuery({
    queryKey: ["crm-kit", "api-keys"],
    queryFn: async () => ((await act("list_api_keys")) ?? []) as KeyRow[],
  });
  const base = `${config.supabaseUrl ?? ""}/functions/v1/crm-api`;

  const create = async () => {
    setError(null);
    try {
      const scopes = readOnly
        ? ["read"]
        : admin
          ? ["read", "write", "admin"]
          : ["read", "write"];
      const result = (await act("create_api_key", { name, scopes })) as {
        name: string;
        key: string;
      };
      setMade(result);
      setName("");
      keys.refetch();
    } catch (err) {
      setError(refusalText(err));
    }
  };

  const revoke = async (keyName: string) => {
    if (!window.confirm(`Revoke the key of ${keyName}? The bot stops at once.`))
      return;
    try {
      await act("revoke_api_key", { name: keyName });
      keys.refetch();
    } catch (err) {
      setError(refusalText(err));
    }
  };

  return (
    <Page title="Bot keys">
      <div className="flex items-center gap-2">
        <h1 className="text-xl font-semibold">Bot keys</h1>
        <Link to="/activity" className="text-sm underline ml-auto">
          Activity
        </Link>
      </div>
      <section className="text-sm flex flex-col gap-1 max-w-3xl">
        <p>
          Each bot (a Grok bot, or Claude) gets its own key. Every change it
          makes shows on the Activity page under its name, and you can undo it.
        </p>
        <p>
          MCP server URL:{" "}
          <code className="break-all bg-muted px-1 rounded">{base}/mcp</code>
        </p>
        <p>
          REST:{" "}
          <code className="break-all bg-muted px-1 rounded">
            POST {base}/v1/&lt;action&gt;
          </code>{" "}
          (GET <code className="bg-muted px-1 rounded">{base}/v1</code> lists
          the actions)
        </p>
        <p>
          Header:{" "}
          <code className="bg-muted px-1 rounded">
            Authorization: Bearer &lt;key&gt;
          </code>
        </p>
      </section>
      <section className="flex flex-wrap items-end gap-3 max-w-3xl">
        <label className="flex flex-col gap-1 text-sm">
          Bot name
          <Input
            placeholder="linkedin-bot"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <label className="flex items-center gap-1 text-sm">
          <input
            type="checkbox"
            checked={readOnly}
            onChange={(event) => setReadOnly(event.target.checked)}
          />
          Read only
        </label>
        <label className="flex items-center gap-1 text-sm">
          <input
            type="checkbox"
            checked={admin}
            disabled={readOnly}
            onChange={(event) => setAdmin(event.target.checked)}
          />
          Can add projects
        </label>
        <Button disabled={!name.trim()} onClick={create}>
          Make a key
        </Button>
      </section>
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      {made ? (
        <div className="rounded border border-amber-400 p-3 text-sm max-w-3xl flex flex-col gap-2">
          <p className="font-medium">
            The key of {made.name}. Copy it now: it is shown only once.
          </p>
          <code className="break-all bg-muted px-2 py-1 rounded">
            {made.key}
          </code>
          <div className="flex gap-2">
            <Button
              size="sm"
              onClick={() => navigator.clipboard.writeText(made.key)}
            >
              Copy
            </Button>
            <Button size="sm" variant="outline" onClick={() => setMade(null)}>
              Done
            </Button>
          </div>
        </div>
      ) : null}
      <table className="text-sm max-w-3xl">
        <thead>
          <tr className="text-left text-muted-foreground">
            <th className="font-normal pr-4">Bot</th>
            <th className="font-normal pr-4">Key ends</th>
            <th className="font-normal pr-4">Scopes</th>
            <th className="font-normal pr-4">Last used</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {(keys.data ?? []).map((key) => (
            <tr
              key={key.name}
              className={key.revoked_at ? "text-muted-foreground" : ""}
            >
              <td className="pr-4">{key.name}</td>
              <td className="pr-4 font-mono">…{key.key_hint}</td>
              <td className="pr-4">{key.scopes.join(", ")}</td>
              <td className="pr-4">
                {key.last_used_at?.slice(0, 16).replace("T", " ") ?? "never"}
              </td>
              <td>
                {key.revoked_at ? (
                  "revoked"
                ) : (
                  <button
                    type="button"
                    className="underline text-xs"
                    onClick={() => revoke(key.name)}
                  >
                    Revoke
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Page>
  );
};
