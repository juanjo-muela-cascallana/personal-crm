// Search people on file by name and pick one.
import { useGetList, type Identifier } from "ra-core";
import { useState } from "react";
import { Input } from "@/components/ui/input";

import { personName } from "../projects/types";

type Found = {
  id: Identifier;
  first_name?: string;
  last_name?: string;
  title?: string;
};

export const PersonPicker = ({
  onPick,
  exclude = [],
  placeholder = "Add a person: type a name",
}: {
  onPick: (person: Found) => void;
  exclude?: Identifier[];
  placeholder?: string;
}) => {
  const [query, setQuery] = useState("");
  const enabled = query.trim().length > 1;
  const { data } = useGetList<Found>(
    "contacts",
    {
      pagination: { page: 1, perPage: 8 },
      sort: { field: "last_name", order: "ASC" },
      filter: { q: query },
    },
    { enabled },
  );
  const skip = new Set(exclude.map(String));
  return (
    <div className="flex flex-col gap-1">
      <Input
        placeholder={placeholder}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {enabled ? (
        <ul>
          {(data ?? [])
            .filter((one) => !skip.has(String(one.id)))
            .map((one) => (
              <li key={one.id}>
                <button
                  type="button"
                  className="w-full text-left text-sm px-2 py-1 rounded hover:bg-muted"
                  onClick={() => {
                    onPick(one);
                    setQuery("");
                  }}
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
      ) : null}
    </div>
  );
};
