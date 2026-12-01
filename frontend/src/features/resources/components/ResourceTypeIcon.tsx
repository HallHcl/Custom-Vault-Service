import type { LucideIcon } from "lucide-react";
import {
  Activity,
  BookOpen,
  Boxes,
  ClipboardCheck,
  Container,
  FileSpreadsheet,
  FileText,
  KeyRound,
  Link2,
  MessageCircleQuestion,
  Network,
  ShieldCheck,
  SquareTerminal,
  Tag,
  Wrench,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  getResourceTypeLabel,
  resolveResourceTypeIconKey,
  type ResourceTypeIconKey,
} from "@/lib/resourceTypes";

interface ResourceIconVisual {
  icon: LucideIcon;
  iconClass: string;
  tileClass: string;
  badgeClass: string;
}

const RESOURCE_ICON_VISUALS: Record<ResourceTypeIconKey, ResourceIconVisual> = {
  runbook: {
    icon: SquareTerminal,
    iconClass: "text-brand",
    tileClass: "bg-brand/10 border-brand/25",
    badgeClass: "bg-brand/10 border-brand/25 text-brand",
  },
  sop: {
    icon: ClipboardCheck,
    iconClass: "text-emerald-600 dark:text-emerald-400",
    tileClass: "bg-emerald-500/10 border-emerald-500/25",
    badgeClass: "bg-emerald-500/10 border-emerald-500/25 text-emerald-700 dark:text-emerald-300",
  },
  architecture: {
    icon: Network,
    iconClass: "text-blue-600 dark:text-blue-400",
    tileClass: "bg-blue-500/10 border-blue-500/25",
    badgeClass: "bg-blue-500/10 border-blue-500/25 text-blue-700 dark:text-blue-300",
  },
  troubleshooting: {
    icon: Wrench,
    iconClass: "text-amber-600 dark:text-amber-400",
    tileClass: "bg-amber-500/10 border-amber-500/25",
    badgeClass: "bg-amber-500/10 border-amber-500/25 text-amber-700 dark:text-amber-300",
  },
  faq: {
    icon: MessageCircleQuestion,
    iconClass: "text-purple-600 dark:text-purple-400",
    tileClass: "bg-purple-500/10 border-purple-500/25",
    badgeClass: "bg-purple-500/10 border-purple-500/25 text-purple-700 dark:text-purple-300",
  },
  link: {
    icon: Link2,
    iconClass: "text-cyan-600 dark:text-cyan-400",
    tileClass: "bg-cyan-500/10 border-cyan-500/25",
    badgeClass: "bg-cyan-500/10 border-cyan-500/25 text-cyan-700 dark:text-cyan-300",
  },
  pdf: {
    icon: FileText,
    iconClass: "text-rose-600 dark:text-rose-400",
    tileClass: "bg-rose-500/10 border-rose-500/25",
    badgeClass: "bg-rose-500/10 border-rose-500/25 text-rose-700 dark:text-rose-300",
  },
  inventory: {
    icon: Boxes,
    iconClass: "text-teal-600 dark:text-teal-400",
    tileClass: "bg-teal-500/10 border-teal-500/25",
    badgeClass: "bg-teal-500/10 border-teal-500/25 text-teal-700 dark:text-teal-300",
  },
  container: {
    icon: Container,
    iconClass: "text-sky-600 dark:text-sky-400",
    tileClass: "bg-sky-500/10 border-sky-500/25",
    badgeClass: "bg-sky-500/10 border-sky-500/25 text-sky-700 dark:text-sky-300",
  },
  security: {
    icon: ShieldCheck,
    iconClass: "text-emerald-600 dark:text-emerald-400",
    tileClass: "bg-emerald-500/10 border-emerald-500/25",
    badgeClass: "bg-emerald-500/10 border-emerald-500/25 text-emerald-700 dark:text-emerald-300",
  },
  credential: {
    icon: KeyRound,
    iconClass: "text-amber-600 dark:text-amber-400",
    tileClass: "bg-amber-500/10 border-amber-500/25",
    badgeClass: "bg-amber-500/10 border-amber-500/25 text-amber-700 dark:text-amber-300",
  },
  spreadsheet: {
    icon: FileSpreadsheet,
    iconClass: "text-green-600 dark:text-green-400",
    tileClass: "bg-green-500/10 border-green-500/25",
    badgeClass: "bg-green-500/10 border-green-500/25 text-green-700 dark:text-green-300",
  },
  monitoring: {
    icon: Activity,
    iconClass: "text-orange-600 dark:text-orange-400",
    tileClass: "bg-orange-500/10 border-orange-500/25",
    badgeClass: "bg-orange-500/10 border-orange-500/25 text-orange-700 dark:text-orange-300",
  },
  guide: {
    icon: BookOpen,
    iconClass: "text-indigo-600 dark:text-indigo-400",
    tileClass: "bg-indigo-500/10 border-indigo-500/25",
    badgeClass: "bg-indigo-500/10 border-indigo-500/25 text-indigo-700 dark:text-indigo-300",
  },
  custom: {
    icon: Tag,
    iconClass: "text-muted-foreground",
    tileClass: "bg-muted/60 border-border",
    badgeClass: "bg-muted/50 border-border text-muted-foreground",
  },
};

const SIZE_CLASSES = {
  xs: { tile: "h-5 w-5 rounded", icon: "h-3 w-3" },
  sm: { tile: "h-6 w-6 rounded-control", icon: "h-3.5 w-3.5" },
  md: { tile: "h-7 w-7 rounded-control", icon: "h-4 w-4" },
  lg: { tile: "h-9 w-9 rounded-panel", icon: "h-[18px] w-[18px]" },
  xl: { tile: "h-11 w-11 rounded-xl", icon: "h-5 w-5" },
} as const;

export interface ResourceTypeIconProps {
  type: string | undefined;
  size?: keyof typeof SIZE_CLASSES;
  variant?: "tile" | "plain";
  muted?: boolean;
  className?: string;
}

/**
 * Renders the canonical semantic icon for a resource type (built-in or custom).
 * Use `variant="tile"` for list rows, detail headers, and cards, or `variant="plain"`
 * inside compact inline controls such as badges and combobox options.
 */
export function ResourceTypeIcon({
  type,
  size = "md",
  variant = "tile",
  muted = false,
  className,
}: ResourceTypeIconProps) {
  const key = resolveResourceTypeIconKey(type);
  const visual = RESOURCE_ICON_VISUALS[key];
  const Icon = visual.icon;
  const dims = SIZE_CLASSES[size];

  if (variant === "plain") {
    return (
      <Icon
        aria-hidden="true"
        data-resource-icon={key}
        className={cn(
          "shrink-0",
          dims.icon,
          muted ? "text-muted-foreground" : visual.iconClass,
          className
        )}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      data-resource-icon={key}
      className={cn(
        "inline-flex shrink-0 items-center justify-center border transition-colors duration-150",
        dims.tile,
        muted ? "bg-muted/50 border-border text-muted-foreground" : visual.tileClass,
        className
      )}
    >
      <Icon className={cn(dims.icon, muted ? "text-muted-foreground" : visual.iconClass)} />
    </span>
  );
}

export interface ResourceTypeBadgeProps {
  type: string | undefined;
  muted?: boolean;
  className?: string;
}

/**
 * Soft-tinted badge pairing a resource type's semantic icon with its formatted label.
 */
export function ResourceTypeBadge({ type, muted = false, className }: ResourceTypeBadgeProps) {
  const key = resolveResourceTypeIconKey(type);
  const visual = RESOURCE_ICON_VISUALS[key];
  const label = getResourceTypeLabel(type);

  return (
    <Badge
      variant="outline"
      className={cn(
        "gap-1.5 font-medium whitespace-nowrap",
        muted ? "bg-muted/40 border-border text-muted-foreground" : visual.badgeClass,
        className
      )}
    >
      <ResourceTypeIcon type={type} size="xs" variant="plain" muted={muted} />
      <span>{label}</span>
    </Badge>
  );
}
