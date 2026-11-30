import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { format } from "date-fns";
import { RotateCcw } from "lucide-react";
import { RequireRole } from "@/components/auth/RequireRole";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { FilterBar } from "@/components/FilterBar";
import { PaginationControls } from "@/components/PaginationControls";
import { Toolbar } from "@/components/Toolbar";
import { Button } from "@/components/ui/button";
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
import { PageHeader } from "@/components/layout/PageHeader";
import { HOME_SEGMENT, useBreadcrumbs } from "@/components/layout/BreadcrumbsContext";
import { apiErrorMessage } from "@/api/errors";
import { toast } from "@/hooks/use-toast";
import { usePagination, type DeletedFilter, type SortOrder } from "@/hooks/usePagination";
import {
  parseScheduledDate,
  useDeleteSchedule,
  useRestoreSchedule,
  useSchedules,
  type ScheduleSort,
} from "@/hooks/useSchedules";
import { usePeople } from "@/hooks/usePeople";
import { useProjects } from "@/hooks/useProjects";
import type { Schedule } from "@/types";
import ScheduleCalendar from "./components/ScheduleCalendar";
import ScheduleDetailDialog from "./components/ScheduleDetailDialog";
import ScheduleList from "./components/ScheduleList";

const SORT_OPTIONS: { value: ScheduleSort; label: string }[] = [
  { value: "scheduled_date", label: "Scheduled date" },
  { value: "created_at", label: "Created" },
  { value: "updated_at", label: "Updated" },
];

export default function SchedulePage() {
  useBreadcrumbs([HOME_SEGMENT, { label: "Schedule" }]);
  const pagination = usePagination({
    pageKey: "schedule",
    filterKeys: ["status", "date"],
    initialSort: "scheduled_date",
    initialOrder: "asc",
  });
  // URL-synced the same way as pagination's own fields (see usePagination.ts)
  // rather than local useState, so a refresh/shared URL reproduces the same
  // status filter and calendar-day selection. Matches pre-migration behavior
  // exactly: neither one resets the page on change. A malformed `date` value
  // in the URL (unparseable as yyyy-MM-dd) falls back to "no day selected"
  // rather than crashing.
  const status = pagination.getParam("status") ?? "all";
  const selectedDate = parseDateParam(pagination.getParam("date"));

  function setStatus(value: string) {
    pagination.setParams({ status: value === "all" ? undefined : value });
  }

  function setSelectedDate(value: Date | undefined) {
    pagination.setParams({ date: value ? format(value, "yyyy-MM-dd") : undefined });
  }

  const navigate = useNavigate();

  const [deleteTarget, setDeleteTarget] = useState<Schedule | undefined>(undefined);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [selectedSchedule, setSelectedSchedule] = useState<Schedule | undefined>(undefined);
  const [detailOpen, setDetailOpen] = useState(false);

  const { data: projects = [] } = useProjects();
  const { data: people = [] } = usePeople();

  function handleSelect(schedule: Schedule) {
    setSelectedSchedule(schedule);
    setDetailOpen(true);
  }

  const {
    data: schedules = [],
    pagination: pageInfo,
    isLoading,
    isError,
    error,
    refetch,
  } = useSchedules({
    status: status === "all" ? undefined : status,
    page: pagination.page,
    per_page: pagination.perPage,
    sort: pagination.sort as ScheduleSort | undefined,
    order: pagination.order,
    deleted: pagination.deleted,
  });

  const totalPages = pageInfo?.total_pages ?? 1;

  const deleteSchedule = useDeleteSchedule();
  const restoreSchedule = useRestoreSchedule();

  // Calendar day selection filters client-side over whatever page is
  // currently loaded. GET /schedules has no date-equality filter (only
  // from/to bounds — see useSchedules.ts's ScheduleFilters), so a schedule
  // that falls on the selected day but sits on a different page won't show
  // here. This is an accepted limitation, not something being engineered
  // around: per_page defaults to 20 and typical schedule volumes are small,
  // so building cross-page aggregation for a single calendar click isn't
  // worth the complexity it would add.
  const visibleSchedules = selectedDate
    ? schedules.filter(
        (s) => s.scheduled_date.slice(0, 10) === format(selectedDate, "yyyy-MM-dd")
      )
    : schedules;

  function openCreateForm() {
    navigate("/schedule/new");
  }

  function openEditForm(schedule: Schedule) {
    navigate(`/schedule/${schedule.id}/edit`);
  }

  function openDeleteConfirm(schedule: Schedule) {
    setDeleteTarget(schedule);
    setDeleteConfirmOpen(true);
  }

  function handleDelete() {
    if (!deleteTarget) return;
    deleteSchedule.mutate(deleteTarget.id, {
      onSuccess: () => toast({ title: "Schedule deleted" }),
      onError: (err) => {
        toast({
          title: "Couldn't delete schedule",
          description: apiErrorMessage(err),
          variant: "destructive",
        });
      },
    });
  }

  // Restore's 409 ("Schedule is not deleted") is a business-rule conflict,
  // not a stale-write conflict — surfaced as a plain error toast, never
  // routed through useConflictResolution/ConflictState. Schedule is a leaf
  // entity (no table references schedule_id as a foreign key — verified
  // against every migration), so restoring one has no cascade and no
  // data-loss risk: a direct action, matching Clients'/People's/Resources'
  // restore convention, not a ConfirmDialog.
  function handleRestore(schedule: Schedule) {
    restoreSchedule.mutate(schedule.id, {
      onSuccess: () => toast({ title: "Schedule restored" }),
      onError: (err) => {
        toast({
          title: "Couldn't restore schedule",
          description: apiErrorMessage(err),
          variant: "destructive",
        });
      },
    });
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Schedule" />

      <div className="grid gap-6 lg:grid-cols-[auto_1fr]">
        <ScheduleCalendar
          schedules={schedules}
          selected={selectedDate}
          onSelect={setSelectedDate}
        />

        <div className="min-w-0 space-y-4">
          {/* Unified toolbar: filters and the primary action share one
              visually-bounded surface instead of floating as separate
              elements (Phase A UX pattern, piloted on Clients). It sits in
              the list column rather than spanning the grid, so it stays
              aligned with the list it filters and not with the calendar. */}
          <Toolbar>
            <FilterBar>
              <Select value={status} onValueChange={setStatus}>
                <SelectTrigger className="w-40" aria-label="Schedule status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All statuses</SelectItem>
                  <SelectItem value="pending">Pending</SelectItem>
                  <SelectItem value="in_progress">In progress</SelectItem>
                  <SelectItem value="done">Done</SelectItem>
                  <SelectItem value="cancelled">Cancelled</SelectItem>
                </SelectContent>
              </Select>

              <Select value={pagination.sort} onValueChange={pagination.setSort}>
                <SelectTrigger className="w-44" aria-label="Sort by">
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
                <SelectTrigger className="w-40" aria-label="Record status filter">
                  <SelectValue placeholder="Record status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="false">Active</SelectItem>
                  <SelectItem value="true">Deleted</SelectItem>
                  <SelectItem value="all">All</SelectItem>
                </SelectContent>
              </Select>

              {selectedDate && (
                <Button variant="ghost" size="sm" onClick={() => setSelectedDate(undefined)}>
                  Clear date filter
                </Button>
              )}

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

            {/* ml-auto keeps the action right-aligned even when it wraps onto
                its own flex line, which it does here but not on the
                full-width modules: the calendar column leaves the list column
                too narrow to fit four filters plus the button on one row, and
                justify-between alone would left-align a lone wrapped item. */}
            <RequireRole roles={["admin", "member"]}>
              <Button className="ml-auto" onClick={openCreateForm}>
                New schedule
              </Button>
            </RequireRole>
          </Toolbar>

          {isLoading ? (
            <LoadingState message="Loading schedules..." />
          ) : isError ? (
            <ErrorState error={error} onRetry={() => refetch()} />
          ) : visibleSchedules.length === 0 ? (
            <EmptyState
              title="No schedules found"
              message={
                selectedDate
                  ? "No schedules on this date within the currently loaded page."
                  : "No schedules match the current filters."
              }
            />
          ) : (
            <>
              <ScheduleList
                schedules={visibleSchedules}
                projects={projects}
                people={people}
                onSelect={handleSelect}
                onEdit={openEditForm}
                onDelete={openDeleteConfirm}
                onRestore={handleRestore}
              />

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
        </div>
      </div>


      <ConfirmDialog
        open={deleteConfirmOpen}
        onOpenChange={setDeleteConfirmOpen}
        title="Delete this schedule?"
        description={
          deleteTarget
            ? `"${deleteTarget.title}" will be hidden from the active schedule list. Schedule is a leaf record — nothing else in the system references it, so nothing else is affected. You can restore it at any time.`
            : ""
        }
        confirmLabel="Delete"
        variant="destructive"
        onConfirm={handleDelete}
      />

      <ScheduleDetailDialog
        schedule={selectedSchedule}
        open={detailOpen}
        onOpenChange={setDetailOpen}
        onEdit={openEditForm}
      />
    </div>
  );
}

function parseDateParam(raw: string | null): Date | undefined {
  if (!raw) return undefined;
  const parsed = parseScheduledDate(raw);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}
