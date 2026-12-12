import { describeChange } from "./Activity";

const row = (
  old_row: unknown,
  new_row: unknown,
  table_name = "project_people",
) =>
  ({
    id: 1,
    at: "2026-12-11T10:00:00Z",
    via: "bot",
    action: "api:move_stage",
    table_name,
    row_id: "1",
    old_row,
    new_row,
  }) as never;

describe("describeChange", () => {
  it("names the fields that changed", () => {
    expect(
      describeChange(
        row(
          { id: 1, stage: "reached-out", updated_at: "a" },
          { id: 1, stage: "replied", updated_at: "b" },
        ),
      ),
    ).toBe("changed a project membership (stage: reached-out → replied)");
  });

  it("names an added person", () => {
    expect(
      describeChange(
        row(
          null,
          { id: 2, first_name: "Ada", last_name: "Lovelace" },
          "contacts",
        ),
      ),
    ).toBe("added a person: Ada Lovelace");
  });

  it("says a row was removed", () => {
    expect(describeChange(row({ id: 3 }, null, "meetings"))).toBe(
      "removed a meeting",
    );
  });
});
