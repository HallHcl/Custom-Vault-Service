import { FilterBar } from "@/components/FilterBar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ProjectPicker } from "@/components/ProjectPicker";
import { ResourceTypeCombobox } from "./ResourceTypeCombobox";
import { RotateCcw, Search } from "lucide-react";
import type { DeletedFilter, SortOrder } from "@/hooks/usePagination";

interface Props {
  search: string;
  onSearchChange: (search: string) => void;
  type: string | undefined;
  onTypeChange: (type: string | undefined) => void;
  projectId: string | undefined;
  onProjectIdChange: (projectId: string | undefined) => void;
  sort: string | undefined;
  onSortChange: (sort: string | undefined) => void;
  sortOptions: { value: string; label: string }[];
  order: SortOrder | undefined;
  onOrderChange: (order: SortOrder | undefined) => void;
  deleted?: DeletedFilter;
  onDeletedChange?: (deleted: DeletedFilter) => void;
  hasActiveFilters?: boolean;
  onResetFilters?: () => void;
}

export default function ResourceFilterBar({
  search,
  onSearchChange,
  type,
  onTypeChange,
  projectId,
  onProjectIdChange,
  sort,
  onSortChange,
  sortOptions,
  order,
  onOrderChange,
  hasActiveFilters,
  onResetFilters,
}: Props) {
  return (
    <FilterBar>
      <div className="relative w-56">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          placeholder="Search resources..."
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          className="w-full pl-8"
        />
      </div>

      <ResourceTypeCombobox
        value={type}
        onChange={onTypeChange}
        className="w-44"
      />

      <ProjectPicker
        value={projectId}
        onChange={onProjectIdChange}
        includeAllOption
        allOptionLabel="All projects"
        placeholder="Project"
        className="w-48"
        aria-label="Project"
      />

      <Select value={sort} onValueChange={onSortChange}>
        <SelectTrigger className="w-40" aria-label="Sort by">
          <SelectValue placeholder="Sort by" />
        </SelectTrigger>
        <SelectContent>
          {sortOptions.map((opt) => (
            <SelectItem key={opt.value} value={opt.value}>
              {opt.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select value={order} onValueChange={(v) => onOrderChange(v as SortOrder)}>
        <SelectTrigger className="w-32" aria-label="Sort order">
          <SelectValue placeholder="Order" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="asc">Ascending</SelectItem>
          <SelectItem value="desc">Descending</SelectItem>
        </SelectContent>
      </Select>

      {hasActiveFilters && onResetFilters && (
        <Button
          variant="ghost"
          size="sm"
          onClick={onResetFilters}
          className="text-xs text-muted-foreground hover:text-foreground h-9 px-2 gap-1"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset filters
        </Button>
      )}
    </FilterBar>
  );
}
