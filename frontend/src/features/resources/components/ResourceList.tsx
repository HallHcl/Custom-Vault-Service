import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { panelSurface } from "@/lib/panelSurface";
import type { ResourceListItem } from "@/hooks/useResources";
import { ResourceTypeBadge, ResourceTypeIcon } from "./ResourceTypeIcon";

interface Props {
  resources: ResourceListItem[];
  selectedId: string | undefined;
  onSelect: (resource: ResourceListItem) => void;
}

export default function ResourceList({ resources, selectedId, onSelect }: Props) {
  return (
    <ul className="space-y-1">
      {resources.map((resource) => {
        const isDeleted = Boolean(resource.deleted_at);
        return (
          <li key={resource.id}>
            <button
              type="button"
              onClick={() => onSelect(resource)}
              className={cn(
                panelSurface(),
                "flex w-full items-center gap-3 p-3 text-left transition-colors duration-150",
                isDeleted && "text-muted-foreground",
                selectedId === resource.id
                  ? "border-brand bg-surface-hover"
                  : "hover:border-brand hover:bg-surface-hover"
              )}
            >
              <ResourceTypeIcon type={resource.type} size="md" muted={isDeleted} />
              <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
                <span className="truncate text-sm font-medium">{resource.title}</span>
                <div className="flex flex-wrap items-center gap-2">
                  <ResourceTypeBadge type={resource.type} muted={isDeleted} />
                  {resource.category && (
                    <span className="text-xs text-muted-foreground">{resource.category}</span>
                  )}
                  {isDeleted && <Badge variant="neutral">Deleted</Badge>}
                </div>
              </div>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
