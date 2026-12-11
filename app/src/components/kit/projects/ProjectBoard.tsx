// One project's pipeline: a board of the project's own stages, at /p/:slug.
// A card is one person's place in this project (a project_people row). A
// drag changes only that row's stage; the person's place in other projects
// is not touched.
import {
  DragDropContext,
  Draggable,
  Droppable,
  type OnDragEndResponder,
} from "@hello-pangea/dnd";
import { useDataProvider, useGetList, useNotify } from "ra-core";
import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router";
import { Card, CardContent } from "@/components/ui/card";
import { useIsMobile } from "@/hooks/use-mobile";
import { MobileContent } from "@/components/atomic-crm/layout/MobileContent";
import MobileHeader from "@/components/atomic-crm/layout/MobileHeader";

import { refusalText } from "../hubApi";
import { AddPersonToProject } from "./AddPersonToProject";
import { ProjectTabs } from "./ProjectTabs";
import { personName, type BoardRow, type Project } from "./types";
import { useProjects } from "./useProjects";

// "/p": the first project's board.
export const ProjectsHome = () => {
  const { projects, isPending } = useProjects();
  if (isPending) return null;
  if (!projects.length)
    return (
      <p className="mt-4 text-sm text-muted-foreground">
        No project yet. Ask Claude to add one.
      </p>
    );
  return <Navigate to={`/p/${projects[0].slug}`} replace />;
};

export const ProjectBoard = () => {
  const { slug } = useParams();
  const { bySlug, isPending } = useProjects();
  const isMobile = useIsMobile();
  const project = slug ? bySlug.get(slug) : undefined;

  const body = (
    <div className="w-full min-w-0 mt-2">
      <ProjectTabs current={slug} />
      {isPending ? null : project ? (
        <Board project={project} key={project.slug} />
      ) : (
        <p className="text-sm text-muted-foreground">
          No project has the address {slug}.
        </p>
      )}
    </div>
  );
  if (isMobile) {
    return (
      <>
        <MobileHeader>
          <h1 className="text-xl font-semibold">
            {project?.name ?? "Projects"}
          </h1>
        </MobileHeader>
        <MobileContent>{body}</MobileContent>
      </>
    );
  }
  return body;
};

type ByStage = Record<string, BoardRow[]>;

const groupByStage = (project: Project, rows: BoardRow[]): ByStage => {
  const grouped: ByStage = Object.fromEntries(
    project.stages.map((stage) => [stage.value, [] as BoardRow[]]),
  );
  for (const row of rows) grouped[row.stage]?.push(row);
  return grouped;
};

const Board = ({ project }: { project: Project }) => {
  const dataProvider = useDataProvider();
  const notify = useNotify();
  const { data, isPending, error, refetch } = useGetList<BoardRow>(
    "project_board",
    {
      pagination: { page: 1, perPage: 2000 },
      sort: { field: "updated_at", order: "DESC" },
      filter: { project_id: project.id },
    },
  );
  const [byStage, setByStage] = useState<ByStage>(() =>
    groupByStage(project, []),
  );
  useEffect(() => {
    setByStage(groupByStage(project, data ?? []));
  }, [data, project]);

  const total = data?.length ?? 0;
  const today = new Date().toISOString().slice(0, 10);
  const overdue = useMemo(
    () => (data ?? []).filter((row) => row.next_due && row.next_due < today),
    [data, today],
  );

  const onDragEnd: OnDragEndResponder = ({ source, destination }) => {
    if (!destination || destination.droppableId === source.droppableId) return;
    const row = byStage[source.droppableId]?.[source.index];
    if (!row) return;
    const to = destination.droppableId;
    const target = [...byStage[to]];
    target.splice(destination.index, 0, { ...row, stage: to });
    setByStage({
      ...byStage,
      [source.droppableId]: byStage[source.droppableId].filter(
        (other) => other.id !== row.id,
      ),
      [to]: target,
    });
    dataProvider
      .update("project_people", {
        id: row.id,
        data: { stage: to },
        previousData: { id: row.id, stage: row.stage },
      })
      .then(() => refetch())
      .catch((err: unknown) => {
        const message = refusalText(err, "The move was not saved");
        notify(message, { type: "error", messageArgs: { _: message } });
        refetch();
      });
  };

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-2 mb-4">
        <div className="min-w-0">
          {project.description ? (
            <p className="text-sm text-muted-foreground">
              {project.description}
            </p>
          ) : null}
          <p className="text-sm">
            {total} {total === 1 ? "person" : "people"}
            {overdue.length ? (
              <span className="text-destructive">
                {" "}
                · {overdue.length} overdue
              </span>
            ) : null}
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            to={`/p/${project.slug}/settings`}
            className="text-sm underline text-muted-foreground hover:text-foreground self-center"
          >
            Tab settings
          </Link>
          <AddPersonToProject project={project} onAdded={() => refetch()} />
        </div>
      </div>
      {error ? (
        <p className="text-sm text-destructive mb-2" role="alert">
          People could not be loaded: {refusalText(error)}
        </p>
      ) : null}
      {!isPending && !error && total === 0 ? (
        <p className="text-sm text-muted-foreground mb-4">
          Nobody is in this project yet. Add a person, or ask Claude to load
          people.
        </p>
      ) : null}
      <DragDropContext onDragEnd={onDragEnd}>
        <div className="flex gap-4 overflow-x-auto" data-testid="project-board">
          {project.stages.map((stage) => (
            <div
              key={stage.value}
              className="flex-1 min-w-44 pb-8"
              data-testid={`stage-column-${stage.value}`}
            >
              <div className="flex flex-col items-center">
                <h3 className="text-base font-medium flex items-center gap-2">
                  <span
                    className="inline-block w-2 h-2 rounded-full"
                    style={{ backgroundColor: stage.color ?? "#9ca3af" }}
                  />
                  {stage.label}
                </h3>
                <p className="text-sm text-muted-foreground">
                  {byStage[stage.value]?.length ?? 0}
                </p>
              </div>
              <Droppable droppableId={stage.value}>
                {(provided, snapshot) => (
                  <div
                    ref={provided.innerRef}
                    {...provided.droppableProps}
                    className={`flex flex-col rounded-2xl mt-2 gap-2 p-1 min-h-64 h-[calc(100dvh-18rem)] overflow-y-auto ${
                      snapshot.isDraggingOver ? "bg-muted" : ""
                    }`}
                  >
                    {(byStage[stage.value] ?? []).map((row, index) => (
                      <BoardCard
                        key={row.id}
                        row={row}
                        index={index}
                        today={today}
                      />
                    ))}
                    {provided.placeholder}
                  </div>
                )}
              </Droppable>
            </div>
          ))}
        </div>
      </DragDropContext>
    </>
  );
};

const BoardCard = ({
  row,
  index,
  today,
}: {
  row: BoardRow;
  index: number;
  today: string;
}) => {
  const navigate = useNavigate();
  const roleAndOrganization = [row.title, row.company_name]
    .filter(Boolean)
    .join(", ");
  const late = row.next_due != null && row.next_due < today;
  return (
    <Draggable draggableId={String(row.id)} index={index}>
      {(provided, snapshot) => (
        <div
          ref={provided.innerRef}
          {...provided.draggableProps}
          {...provided.dragHandleProps}
          className="cursor-pointer min-w-0"
          data-testid="board-card"
          onClick={() => navigate(`/contacts/${row.contact_id}/show`)}
        >
          <Card
            className={`py-3 ${snapshot.isDragging ? "opacity-90 rotate-1 shadow-lg" : "shadow-sm hover:shadow-md"}`}
          >
            <CardContent className="px-3 flex flex-col min-w-0">
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-sm font-medium truncate">
                  {personName(row)}
                </p>
                {row.priority ? (
                  <span
                    className="text-xs text-muted-foreground"
                    title="Priority"
                  >
                    P{row.priority}
                  </span>
                ) : null}
              </div>
              {roleAndOrganization ? (
                <p className="text-xs text-muted-foreground truncate">
                  {roleAndOrganization}
                </p>
              ) : null}
              {row.project_count && row.project_count > 1 ? (
                <p className="text-xs text-muted-foreground mt-1">
                  In {row.project_count} projects
                </p>
              ) : null}
              {row.next_step ? (
                <p className="text-xs mt-2 pt-2 border-t line-clamp-2 break-words">
                  <span className="text-muted-foreground">Next: </span>
                  {row.next_step}
                  {row.next_due ? (
                    <span
                      className={
                        late ? "text-destructive" : "text-muted-foreground"
                      }
                    >
                      {" "}
                      (due {row.next_due})
                    </span>
                  ) : null}
                </p>
              ) : null}
            </CardContent>
          </Card>
        </div>
      )}
    </Draggable>
  );
};
