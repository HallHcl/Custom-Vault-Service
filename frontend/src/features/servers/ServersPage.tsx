import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { FileSpreadsheet, RotateCcw, ShieldCheck } from "lucide-react";
import { RequireRole } from "@/components/auth/RequireRole";
import { CopyButton } from "@/components/CopyButton";
import { RowActions } from "@/components/RowActions";
import { useHasRole } from "@/hooks/useHasRole";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { FilterBar } from "@/components/FilterBar";
import { PaginationControls } from "@/components/PaginationControls";
import { Toolbar } from "@/components/Toolbar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState } from "@/components/state/EmptyState";
import { ErrorState } from "@/components/state/ErrorState";
import { LoadingState } from "@/components/state/LoadingState";
import { PageHeader } from "@/components/layout/PageHeader";
import { HOME_SEGMENT, useBreadcrumbs } from "@/components/layout/BreadcrumbsContext";
import { apiErrorMessage } from "@/api/errors";
import { InitialsAvatar } from "@/components/ui/initials-avatar";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import { useEnvironments } from "@/hooks/useEnvironments";
import { useProjects } from "@/hooks/useProjects";
import {
  useDeleteServer,
  useRestoreServer,
  useServers,
  type Server,
  type ServerSort,
} from "@/hooks/useServers";
import { usePagination, type DeletedFilter, type SortOrder } from "@/hooks/usePagination";
import {
  ACCESS_METHOD_LABELS,
  SERVICE_TYPE_LABELS,
  accessTargetOf,
  getAccessCopyValue,
  recordServerAccess,
} from "./serverDisplay";

const SORT_OPTIONS: { value: ServerSort; label: string }[] = [
  { value: "display_name", label: "Display name" },
  { value: "created_at", label: "Created" },
  { value: "updated_at", label: "Updated" },
];

export default function ServersPage() {
  useBreadcrumbs([HOME_SEGMENT, { label: "Servers" }]);
  const navigate = useNavigate();
  const canEdit = useHasRole(["admin", "member"]);
  const canDelete = useHasRole(["admin"]);
  const pagination = usePagination({
    pageKey: "servers",
    filterKeys: ["project_id", "environment_id", "service_type"],
    initialSort: "display_name",
    initialOrder: "asc",
  });
  const selectedProjectId = pagination.getParam("project_id") || "all";
  const selectedEnvironmentId = pagination.getParam("environment_id") || "all";
  const selectedServiceType = pagination.getParam("service_type") || "all";

  const { data: environments = [] } = useEnvironments();
  const environmentById = new Map(environments.map((e) => [e.id, e]));
  const { data: projects = [] } = useProjects();
  const projectNameById = new Map(projects.map((p) => [p.id, p.name]));

  const filteredEnvironments =
    selectedProjectId !== "all"
      ? environments.filter((e) => e.project_id === selectedProjectId)
      : environments;

  function handleProjectChange(val: string) {
    const nextProjectId = val && val !== "all" ? val : undefined;
    const currentEnv =
      selectedEnvironmentId !== "all" ? environmentById.get(selectedEnvironmentId) : undefined;
    const keepEnv =
      !nextProjectId || (currentEnv && currentEnv.project_id === nextProjectId);

    pagination.setParams(
      {
        project_id: nextProjectId,
        environment_id: keepEnv ? pagination.getParam("environment_id") || undefined : undefined,
      },
      { resetPage: true }
    );
  }

  function handleEnvironmentChange(val: string) {
    pagination.setParams(
      { environment_id: val && val !== "all" ? val : undefined },
      { resetPage: true }
    );
  }

  function handleServiceTypeChange(val: string) {
    pagination.setParams(
      { service_type: val && val !== "all" ? val : undefined },
      { resetPage: true }
    );
  }

  const {
    data: servers = [],
    pagination: pageInfo,
    isLoading,
    isError,
    error,
    refetch,
  } = useServers(undefined, {
    ...pagination.params,
    project_id: selectedProjectId !== "all" ? selectedProjectId : undefined,
    environment_id: selectedEnvironmentId !== "all" ? selectedEnvironmentId : undefined,
    service_type: selectedServiceType !== "all" ? selectedServiceType : undefined,
  });

  const totalPages = pageInfo?.total_pages ?? 1;

  const [deletingServer, setDeletingServer] = useState<Server | undefined>(undefined);
  const [restoringServer, setRestoringServer] = useState<Server | undefined>(undefined);

  const deleteServer = useDeleteServer();
  const restoreServer = useRestoreServer();

  function openCreateForm() {
    navigate("/servers/new");
  }

  function openImportPage() {
    navigate("/servers/import");
  }

  function openEditForm(server: Server) {
    navigate(`/servers/${server.id}/edit`);
  }

  function confirmDelete() {
    if (!deletingServer) return;
    deleteServer.mutate(deletingServer.id, {
      onSuccess: () => toast({ title: "Server deleted" }),
      onError: (err) => {
        toast({
          title: "Couldn't delete server",
          description: apiErrorMessage(err),
          variant: "destructive",
        });
      },
    });
  }

  function confirmRestore() {
    if (!restoringServer) return;
    restoreServer.mutate(restoringServer.id, {
      onSuccess: () => toast({ title: "Server restored" }),
      onError: (err) => {
        toast({
          title: "Couldn't restore server",
          description: apiErrorMessage(err),
          variant: "destructive",
        });
      },
    });
  }

  const hasActiveSearchOrFilters = Boolean(
    pagination.search ||
      selectedProjectId !== "all" ||
      selectedEnvironmentId !== "all" ||
      selectedServiceType !== "all"
  );

  return (
    <div className="space-y-6">
      <PageHeader title="Servers" />

      <Toolbar>
        <FilterBar>
          <Input
            placeholder="Search servers..."
            value={pagination.search}
            onChange={(e) => pagination.setSearch(e.target.value)}
            className="w-64"
          />
          <Select value={selectedProjectId} onValueChange={handleProjectChange}>
            <SelectTrigger className="w-44" aria-label="Filter by project">
              <SelectValue placeholder="All Projects" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Projects</SelectItem>
              {projects.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={selectedEnvironmentId} onValueChange={handleEnvironmentChange}>
            <SelectTrigger className="w-44" aria-label="Filter by environment">
              <SelectValue placeholder="All Environments" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Environments</SelectItem>
              {filteredEnvironments.map((env) => {
                const projName = projectNameById.get(env.project_id);
                const label =
                  selectedProjectId === "all" && projName
                    ? `${projName} / ${env.name}`
                    : env.name;
                return (
                  <SelectItem key={env.id} value={env.id}>
                    {label}
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>
          <Select value={selectedServiceType} onValueChange={handleServiceTypeChange}>
            <SelectTrigger className="w-40" aria-label="Filter by service type">
              <SelectValue placeholder="All Types" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Types</SelectItem>
              {Object.entries(SERVICE_TYPE_LABELS).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={pagination.sort} onValueChange={pagination.setSort}>
            <SelectTrigger className="w-40" aria-label="Sort by">
              <SelectValue placeholder="Sort by" />
            </SelectTrigger>
            <SelectContent>
              {SORT_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={pagination.order}
            onValueChange={(v) => pagination.setOrder(v as SortOrder)}
          >
            <SelectTrigger className="w-32" aria-label="Sort order">
              <SelectValue placeholder="Order" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="asc">Ascending</SelectItem>
              <SelectItem value="desc">Descending</SelectItem>
            </SelectContent>
          </Select>
          <Select
            value={pagination.deleted}
            onValueChange={(v) => pagination.setDeleted(v as DeletedFilter)}
          >
            <SelectTrigger className="w-36" aria-label="Record status filter">
              <SelectValue placeholder="Record status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="false">Active</SelectItem>
              <SelectItem value="true">Deleted</SelectItem>
              <SelectItem value="all">All</SelectItem>
            </SelectContent>
          </Select>
          {pagination.hasActiveFilters && (
            <Button
              variant="ghost"
              size="sm"
              onClick={pagination.resetFilters}
              className="text-xs text-muted-foreground hover:text-foreground h-9 px-2 gap-1"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset filters
            </Button>
          )}
        </FilterBar>

        <RequireRole roles={["admin", "member"]}>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              onClick={openImportPage}
              className="flex items-center gap-1.5"
            >
              <FileSpreadsheet className="h-4 w-4" />
              Import from Excel
            </Button>
            <Button onClick={openCreateForm}>New server</Button>
          </div>
        </RequireRole>
      </Toolbar>

      {isLoading ? (
        <LoadingState message="Loading servers..." />
      ) : isError ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : servers.length === 0 ? (
        <EmptyState
          title="No servers found"
          message={
            hasActiveSearchOrFilters
              ? "Try a different search term or filter."
              : "No servers have been added yet."
          }
        />
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Display name</TableHead>
                <TableHead>Environment</TableHead>
                <TableHead>Connection</TableHead>
                <TableHead>Updated</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {servers.map((server) => {
                const isDeleted = Boolean(server.deleted_at);
                const environment = environmentById.get(server.environment_id);
                const target = accessTargetOf(server);
                const accessCopy = getAccessCopyValue(server);

                const goToDetail = () => navigate(`/servers/${server.id}`);
                return (
                  <TableRow
                    key={server.id}
                    className={cn(
                      "group cursor-pointer",
                      isDeleted && "[&_td]:text-muted-foreground"
                    )}
                    role="button"
                    tabIndex={0}
                    aria-label={`View ${server.display_name}`}
                    onClick={goToDetail}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        goToDetail();
                      }
                    }}
                  >
                    <TableCell className="font-medium">
                      <div className="flex items-center gap-2">
                        <InitialsAvatar name={server.display_name} />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span>{server.display_name}</span>
                            {isDeleted && <Badge variant="neutral">Deleted</Badge>}
                          </div>
                          {server.hostname !== server.display_name && (
                            <p className="text-xs font-normal text-muted-foreground">
                              {server.hostname}
                            </p>
                          )}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      <div className="flex items-center gap-1.5">
                        <span className="text-foreground">
                          {environment
                            ? `${projectNameById.get(environment.project_id) ?? "—"} / ${environment.name}`
                            : "—"}
                        </span>
                        {environment?.vpn_resource_id && (
                          <span title="Requires VPN connection">
                            <ShieldCheck
                              className="h-3.5 w-3.5 text-muted-foreground"
                              aria-label="Requires VPN connection"
                            />
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {server.service_type
                          ? (SERVICE_TYPE_LABELS[server.service_type] ?? server.service_type)
                          : "—"}
                      </p>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {target ? (
                        <div
                          className="inline-flex items-center gap-1.5"
                          onClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => e.stopPropagation()}
                        >
                          {server.access_method && (
                            <Badge variant="outline" className="shrink-0">
                              {ACCESS_METHOD_LABELS[server.access_method] ?? server.access_method}
                            </Badge>
                          )}
                          <span className="font-mono text-xs text-foreground">{target}</span>
                          <CopyButton
                            value={accessCopy.value}
                            label={accessCopy.label}
                            onCopy={() => {
                              recordServerAccess(server.id, accessCopy.actionType);
                              if (accessCopy.isCommand) {
                                toast({
                                  title: `${accessCopy.label} copied`,
                                  description: accessCopy.value,
                                });
                              }
                            }}
                          />
                        </div>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground tabular-nums">
                      {new Date(server.updated_at).toLocaleDateString()}
                    </TableCell>
                    <TableCell
                      className="text-right"
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => e.stopPropagation()}
                    >
                      <div
                        className={cn(
                          "inline-flex transition-opacity",
                          !isDeleted && "opacity-60",
                          "group-hover:opacity-100",
                          "group-focus-within:opacity-100"
                        )}
                      >
                        {isDeleted ? (
                          <RequireRole roles={["admin"]}>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setRestoringServer(server)}
                            >
                              Restore
                            </Button>
                          </RequireRole>
                        ) : (
                          <RowActions
                            onEdit={canEdit ? () => openEditForm(server) : undefined}
                            onDelete={canDelete ? () => setDeletingServer(server) : undefined}
                          />
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>

          <PaginationControls
            page={pagination.page}
            totalPages={totalPages}
            perPage={pagination.perPage}
            onPrevPage={pagination.prevPage}
            onNextPage={pagination.nextPage}
            onPerPageChange={pagination.setPerPage}
          />
        </>
      )}

      <ConfirmDialog
        open={Boolean(deletingServer)}
        onOpenChange={(open) => {
          if (!open) setDeletingServer(undefined);
        }}
        title="Delete this server?"
        description={
          deletingServer
            ? `"${deletingServer.display_name}" will be hidden from the active server list. This also permanently removes (hard-deletes) its stored credential references — that part cannot be undone, even if you restore the server afterward.`
            : ""
        }
        confirmLabel="Delete"
        variant="destructive"
        onConfirm={confirmDelete}
      />

      <ConfirmDialog
        open={Boolean(restoringServer)}
        onOpenChange={(open) => {
          if (!open) setRestoringServer(undefined);
        }}
        title="Restore this server?"
        description={
          restoringServer
            ? `"${restoringServer.display_name}" will become active again. However, any credential references it had before deletion will NOT come back — restoring a server does not restore its deleted credential references.`
            : ""
        }
        confirmLabel="Restore"
        onConfirm={confirmRestore}
      />
    </div>
  );
}
