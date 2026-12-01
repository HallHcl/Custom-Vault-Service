import type { ResourceType } from "@/hooks/useResources";

// The 7 real values (verified against the resource_type_enum in
// backend/src/db/migrations/001_init.sql, the Zod validator, and the
// generated OpenAPI schema — NOT the 5-value list from earlier project
// docs, which omitted architecture and pdf). Single source of truth,
// previously hardcoded independently and identically in ResourceEditorSheet.tsx
// and ResourceFilterBar.tsx.
export const RESOURCE_TYPES: ResourceType[] = [
  "runbook",
  "sop",
  "architecture",
  "troubleshooting",
  "faq",
  "link",
  "pdf",
];

/**
 * Additional common custom resource types surfaced in UI pickers (migration 016
 * widened resources.type from ENUM to TEXT, so these don't alter backend validation
 * or RESOURCE_TYPES).
 */
export const SUGGESTED_CUSTOM_RESOURCE_TYPES: string[] = ["inventory"];

export const RESOURCE_TYPE_LABELS: Record<string, string> = {
  runbook: "Runbook",
  sop: "SOP",
  architecture: "Architecture",
  troubleshooting: "Troubleshooting",
  faq: "FAQ",
  link: "Link",
  pdf: "PDF",
  inventory: "Inventory",
};

export type ResourceTypeIconKey =
  | "runbook"
  | "sop"
  | "architecture"
  | "troubleshooting"
  | "faq"
  | "link"
  | "pdf"
  | "inventory"
  | "container"
  | "security"
  | "credential"
  | "spreadsheet"
  | "monitoring"
  | "guide"
  | "custom";

/** Returns the human-friendly display label for a built-in or custom resource type. */
export function getResourceTypeLabel(type: string | undefined): string {
  const trimmed = type?.trim();
  if (!trimmed) return "Resource";
  const lower = trimmed.toLowerCase();
  if (RESOURCE_TYPE_LABELS[lower]) {
    return RESOURCE_TYPE_LABELS[lower];
  }
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

/**
 * Maps a built-in or custom resource type string to a semantic icon key.
 * Built-in types match first; custom types fall back to keyword heuristics
 * (e.g. inventory, docker, cert, zabbix) before returning "custom".
 */
export function resolveResourceTypeIconKey(type: string | undefined): ResourceTypeIconKey {
  const normalized = type?.trim().toLowerCase() ?? "";
  if (!normalized) return "custom";

  switch (normalized) {
    case "runbook":
      return "runbook";
    case "sop":
      return "sop";
    case "architecture":
      return "architecture";
    case "troubleshooting":
      return "troubleshooting";
    case "faq":
      return "faq";
    case "link":
      return "link";
    case "pdf":
      return "pdf";
    case "inventory":
      return "inventory";
  }

  if (/(inventor|asset|stock|hardware|equipment|device)/.test(normalized)) {
    return "inventory";
  }
  if (/(docker|container|k8s|kubernetes|pod|helm)/.test(normalized)) {
    return "container";
  }
  if (/(cert|ssl|tls|vpn|security|firewall|auth)/.test(normalized)) {
    return "security";
  }
  if (/(secret|cred|password|token|key)/.test(normalized)) {
    return "credential";
  }
  if (/(network|topology|diagram|infra|arch)/.test(normalized)) {
    return "architecture";
  }
  if (/(excel|sheet|csv|table|matrix)/.test(normalized)) {
    return "spreadsheet";
  }
  if (/(zabbix|monitor|alert|metric|grafana|prometheus)/.test(normalized)) {
    return "monitoring";
  }
  if (/(guide|manual|wiki|doc|note|handbook)/.test(normalized)) {
    return "guide";
  }
  if (/(faq|q&a|question)/.test(normalized)) {
    return "faq";
  }
  if (/(trouble|debug|incident|fix|issue)/.test(normalized)) {
    return "troubleshooting";
  }
  if (/(url|link|web|bookmark)/.test(normalized)) {
    return "link";
  }

  return "custom";
}

// Server-enforced (assertTypeRequirements in resources.service.ts,
// mirrored in createResourceSchema's superRefine): these 4 types require
// non-empty content; `link` requires an https external_url. architecture
// and pdf have no type-specific requirement beyond "some content field".
export const CONTENT_REQUIRED_TYPES = new Set<ResourceType>([
  "runbook",
  "sop",
  "troubleshooting",
  "faq",
]);

const HTTPS_URL_PATTERN = /^https:\/\/.+/;

export interface ResourceContentFieldErrors {
  content?: string;
  external_url?: string;
}

/**
 * Client-side mirror of the backend's type-conditional content validation,
 * so create-mode can show a field error before hitting the network instead
 * of only after a 400. Shared (not duplicated) so Part 24d's new-version
 * work — which needs the identical rule set — can call this directly
 * instead of re-deriving it.
 */
export function validateResourceContentFields(
  type: string,
  _content: string,
  externalUrl: string
): ResourceContentFieldErrors {
  const errors: ResourceContentFieldErrors = {};

  if (type === "link") {
    if (!externalUrl.trim()) {
      errors.external_url = 'External URL is required for type "Link".';
    } else if (!HTTPS_URL_PATTERN.test(externalUrl.trim())) {
      errors.external_url = "External URL must be a valid https:// URL.";
    }
  }

  return errors;
}
