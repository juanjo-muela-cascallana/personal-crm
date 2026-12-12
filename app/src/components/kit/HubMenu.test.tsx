import { render } from "vitest-browser-react";
import { page } from "vitest/browser";
import Header from "@/components/atomic-crm/layout/Header";
import { MobileNavigation } from "@/components/atomic-crm/layout/MobileNavigation";
import { CRM } from "@/components/atomic-crm/root/CRM";
import { createDataProvider } from "@/components/atomic-crm/providers/fakerest";
import { testI18nProvider } from "@/components/atomic-crm/providers/commons/i18nProvider";
import {
  buildCompany,
  buildDeal,
  createCrmDb,
  createTestAuthProvider,
  StoryWrapper,
} from "@/test/StoryWrapper";
import { memoryStore } from "ra-core";
import { MemoryRouter } from "react-router";

import { hub } from "./index";
import { buildPerson, buildTouch, hubData } from "./people/testData";

const stages = [
  { value: "to-contact", label: "To contact" },
  { value: "reached-out", label: "Reached out" },
  { value: "met", label: "Met" },
];
const project = (id: number, slug: string, name: string) => ({
  id,
  slug,
  name,
  color: "#7dbde8",
  position: id,
  stages,
  templates: [],
  cadence: { nudge_after_days: 5, max_nudges: 2 },
  archived: false,
});
const boardRow = (
  id: number,
  projectId: number,
  slug: string,
  name: string,
  stage: string,
  extra: Record<string, unknown> = {},
) => ({
  id,
  project_id: projectId,
  project_slug: slug,
  project_name: name,
  contact_id: 1,
  stage,
  first_name: "Ada",
  last_name: "Lovelace",
  project_count: 2,
  updated_at: "2026-12-01T00:00:00Z",
  ...extra,
});

const data = hubData({
  contacts: [buildPerson({ id: 1, status: "contacted" })],
  contact_notes: [buildTouch({ id: 1, contact_id: 1 })],
  companies: [buildCompany({ id: 1 })],
  deals: [buildDeal({ id: 1, company_id: 1 })],
  projects: [
    project(1, "agentic-commerce", "Agentic Commerce"),
    project(2, "mba-recruiting", "MBA Recruiting"),
  ],
  // one person, two projects, two different stages
  project_board: [
    boardRow(1, 1, "agentic-commerce", "Agentic Commerce", "met"),
    boardRow(2, 2, "mba-recruiting", "MBA Recruiting", "to-contact", {
      next_step: "Send the first message",
      next_due: "2020-01-01",
    }),
  ],
} as never);

// The whole app as App.tsx mounts it, on the fake provider.
const WholeApp = ({ path }: { path: string }) => (
  <MemoryRouter initialEntries={[path]}>
    <CRM
      authProvider={createTestAuthProvider()}
      dataProvider={createDataProvider({ db: createCrmDb(data), silent: true })}
      i18nProvider={testI18nProvider}
      store={memoryStore()}
      disableTelemetry
    />
  </MemoryRouter>
);

describe("the menu and the pages behind it", () => {
  beforeEach(() => {
    page.viewport(1600, 900);
  });

  it("the menu has Today first, then Projects, Meetings, Calendar, and no Deals", async () => {
    const screen = await render(
      <StoryWrapper data={data}>
        <Header />
      </StoryWrapper>,
    );

    await expect
      .element(screen.getByRole("link", { name: "Today" }))
      .toBeVisible();
    const tabs = [...screen.container.querySelectorAll("header nav a")].map(
      (link) => link.textContent,
    );
    expect(tabs).toEqual([
      "Today",
      "Projects",
      "Meetings",
      "Calendar",
      "Activity",
      "Contacts",
      "Companies",
    ]);
    expect(screen.container.textContent).not.toMatch(
      /deals|interview|inbox|library/i,
    );
  });

  it("Today is the landing page and lists an overdue next step with its project", async () => {
    expect(hub.menu[0]).toMatchObject({ label: "Today", to: "/" });
    const screen = await render(<WholeApp path="/" />);

    const due = screen.getByTestId("today-due");
    await expect.element(due.getByText("Ada Lovelace")).toBeVisible();
    await expect.element(due.getByText("MBA Recruiting")).toBeVisible();
    await expect.element(due.getByText("Send the first message")).toBeVisible();
  });

  it("each project has its own tab and board; one person sits at a different stage in each", async () => {
    const screen = await render(<WholeApp path="/p/agentic-commerce" />);

    const tabs = screen.getByTestId("project-tabs");
    await expect.element(tabs.getByText("Agentic Commerce")).toBeVisible();
    await expect.element(tabs.getByText("MBA Recruiting")).toBeVisible();
    await expect
      .element(screen.getByTestId("stage-column-met").getByText("Ada Lovelace"))
      .toBeVisible();
    await screen.unmount();

    const other = await render(<WholeApp path="/p/mba-recruiting" />);
    await expect
      .element(
        other.getByTestId("stage-column-to-contact").getByText("Ada Lovelace"),
      )
      .toBeVisible();
  });

  it("the old dashboard is gone: no tab and no page", async () => {
    const screen = await render(<WholeApp path="/dashboard" />);

    await expect
      .element(screen.getByRole("link", { name: "Today" }))
      .toBeVisible();
    await expect.element(screen.getByText("Not Found")).toBeVisible();
    await expect
      .element(screen.getByText("Latest Activity"))
      .not.toBeInTheDocument();
    expect(screen.container.textContent).not.toMatch(/dashboard/i);
  });

  it("Meetings opens from the menu, and a phone's bar keeps to Today", async () => {
    const screen = await render(<WholeApp path="/meetings" />);
    await expect.element(screen.getByText("No meeting yet.")).toBeVisible();
    await screen.unmount();

    page.viewport(375, 667);
    const bar = await render(
      <StoryWrapper data={data}>
        <MobileNavigation />
      </StoryWrapper>,
    );
    await expect
      .element(bar.getByRole("link", { name: "Today" }))
      .toBeVisible();
    const entries = [...bar.container.querySelectorAll("nav a")].map(
      (link) => link.textContent,
    );
    expect(entries).toContain("Today");
    expect(entries).not.toContain("Meetings");
    expect(entries).not.toContain("Dashboard");
  });

  it("edge: the address of a deals page typed by hand is not a working deals screen", async () => {
    const screen = await render(<WholeApp path="/deals" />);

    await expect
      .element(screen.getByRole("link", { name: "Today" }))
      .toBeVisible();
    await expect.element(screen.getByText("Not Found")).toBeVisible();
    await expect.element(screen.getByText("Acme deal")).not.toBeInTheDocument();
  });
});
