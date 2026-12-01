import { useMemo, useState } from "react";
import type { FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  ChevronDown,
  ChevronRight,
  Cpu,
  Layers,
  Plus,
  RotateCcw,
  Search,
  Server as ServerIcon,
  X,
} from "lucide-react";
import { RequireRole } from "@/components/auth/RequireRole";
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
import { EmptyState } from "@/components/state/EmptyState";
import { ErrorState } from "@/components/state/ErrorState";
import { LoadingState } from "@/components/state/LoadingState";
import { apiErrorMessage } from "@/api/errors";
import { toast } from "@/hooks/use-toast";
import {
  useUpdateProjectTechStack,
  type ProjectTechStackItem,
  type ProjectTechStackResponse,
} from "@/hooks/useProjects";
import { cn } from "@/lib/utils";

interface Props {
  projectId: string;
  projectName: string;
  data: ProjectTechStackResponse | undefined;
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  onRetry: () => void;
}

export function ProjectTechStackTab({
  projectId,
  projectName,
  data,
  isLoading,
  isError,
  error,
  onRetry,
}: Props) {
  const navigate = useNavigate();
  const updateTechStack = useUpdateProjectTechStack();

  const [newTechInput, setNewTechInput] = useState("");
  const [search, setSearch] = useState("");
  const [scopeFilter, setScopeFilter] = useState<string>("all");
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(() => new Set());

  const items = useMemo(
    () => (Array.isArray(data?.items) ? data.items : []),
    [data?.items]
  );
  const manualTechStack = useMemo(
    () => (Array.isArray(data?.manual_tech_stack) ? data.manual_tech_stack : []),
    [data?.manual_tech_stack]
  );

  const availableEnvironments = useMemo(() => {
    const envMap = new Map<string, string>();
    for (const item of items) {
      for (const env of item.environments) {
        envMap.set(env.id, env.name);
      }
    }
    return Array.from(envMap.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [items]);

  const counts = useMemo(() => {
    let fromServers = 0;
    let projectLevel = 0;
    for (const item of items) {
      if (item.sources.includes("server")) fromServers++;
      if (item.sources.includes("project")) projectLevel++;
    }
    return { total: items.length, fromServers, projectLevel };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (scopeFilter === "project" && !item.sources.includes("project")) {
        return false;
      }
      if (scopeFilter.startsWith("env:")) {
        const envId = scopeFilter.slice(4);
        if (!item.environments.some((e) => e.id === envId)) {
          return false;
        }
      }
      if (!q) return true;
      if (item.name.toLowerCase().includes(q)) return true;
      if (item.servers.some((s) => s.display_name.toLowerCase().includes(q) || s.hostname.toLowerCase().includes(q))) {
        return true;
      }
      return item.environments.some((e) => e.name.toLowerCase().includes(q));
    });
  }, [items, search, scopeFilter]);

  function toggleExpanded(key: string) {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  async function handleAddTech(e: FormEvent) {
    e.preventDefault();
    const candidates = newTechInput
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (candidates.length === 0) return;

    const existingKeys = new Set(manualTechStack.map((t) => t.toLowerCase()));
    const toAdd: string[] = [];
    for (const c of candidates) {
      const lower = c.toLowerCase();
      if (!existingKeys.has(lower)) {
        existingKeys.add(lower);
        toAdd.push(c);
      }
    }

    if (toAdd.length === 0) {
      toast({
        title: "Already in project tech stack",
        description: "Duplicate entries (ignoring case) were skipped.",
      });
      setNewTechInput("");
      return;
    }

    try {
      await updateTechStack.mutateAsync({
        id: projectId,
        tech_stack: [...manualTechStack, ...toAdd],
      });
      setNewTechInput("");
      toast({
        title: "Tech stack updated",
        description: `Added ${toAdd.join(", ")} to ${projectName}.`,
      });
    } catch (err) {
      toast({
        title: "Couldn't update tech stack",
        description: apiErrorMessage(err),
        variant: "destructive",
      });
    }
  }

  async function handleRemoveManualTech(item: ProjectTechStackItem) {
    const nextManual = manualTechStack.filter((t) => t.toLowerCase() !== item.key);
    try {
      await updateTechStack.mutateAsync({
        id: projectId,
        tech_stack: nextManual,
      });
      toast({
        title: "Removed from project tech stack",
        description: item.server_count > 0
          ? `"${item.name}" was removed from manual project tags (still aggregated from ${item.server_count} server(s)).`
          : `Removed "${item.name}" from ${projectName}.`,
      });
    } catch (err) {
      toast({
        title: "Couldn't remove tech stack item",
        description: apiErrorMessage(err),
        variant: "destructive",
      });
    }
  }

  const hasFilters = Boolean(search.trim()) || scopeFilter !== "all";

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-base font-semibold">Tech Stack</h2>
          <p className="text-xs text-muted-foreground">
            Auto-aggregated from active servers across environments, plus project-level entries for{" "}
            {projectName}
          </p>
        </div>

        <RequireRole roles={["admin", "member"]}>
          <form onSubmit={handleAddTech} className="flex w-full sm:w-auto items-center gap-2">
            <Input
              value={newTechInput}
              onChange={(e) => setNewTechInput(e.target.value)}
              placeholder="Add tech (e.g. Cloudflare, S3)..."
              aria-label="Add project tech stack"
              className="h-9 sm:w-64"
              disabled={updateTechStack.isPending}
            />
            <Button
              type="submit"
              size="sm"
              className="gap-1.5 shrink-0"
              disabled={updateTechStack.isPending || !newTechInput.trim()}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add
            </Button>
          </form>
        </RequireRole>
      </div>

      {!isLoading && !isError && items.length > 0 && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-panel border border-border bg-card/50 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-56">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search tech or server..."
                aria-label="Search tech stack"
                className="h-9 w-full pl-8"
              />
            </div>

            <Select value={scopeFilter} onValueChange={setScopeFilter}>
              <SelectTrigger className="h-9 w-full sm:w-48" aria-label="Filter by source or environment">
                <SelectValue placeholder="All sources" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All sources ({counts.total})</SelectItem>
                <SelectItem value="project">Project-level ({counts.projectLevel})</SelectItem>
                {availableEnvironments.map((env) => (
                  <SelectItem key={env.id} value={`env:${env.id}`}>
                    Env: {env.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {hasFilters && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-9 px-2 text-xs text-muted-foreground hover:text-foreground gap-1"
                onClick={() => {
                  setSearch("");
                  setScopeFilter("all");
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset
              </Button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <Badge variant="outline" className="font-normal">
              {counts.total} total
            </Badge>
            <Badge variant="secondary" className="font-normal">
              {counts.fromServers} from servers
            </Badge>
            <Badge variant="secondary" className="font-normal">
              {counts.projectLevel} project-level
            </Badge>
          </div>
        </div>
      )}

      {isLoading ? (
        <LoadingState message="Loading project tech stack..." />
      ) : isError ? (
        <ErrorState error={error} onRetry={onRetry} />
      ) : items.length === 0 ? (
        <EmptyState
          title="No tech stack recorded yet"
          message="Technologies added to servers in this project's environments will appear here automatically, or you can add project-level tools above."
        />
      ) : filteredItems.length === 0 ? (
        <EmptyState
          title="No matching technologies"
          message="Try adjusting your search or environment filter."
        />
      ) : (
        <div
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
          data-testid="project-tech-stack-grid"
        >
          {filteredItems.map((item) => {
            const isManual = item.sources.includes("project");
            const hasServers = item.servers.length > 0;
            const isExpanded = expandedKeys.has(item.key);

            return (
              <div
                key={item.key}
                className={cn(
                  "flex flex-col rounded-xl border border-border bg-card text-card-foreground transition-colors",
                  hasServers && "hover:border-primary/40"
                )}
              >
                <div
                  role={hasServers ? "button" : undefined}
                  tabIndex={hasServers ? 0 : undefined}
                  aria-expanded={hasServers ? isExpanded : undefined}
                  onClick={() => {
                    if (hasServers) toggleExpanded(item.key);
                  }}
                  onKeyDown={(e) => {
                    if (hasServers && (e.key === "Enter" || e.key === " ")) {
                      e.preventDefault();
                      toggleExpanded(item.key);
                    }
                  }}
                  className={cn(
                    "flex flex-col gap-3 p-4",
                    hasServers && "cursor-pointer select-none"
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        aria-hidden="true"
                        className={cn(
                          "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-control border",
                          hasServers
                            ? "bg-brand/10 border-brand/25 text-brand"
                            : "bg-indigo-500/10 border-indigo-500/25 text-indigo-600 dark:text-indigo-400"
                        )}
                      >
                        {hasServers ? <Cpu className="h-4 w-4" /> : <Layers className="h-4 w-4" />}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate font-semibold text-sm text-foreground">
                            {item.name}
                          </span>
                          {hasServers && (
                            <span className="text-muted-foreground" aria-hidden="true">
                              {isExpanded ? (
                                <ChevronDown className="h-3.5 w-3.5" />
                              ) : (
                                <ChevronRight className="h-3.5 w-3.5" />
                              )}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                          {hasServers ? (
                            <span className="inline-flex items-center gap-1">
                              <ServerIcon className="h-3 w-3" aria-hidden="true" />
                              {item.server_count}{" "}
                              {item.server_count === 1 ? "server" : "servers"}
                            </span>
                          ) : (
                            <span>Project-level</span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {isManual && (
                        <Badge
                          variant="outline"
                          className="text-[10px] px-1.5 py-0 h-5 bg-indigo-500/10 border-indigo-500/25 text-indigo-700 dark:text-indigo-300"
                        >
                          Project
                        </Badge>
                      )}
                      {isManual && (
                        <RequireRole roles={["admin", "member"]}>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label={`Remove ${item.name} from project tech stack`}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleRemoveManualTech(item);
                            }}
                            disabled={updateTechStack.isPending}
                            className="h-6 w-6 p-0 text-muted-foreground hover:text-destructive"
                          >
                            <X className="h-3.5 w-3.5" />
                          </Button>
                        </RequireRole>
                      )}
                    </div>
                  </div>

                  {item.environments.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {item.environments.map((env) => (
                        <Badge
                          key={env.id}
                          variant="secondary"
                          className="text-[10px] px-1.5 py-0 h-5 font-normal capitalize"
                        >
                          {env.name}
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>

                {hasServers && isExpanded && (
                  <div className="border-t border-border/60 bg-muted/20 px-4 py-2.5 space-y-1.5">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                      Used on servers
                    </p>
                    <ul className="space-y-1">
                      {item.servers.map((srv) => (
                        <li key={srv.id}>
                          <button
                            type="button"
                            onClick={() => navigate(`/servers/${srv.id}`)}
                            className="flex w-full items-center justify-between gap-2 rounded-control px-2 py-1 text-left text-xs hover:bg-muted/70 transition-colors"
                          >
                            <span className="min-w-0 truncate font-medium text-foreground">
                              {srv.display_name}
                              <span className="ml-1.5 font-normal text-muted-foreground">
                                ({srv.hostname})
                              </span>
                            </span>
                            <Badge
                              variant="outline"
                              className="shrink-0 text-[10px] px-1.5 py-0 h-4 capitalize"
                            >
                              {srv.environment_name}
                            </Badge>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default ProjectTechStackTab;
