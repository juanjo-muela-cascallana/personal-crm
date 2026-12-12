// The one place the CRM's own screens and menu entries are registered.
// Upstream's root, header and mobile bar read this; see app/UPSTREAM.md for
// every upstream file that was edited to mount something from this folder.
import type { ComponentType } from "react";

import { Activity, Bots } from "./activity/Activity";
import { Calendar } from "./calendar/Calendar";
import { MeetingCreate, MeetingList, MeetingPage } from "./meetings/Meetings";
import { ProjectBoard, ProjectsHome } from "./projects/ProjectBoard";
import { ProjectSettings } from "./projects/ProjectSettings";
import { Today } from "./today/Today";

type MenuEntry = {
  label: string;
  to: string;
  // drawn beside the label, for example a count
  Count?: ComponentType;
  // whether the entry is also on the phone's bottom bar, which has no room
  // for more than one of ours
  phone?: boolean;
};

const menu: MenuEntry[] = [
  { label: "Today", to: "/", phone: true },
  // one tab per project, inside the page
  { label: "Projects", to: "/p" },
  { label: "Meetings", to: "/meetings" },
  { label: "Calendar", to: "/calendar" },
  // every change, with undo; bot keys from there
  { label: "Activity", to: "/activity" },
];

export const hub = {
  // The page you land on after sign-in, at "/".
  Landing: Today,
  // Upstream's dashboard moved here to make room.
  dashboardPath: "/dashboard",
  // Menu entries, shown before upstream's own.
  menu,
  // The phone's bottom bar has room for one of ours. The other pages open
  // on a phone by their address and by links, with no entry in the bar.
  phoneMenu: menu.filter((entry) => entry.phone),
  // The menu entry a page belongs to, if it is one of ours other than "/".
  menuEntryAt: (pathname: string) =>
    menu.find(
      (entry) =>
        entry.to !== "/" &&
        (pathname === entry.to || pathname.startsWith(`${entry.to}/`)),
    ),
  // The pages of our own screens, mounted by upstream's root in both the
  // desktop and the phone app.
  routes: [
    { path: "/p", Page: ProjectsHome },
    { path: "/p/:slug", Page: ProjectBoard },
    { path: "/p/:slug/settings", Page: ProjectSettings },
    { path: "/meetings", Page: MeetingList },
    { path: "/meetings/new", Page: MeetingCreate },
    { path: "/meetings/:id", Page: MeetingPage },
    { path: "/calendar", Page: Calendar },
    { path: "/activity", Page: Activity },
    { path: "/bots", Page: Bots },
  ],
  // What upstream offers that this CRM does not. A person is never deleted
  // (they leave a project instead); deals are not used.
  shows: {
    delete: false,
    merge: false,
    deals: false,
    // Atomic CRM's dashboard: Today and Activity replace it
    dashboard: false,
    // no file is attached to a touch; the database refuses a new attachment
    attachments: false,
  },
};

export { PersonMeetings } from "./meetings/Meetings";
export { PersonProjects } from "./projects/PersonProjects";
export { PersonLinks } from "./people/PersonLinks";
export { PersonCode } from "./people/PersonCode";
export {
  PersonCreateBase,
  PersonCreateRefusal,
} from "./people/PersonCreateRefusal";
export { PersonResearchInfo } from "./people/PersonResearchInfo";
export { CategoryChip } from "./people/CategoryChip";
export { personCategories } from "./people/categories";
export { TouchDetails, TouchText } from "./people/TouchDetails";
export { TouchInputs } from "./people/TouchInputs";
export {
  personStatuses,
  statusAfterTouch,
  touchChannels,
  touchStatusChoices,
} from "./people/statuses";
export type { FollowUp, Person, Teammate, Touch } from "./people/types";
