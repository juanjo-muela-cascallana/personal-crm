// The "Connections" section of a person's page: who introduced them, who
// they introduced, and who they know. Links work across all projects.
import {
  useDataProvider,
  useGetList,
  useNotify,
  useRecordContext,
  type Identifier,
} from "ra-core";
import { useState } from "react";
import { Link } from "react-router";

import { refusalText } from "../hubApi";
import { PersonPicker } from "../meetings/PersonPicker";
import { personName } from "../projects/types";

type LinkRow = {
  id: Identifier;
  contact_id: Identifier;
  other_id: Identifier;
  type: "introduced_by" | "knows";
  direction: "out" | "in";
  note?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  title?: string | null;
  company_name?: string | null;
};

const describe = (row: LinkRow) =>
  row.type === "knows"
    ? "Knows"
    : row.direction === "out"
      ? "Introduced by"
      : "Introduced";

const KINDS = [
  { value: "introduced_by", label: "was introduced by" },
  { value: "introduced", label: "introduced" },
  { value: "knows", label: "knows" },
];

export const PersonLinks = ({ className }: { className?: string }) => {
  const person = useRecordContext<{ id: number }>();
  const dataProvider = useDataProvider();
  const notify = useNotify();
  const [kind, setKind] = useState("introduced_by");
  const [adding, setAdding] = useState(false);
  const { data: rows, refetch } = useGetList<LinkRow>(
    "person_links",
    {
      pagination: { page: 1, perPage: 200 },
      sort: { field: "id", order: "ASC" },
      filter: { contact_id: person?.id },
    },
    { enabled: person?.id != null },
  );
  if (!person) return null;

  const fail = (err: unknown) =>
    notify(refusalText(err), { type: "error", messageArgs: {} });

  const add = (otherId: Identifier) => {
    const data =
      kind === "introduced"
        ? {
            from_contact_id: otherId,
            to_contact_id: person.id,
            type: "introduced_by",
          }
        : { from_contact_id: person.id, to_contact_id: otherId, type: kind };
    dataProvider
      .create("relationships", { data })
      .then(() => {
        setAdding(false);
        refetch();
      })
      .catch(fail);
  };

  const remove = (row: LinkRow) =>
    dataProvider
      .delete("relationships", { id: row.id, previousData: { id: row.id } })
      .then(() => refetch())
      .catch(fail);

  return (
    <section data-testid="person-links" className={className}>
      <div className="flex items-center gap-2 mb-1">
        <h6 className="text-sm font-semibold">Connections</h6>
        <button
          type="button"
          className="text-xs underline text-muted-foreground"
          onClick={() => setAdding(!adding)}
        >
          {adding ? "Cancel" : "Add a connection"}
        </button>
      </div>
      {rows && rows.length === 0 && !adding ? (
        <p className="text-sm text-muted-foreground">No connection yet.</p>
      ) : null}
      <ul className="text-sm">
        {(rows ?? []).map((row) => (
          <li key={`${row.id}-${row.direction}`} className="flex gap-2 py-0.5">
            <span className="text-muted-foreground">{describe(row)}</span>
            <Link
              to={`/contacts/${row.other_id}/show`}
              className="underline hover:no-underline"
            >
              {personName(row)}
            </Link>
            {row.company_name ? (
              <span className="text-muted-foreground">{row.company_name}</span>
            ) : null}
            <button
              type="button"
              className="ml-auto text-xs text-muted-foreground underline"
              onClick={() => remove(row)}
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
      {adding ? (
        <div className="flex flex-col gap-2 mt-2">
          <select
            className="border rounded px-2 py-1 text-sm bg-background w-fit"
            value={kind}
            onChange={(event) => setKind(event.target.value)}
            aria-label="Kind of connection"
          >
            {KINDS.map((one) => (
              <option key={one.value} value={one.value}>
                This person {one.label}…
              </option>
            ))}
          </select>
          <PersonPicker
            exclude={[person.id, ...(rows ?? []).map((row) => row.other_id)]}
            onPick={(one) => add(one.id)}
          />
        </div>
      ) : null}
    </section>
  );
};
