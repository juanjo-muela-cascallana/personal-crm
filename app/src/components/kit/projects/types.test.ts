import { fillTemplate, personName, stageLabel, type Project } from "./types";

describe("project helpers", () => {
  it("fills a template from the person", () => {
    expect(
      fillTemplate("Hi {first_name}, {name} at {company} ({title})", {
        first_name: "Ada",
        last_name: "Lovelace",
        title: "Engineer",
        company_name: "Analytical Engines",
      }),
    ).toBe("Hi Ada, Ada Lovelace at Analytical Engines (Engineer)");
  });

  it("leaves a missing field empty", () => {
    expect(fillTemplate("Hi {first_name} from {company}", {})).toBe(
      "Hi  from ",
    );
  });

  it("names a person and a stage", () => {
    expect(personName({ first_name: "Ada" })).toBe("Ada");
    const project = {
      stages: [{ value: "met", label: "Met" }],
    } as unknown as Project;
    expect(stageLabel(project, "met")).toBe("Met");
    expect(stageLabel(project, "other")).toBe("other");
  });
});
