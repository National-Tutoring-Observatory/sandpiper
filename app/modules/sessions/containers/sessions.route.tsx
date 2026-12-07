import type { FiltersValues } from "@/components/ui/filters";
import type {
  SelectActionChange,
  SelectActionClose,
} from "@/components/ui/selectAll";
import find from "lodash/find";
import { useState } from "react";
import {
  data,
  redirect,
  useLoaderData,
  useRevalidator,
  useSearchParams,
} from "react-router";
import { toast } from "sonner";
import { useSearchQueryParams } from "~/modules/app/hooks/useSearchQueryParams";
import requireAuth from "~/modules/authentication/helpers/requireAuth";
import useCache from "~/modules/cache/hooks/useCache";
import addDialog from "~/modules/dialogs/addDialog";
import ProjectAuthorization from "~/modules/projects/authorization";
import { ProjectService } from "~/modules/projects/project";
import ViewSessionContainer from "~/modules/sessions/containers/viewSessionContainer";
import type { Session } from "~/modules/sessions/sessions.types";
import { TagService } from "~/modules/tags/tag";
import Sessions from "../components/sessions";
import getSessionsFilters from "../helpers/getSessionsFilters";
import createSessionsFromFiles from "../services/createSessionsFromFiles.server";
import tagSessions from "../services/tagSessions.server";
import type { Route } from "./+types/sessions.route";

export async function loader({ request, params }: Route.LoaderArgs) {
  const user = await requireAuth({ request });

  const project = await ProjectService.findOne({
    _id: params.projectId,
    team: params.teamId,
  });
  if (!project) {
    return redirect("/");
  }

  if (!ProjectAuthorization.canView(user, project)) {
    return redirect("/");
  }

  const tags = await TagService.find({
    match: { team: params.teamId },
  });

  return { project, tags };
}

export async function action({ request, params }: Route.ActionArgs) {
  const user = await requireAuth({ request });

  const project = await ProjectService.findOne({
    _id: params.projectId,
    team: params.teamId,
  });
  if (!project || !ProjectAuthorization.canView(user, project)) {
    return redirect("/");
  }

  const { intent, payload = {} } = await request.json();

  switch (intent) {
    case "RE_RUN": {
      await createSessionsFromFiles({
        projectId: params.projectId,
        shouldCreateSessionModels: false,
      });

      return await ProjectService.updateById(params.projectId, {
        isConvertingFiles: true,
      });
    }
    case "TAG_SESSIONS": {
      const result = await tagSessions({
        projectId: params.projectId,
        teamId: params.teamId,
        sessions: payload.sessions,
        tags: payload.tags,
      });
      if (!result.success) {
        return data({ errors: result.errors }, { status: 400 });
      }
      return {};
    }
    default:
      return {};
  }
}

export default function ProjectSessionsRoute() {
  const { project, tags } = useLoaderData<typeof loader>();
  const [searchParams] = useSearchParams();
  const { revalidate } = useRevalidator();

  const {
    searchValue,
    setSearchValue,
    currentPage,
    setCurrentPage,
    sortValue,
    setSortValue,
    filtersValues,
    setFiltersValues,
    isSyncing,
  } = useSearchQueryParams({
    searchValue: "",
    currentPage: 1,
    sortValue: "name",
    filters: {
      tags: [],
    },
  });

  const tagFilters = filtersValues.tags;
  const sessions = useCache({
    api: `/api/projects/${project._id}/sessions`,
    query: {
      currentPage,
      searchValue: searchParams.get("searchValue") || undefined,
      sort: sortValue || undefined,
      tags:
        Array.isArray(tagFilters) && tagFilters.length > 0
          ? tagFilters.join(",")
          : undefined,
    },
  });

  const [selectedItems, setSelectedItems] = useState<string[]>([]);

  const [selectActionsValues, setSelectActionsValues] = useState<{
    tag: string[];
  }>({ tag: [] });

  const onSelectChanged = (selectedItems: string[]) => {
    setSelectedItems(selectedItems);
  };

  const onSelectActionChanged = ({ action, value }: SelectActionChange) => {
    if (action === "tag") {
      setSelectActionsValues((current) => ({
        ...current,
        tag: current.tag.includes(value)
          ? current.tag.filter((id) => id !== value)
          : [...current.tag, value],
      }));
    }
  };

  const onSelectActionClosed = ({ action, value }: SelectActionClose) => {
    if (action === "tag") {
      sessions.mutate(
        {
          api: `/api/projects/${project._id}/sessions/tags`,
          method: "POST",
          data: { sessions: selectedItems, tags: value },
        },
        {
          onError: (error) => {
            toast.error(error.message || "Failed to tag sessions");
          },
        },
      );
      setSelectActionsValues((current) => ({
        ...current,
        tag: [],
      }));
      setSelectedItems([]);
    }
  };

  const onSessionClicked = (session: Session) => {
    addDialog(<ViewSessionContainer session={session} />);
  };

  const onReRunClicked = () => {
    sessions.mutate(
      {
        api: `/api/projects/${project._id}/sessions/re-run`,
        method: "POST",
      },
      {
        onSuccess: () => revalidate(),
        onError: (error) => {
          toast.error(error.message || "Failed to re-run sessions");
        },
      },
    );
  };

  const onActionClicked = (action: string) => {
    if (action === "RE_RUN") {
      onReRunClicked();
    }
  };

  const onItemClicked = (id: string) => {
    const session = find(sessions.data as Session[], { _id: id });
    if (!session) return null;
    if (session.hasConverted) {
      onSessionClicked(session);
    }
  };

  const onSearchValueChanged = (searchValue: string) => {
    setSearchValue(searchValue);
  };

  const onPaginationChanged = (currentPage: number) => {
    setCurrentPage(currentPage);
  };

  const onFiltersValueChanged = (filterValue: FiltersValues) => {
    setFiltersValues({ ...filtersValues, ...filterValue });
  };

  const onSortValueChanged = (sortValue: string) => {
    setSortValue(sortValue);
  };

  return (
    <Sessions
      project={project}
      sessions={sessions.data ?? []}
      sessionsFilters={getSessionsFilters(tags)}
      selectedItems={selectedItems}
      selectActionsValues={selectActionsValues}
      searchValue={searchValue}
      currentPage={currentPage}
      totalPages={sessions.totalPages ?? 1}
      filtersValues={filtersValues}
      sortValue={sortValue}
      isSyncing={isSyncing || sessions.isFetching}
      onActionClicked={onActionClicked}
      onSelectChanged={onSelectChanged}
      onSelectActionChanged={onSelectActionChanged}
      onSelectActionClosed={onSelectActionClosed}
      onItemClicked={onItemClicked}
      onSearchValueChanged={onSearchValueChanged}
      onPaginationChanged={onPaginationChanged}
      onFiltersValueChanged={onFiltersValueChanged}
      onSortValueChanged={onSortValueChanged}
    />
  );
}
