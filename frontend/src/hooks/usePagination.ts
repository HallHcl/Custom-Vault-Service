import { useCallback, useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "@/features/auth/useAuth";

export type DeletedFilter = "false" | "true" | "all";
export type SortOrder = "asc" | "desc";

export interface PaginationParams {
  page: number;
  per_page: number;
  sort?: string;
  order?: SortOrder;
  search?: string;
  deleted: DeletedFilter;
}

export interface UsePaginationOptions {
  pageKey?: string;
  filterKeys?: string[];
  initialPage?: number;
  initialPerPage?: number;
  initialSort?: string;
  initialOrder?: SortOrder;
  initialSearch?: string;
  initialDeleted?: DeletedFilter;
}

const MAX_PER_PAGE = 100;
const DEFAULT_PER_PAGE = 20;
const VALID_DELETED: DeletedFilter[] = ["false", "true", "all"];
const VALID_ORDER: SortOrder[] = ["asc", "desc"];

/**
 * Shared page/per_page/sort/order/search/deleted state for list endpoints,
 * synced bidirectionally with the URL query string (via react-router-dom's
 * useSearchParams) so a page refresh or a shared/bookmarked URL reproduces
 * the exact same view. Consumed directly by all 8 list pages (Clients,
 * Projects, Environments, Servers, Resources, People, Schedule, Activity).
 * Malformed/out-of-range URL values (e.g. `page=abc`, `page=9999`,
 * `deleted=bogus`) fall back to this hook's initial options rather than
 * throwing.
 *
 * Pages with their own additional filters (Activity's entity_type/action/
 * etc., Resources' type/project, People's role, Schedule's status) should
 * read/write those through `getParam`/`setParams` below rather than a
 * separate `useSearchParams()` call of their own — react-router's
 * `setSearchParams` closes over the params snapshot from the render it was
 * obtained in, so two independent calls issued in the same event handler
 * (e.g. "change a filter" + "reset the page") would race and the second
 * call would silently clobber the first. Routing every URL write for a page
 * through this single hook instance's `setParams` (one call per
 * interaction, patching multiple keys at once when needed) avoids that.
 */
export function usePagination(options: UsePaginationOptions = {}) {
  const {
    pageKey,
    filterKeys,
    initialPage = 1,
    initialPerPage = DEFAULT_PER_PAGE,
    initialSort,
    initialOrder,
    initialSearch = "",
    initialDeleted = "false",
  } = options;

  const [searchParams, setSearchParams] = useSearchParams();
  const { user, updateFilterPreferences } = useAuth();
  const isHydratedRef = useRef(false);
  const pendingPrefRef = useRef<Record<string, any> | null>(null);

  const page = parsePage(searchParams.get("page"), initialPage);
  const perPage = parsePerPage(searchParams.get("per_page"), initialPerPage);
  const sort = searchParams.get("sort") ?? initialSort ?? undefined;
  const order = parseOrder(searchParams.get("order"), initialOrder);
  const search = searchParams.get("search") ?? initialSearch;
  const deleted = parseDeleted(searchParams.get("deleted"), initialDeleted);

  /**
   * Generic escape hatch: read one URL param outside this hook's own
   * managed keys (page/per_page/sort/order/search/deleted).
   */
  const getParam = useCallback((key: string) => searchParams.get(key), [searchParams]);

  /**
   * Generic escape hatch: patch one or more URL params (including this
   * hook's own keys and/or a page's additional filter keys) in a single
   * atomic navigation. Keys set to `undefined`/`""` are removed from the
   * URL. `resetPage` additionally clears `page` (back to its default) in
   * the same call.
   */
  const setParams = useCallback(
    (patch: Record<string, string | undefined>, opts: { resetPage?: boolean } = {}) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [key, value] of Object.entries(patch)) {
            if (value === undefined || value === "") next.delete(key);
            else next.set(key, value);
          }
          if (opts.resetPage) next.delete("page");
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  // 1. Initial hydration from user preferences in DB if URL doesn't have explicit params
  useEffect(() => {
    if (!pageKey) return;
    if (isHydratedRef.current) return;
    if (!user) return;

    const standardKeys = ["page", "per_page", "sort", "order", "search", "deleted"];
    const allKeysToCheck = [...standardKeys, ...(filterKeys ?? [])];
    const hasExplicitParams = allKeysToCheck.some((k) => searchParams.has(k));

    if (!hasExplicitParams) {
      const saved = user.filter_preferences?.[pageKey];
      if (saved && typeof saved === "object") {
        const patch: Record<string, string | undefined> = {};
        if (saved.search) patch.search = saved.search;
        if (saved.sort && saved.sort !== initialSort) patch.sort = saved.sort;
        if (saved.order && saved.order !== initialOrder) patch.order = saved.order;
        if (saved.deleted && saved.deleted !== initialDeleted) patch.deleted = saved.deleted;
        if (saved.page && Number(saved.page) > 1) patch.page = String(saved.page);

        if (filterKeys) {
          for (const key of filterKeys) {
            if (saved[key] !== undefined && saved[key] !== "all" && saved[key] !== "") {
              patch[key] = String(saved[key]);
            }
          }
        }

        if (Object.keys(patch).length > 0) {
          setParams(patch);
          return;
        }
      }
    }

    isHydratedRef.current = true;
  }, [pageKey, user, searchParams, setParams, initialSort, initialOrder, initialDeleted, filterKeys]);

  // 2. Debounced persistence to backend DB when filters change
  useEffect(() => {
    if (!pageKey || !isHydratedRef.current || !user || !updateFilterPreferences) return;

    const currentPreferences: Record<string, any> = {
      search: search || undefined,
      sort: sort !== initialSort ? sort : undefined,
      order: order !== initialOrder ? order : undefined,
      deleted: deleted !== initialDeleted ? deleted : undefined,
      page: page > 1 ? page : undefined,
    };

    if (filterKeys) {
      for (const key of filterKeys) {
        const val = searchParams.get(key);
        currentPreferences[key] = val && val !== "all" && val !== "" ? val : undefined;
      }
    }

    const saved = user.filter_preferences?.[pageKey] || {};
    let isSame =
      (saved.search || undefined) === currentPreferences.search &&
      (saved.sort || undefined) === currentPreferences.sort &&
      (saved.order || undefined) === currentPreferences.order &&
      (saved.deleted || undefined) === currentPreferences.deleted &&
      (saved.page || undefined) === currentPreferences.page;

    if (filterKeys) {
      for (const key of filterKeys) {
        if ((saved[key] || undefined) !== currentPreferences[key]) {
          isSame = false;
          break;
        }
      }
    }

    if (isSame) return;

    pendingPrefRef.current = currentPreferences;

    const searchChanged = (saved.search || undefined) !== currentPreferences.search;
    const delay = searchChanged ? 300 : 0;

    const timer = setTimeout(() => {
      if (pendingPrefRef.current) {
        try {
          Promise.resolve(updateFilterPreferences(pageKey, pendingPrefRef.current)).catch(() => {});
        } catch {
          // ignore
        }
        pendingPrefRef.current = null;
      }
    }, delay);

    return () => {
      clearTimeout(timer);
      if (pendingPrefRef.current) {
        try {
          Promise.resolve(updateFilterPreferences(pageKey, pendingPrefRef.current)).catch(() => {});
        } catch {
          // ignore
        }
        pendingPrefRef.current = null;
      }
    };
  }, [
    pageKey,
    search,
    sort,
    order,
    deleted,
    page,
    searchParams,
    user,
    updateFilterPreferences,
    initialSort,
    initialOrder,
    initialDeleted,
    filterKeys,
  ]);

  const setPage = useCallback(
    (value: number) => {
      const next = Math.max(1, Math.trunc(value) || 1);
      setParams({ page: next === 1 ? undefined : String(next) });
    },
    [setParams]
  );

  const setPerPage = useCallback(
    (value: number) => {
      const clamped = clampPerPage(value);
      setParams(
        { per_page: clamped === initialPerPage ? undefined : String(clamped) },
        { resetPage: true }
      );
    },
    [setParams, initialPerPage]
  );

  const setSort = useCallback(
    (value: string | undefined) => {
      setParams({ sort: value === initialSort ? undefined : value });
    },
    [setParams, initialSort]
  );

  const setOrder = useCallback(
    (value: SortOrder | undefined) => {
      setParams({ order: value === initialOrder ? undefined : value });
    },
    [setParams, initialOrder]
  );

  const setSearch = useCallback(
    (value: string) => {
      setParams({ search: value === initialSearch ? undefined : value }, { resetPage: true });
    },
    [setParams, initialSearch]
  );

  const setDeleted = useCallback(
    (value: DeletedFilter) => {
      setParams({ deleted: value === initialDeleted ? undefined : value });
    },
    [setParams, initialDeleted]
  );

  const nextPage = useCallback(() => {
    setParams({ page: String(page + 1) });
  }, [setParams, page]);

  const prevPage = useCallback(() => {
    const next = Math.max(1, page - 1);
    setParams({ page: next === 1 ? undefined : String(next) });
  }, [setParams, page]);

  const reset = useCallback(() => {
    setParams({
      page: undefined,
      per_page: undefined,
      sort: undefined,
      order: undefined,
      search: undefined,
      deleted: undefined,
    });
  }, [setParams]);

  const params: PaginationParams = {
    page,
    per_page: perPage,
    ...(sort ? { sort } : {}),
    ...(order ? { order } : {}),
    ...(search ? { search } : {}),
    deleted,
  };

  const hasActiveFilters = Boolean(
    search ||
    (sort && sort !== initialSort) ||
    (order && order !== initialOrder) ||
    (deleted && deleted !== initialDeleted) ||
    page > 1 ||
    (filterKeys &&
      filterKeys.some((k) => {
        const val = searchParams.get(k);
        return val && val !== "all" && val !== "";
      }))
  );

  const resetFilters = useCallback(() => {
    const patch: Record<string, undefined> = {
      page: undefined,
      per_page: undefined,
      sort: undefined,
      order: undefined,
      search: undefined,
      deleted: undefined,
    };
    if (filterKeys) {
      for (const key of filterKeys) {
        patch[key] = undefined;
      }
    }
    setParams(patch);
    if (pageKey && user && updateFilterPreferences) {
      try {
        Promise.resolve(updateFilterPreferences(pageKey, {})).catch(() => {});
      } catch {
        // ignore
      }
    }
  }, [filterKeys, setParams, pageKey, user, updateFilterPreferences]);

  return {
    page,
    perPage,
    sort,
    order,
    search,
    deleted,
    params,
    hasActiveFilters,
    setPage,
    setPerPage,
    setSort,
    setOrder,
    setSearch,
    setDeleted,
    nextPage,
    prevPage,
    reset,
    resetFilters,
    getParam,
    setParams,
  };
}

function clampPerPage(value: number): number {
  return Math.min(Math.max(1, Math.trunc(value)), MAX_PER_PAGE);
}

function parsePage(raw: string | null, fallback: number): number {
  if (raw === null) return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) return fallback;
  return n;
}

function parsePerPage(raw: string | null, fallback: number): number {
  if (raw === null) return clampPerPage(fallback);
  const n = Number(raw);
  if (!Number.isFinite(n)) return clampPerPage(fallback);
  return clampPerPage(n);
}

function parseOrder(raw: string | null, fallback: SortOrder | undefined): SortOrder | undefined {
  if (raw === null) return fallback;
  return (VALID_ORDER as string[]).includes(raw) ? (raw as SortOrder) : fallback;
}

function parseDeleted(raw: string | null, fallback: DeletedFilter): DeletedFilter {
  if (raw === null) return fallback;
  return (VALID_DELETED as string[]).includes(raw) ? (raw as DeletedFilter) : fallback;
}
