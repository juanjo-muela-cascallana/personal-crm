import { useGetList } from "ra-core";
import { useMemo } from "react";

import type { Project } from "./types";

// The projects that have a tab: not archived, in their order.
export const useProjects = () => {
  const { data, isPending, error } = useGetList<Project>("projects", {
    pagination: { page: 1, perPage: 200 },
    sort: { field: "position", order: "ASC" },
    filter: { archived: false },
  });
  const projects = useMemo(() => data ?? [], [data]);
  const byId = useMemo(
    () => new Map(projects.map((project) => [String(project.id), project])),
    [projects],
  );
  const bySlug = useMemo(
    () => new Map(projects.map((project) => [project.slug, project])),
    [projects],
  );
  return { projects, byId, bySlug, isPending, error };
};
