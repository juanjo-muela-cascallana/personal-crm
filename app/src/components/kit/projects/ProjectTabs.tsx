// The row of project tabs above a project's board. A new project is a new
// row in the projects table: its tab appears here with no code change.
import { Link } from "react-router";
import { cn } from "@/lib/utils";

import { useProjects } from "./useProjects";

export const ProjectTabs = ({ current }: { current?: string }) => {
  const { projects } = useProjects();
  return (
    <nav
      className="flex gap-1 overflow-x-auto border-b mb-4"
      aria-label="Projects"
      data-testid="project-tabs"
    >
      {projects.map((project) => (
        <Link
          key={project.slug}
          to={`/p/${project.slug}`}
          className={cn(
            "px-3 py-2 text-sm whitespace-nowrap border-b-2 -mb-px",
            project.slug === current
              ? "font-medium"
              : "border-transparent text-muted-foreground hover:text-foreground",
          )}
          style={
            project.slug === current
              ? { borderBottomColor: project.color }
              : undefined
          }
          aria-current={project.slug === current ? "page" : undefined}
        >
          <span
            className="inline-block w-2 h-2 rounded-full mr-2 align-middle"
            style={{ backgroundColor: project.color }}
          />
          {project.name}
        </Link>
      ))}
    </nav>
  );
};

export const ProjectDot = ({ color }: { color?: string }) => (
  <span
    className="inline-block w-2 h-2 rounded-full shrink-0"
    style={{ backgroundColor: color ?? "#9ca3af" }}
  />
);
