import { pool } from "../db/pool";
import { withTransaction } from "../db/withTransaction";
import { ApiError } from "../middleware/errorHandler";
import { logActivity } from "../middleware/activityLogger";
import { Project } from "../types";
import {
  CreateProjectInput,
  UpdateProjectInput,
  UpdateProjectTechStackInput,
} from "../validators/projects.validator";

const SORTABLE_COLUMNS = new Set(["name", "created_at", "updated_at"]);
const UNIQUE_VIOLATION = "23505";

export interface ProjectTechStackEnv {
  id: string;
  name: string;
}

export interface ProjectTechStackServer {
  id: string;
  display_name: string;
  hostname: string;
  environment_id: string;
  environment_name: string;
  service_type: string | null;
}

export interface ProjectTechStackItem {
  key: string;
  name: string;
  sources: Array<"project" | "server">;
  server_count: number;
  environments: ProjectTechStackEnv[];
  servers: ProjectTechStackServer[];
}

export interface ProjectTechStackResponse {
  project_id: string;
  manual_tech_stack: string[];
  items: ProjectTechStackItem[];
}

function scoreTechLabel(label: string): number {
  const hasUpper = /[A-Z]/.test(label);
  const hasLower = /[a-z]/.test(label);
  if (hasUpper && hasLower) return 3; // e.g. PostgreSQL, Nginx, Node.js
  if (hasUpper) return 2;              // e.g. PHP, AWS, S3
  return 1;                            // all lowercase, e.g. nginx
}

function pickPreferredTechLabel(current: string | undefined, candidate: string): string {
  if (!current) return candidate;
  return scoreTechLabel(candidate) > scoreTechLabel(current) ? candidate : current;
}

/** Trims and deduplicates a tech stack array case-insensitively while preserving preferred casing. */
export function normalizeTechStackList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const byKey = new Map<string, string>();
  for (const entry of raw) {
    if (typeof entry !== "string") continue;
    const trimmed = entry.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    byKey.set(key, pickPreferredTechLabel(byKey.get(key), trimmed));
  }
  return Array.from(byKey.values());
}

export interface ProjectWithClient extends Project {
  client: { id: string; name: string };
}

export interface ListProjectsParams {
  page: number;
  perPage: number;
  sort: string;
  order: "asc" | "desc";
  search?: string;
  clientId?: string;
  deletedMode: "false" | "true" | "all";
}

export interface ListProjectsResult {
  data: Project[];
  pagination: {
    page: number;
    per_page: number;
    total: number;
    total_pages: number;
  };
}

export async function listProjects(
  params: ListProjectsParams
): Promise<ListProjectsResult> {
  const conditions: string[] = [];
  const values: unknown[] = [];

  if (params.deletedMode === "true") {
    conditions.push("deleted_at IS NOT NULL");
  } else if (params.deletedMode === "false") {
    conditions.push("deleted_at IS NULL");
  }

  if (params.search) {
    values.push(`%${params.search}%`);
    conditions.push(`name ILIKE $${values.length}`);
  }

  if (params.clientId) {
    values.push(params.clientId);
    conditions.push(`client_id = $${values.length}`);
  }

  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  const sortColumn = SORTABLE_COLUMNS.has(params.sort) ? params.sort : "name";
  const orderDirection = params.order === "desc" ? "DESC" : "ASC";

  const countResult = await pool.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM projects ${where}`,
    values
  );
  const total = Number(countResult.rows[0].count);

  const limitParamIndex = values.length + 1;
  const offsetParamIndex = values.length + 2;
  values.push(params.perPage, (params.page - 1) * params.perPage);

  const dataResult = await pool.query<Project>(
    `SELECT * FROM projects ${where}
     ORDER BY ${sortColumn} ${orderDirection}
     LIMIT $${limitParamIndex} OFFSET $${offsetParamIndex}`,
    values
  );

  return {
    data: dataResult.rows,
    pagination: {
      page: params.page,
      per_page: params.perPage,
      total,
      total_pages: total === 0 ? 0 : Math.ceil(total / params.perPage),
    },
  };
}

export async function getProjectById(
  id: string,
  opts: { includeDeleted?: boolean } = {}
): Promise<ProjectWithClient> {
  const deletedCondition = opts.includeDeleted ? "" : "AND p.deleted_at IS NULL";
  const result = await pool.query<
    Project & { client_ref_id: string; client_name: string }
  >(
    `SELECT p.*, c.id AS client_ref_id, c.name AS client_name
     FROM projects p
     JOIN clients c ON c.id = p.client_id
     WHERE p.id = $1 ${deletedCondition}`,
    [id]
  );
  const row = result.rows[0];
  if (!row) throw new ApiError(404, "Project not found");

  const { client_ref_id, client_name, ...project } = row;
  return { ...project, client: { id: client_ref_id, name: client_name } };
}

export async function createProject(
  input: CreateProjectInput,
  actingPeopleId: string
): Promise<Project> {
  return withTransaction(async (tx) => {
    // The Client UI is hidden (nav-items.ts / AppRoutes.tsx). When the caller
    // supplies a client_id it's still validated; when it doesn't, the project
    // attaches to the default client — the oldest active one, or a freshly
    // created "Default" if the table is empty. projects.client_id is NOT NULL
    // in the schema, so a project always has *a* client even though the user
    // never picks one.
    let clientId = input.client_id;

    if (clientId) {
      const clientCheck = await tx.query(
        `SELECT id FROM clients WHERE id = $1 AND deleted_at IS NULL`,
        [clientId]
      );
      if (clientCheck.rows.length === 0) {
        throw new ApiError(
          400,
          "client_id does not reference an existing client",
          "VALIDATION_ERROR",
          { field: "client_id" }
        );
      }
    } else {
      const existing = await tx.query<{ id: string }>(
        `SELECT id FROM clients WHERE deleted_at IS NULL ORDER BY created_at ASC LIMIT 1`
      );
      if (existing.rows.length > 0) {
        clientId = existing.rows[0].id;
      } else {
        const created = await tx.query<{ id: string }>(
          `INSERT INTO clients (name, status, description)
           VALUES ('Default', 'active', 'Auto-created; the Client UI is hidden')
           RETURNING id`
        );
        clientId = created.rows[0].id;
      }
    }

    try {
      const normalizedTechStack = normalizeTechStackList(input.tech_stack ?? []);
      const result = await tx.query<Project>(
        `INSERT INTO projects (client_id, name, description, owner_status, tech_stack)
         VALUES ($1, $2, $3, $4, $5::jsonb)
         RETURNING *`,
        [
          clientId,
          input.name,
          input.description ?? null,
          input.owner_status,
          JSON.stringify(normalizedTechStack),
        ]
      );
      const created = result.rows[0];
      await logActivity("project", created.id, "create", actingPeopleId, null, created, tx);
      return created;
    } catch (err) {
      if ((err as { code?: string }).code === UNIQUE_VIOLATION) {
        throw new ApiError(
          409,
          "A project with this name already exists for this client",
          "CONFLICT"
        );
      }
      throw err;
    }
  });
}

/**
 * The `updated_at` comparison truncates to milliseconds because the value round-trips
 * through JSON/JS Date, which only carries millisecond precision, while the column
 * stores microseconds — a naive equality check would reject nearly every legitimate
 * update as "stale".
 */
export async function updateProject(
  id: string,
  input: UpdateProjectInput,
  actingPeopleId: string
): Promise<Project> {
  return withTransaction(async (tx) => {
    const existingResult = await tx.query<Project>(
      `SELECT * FROM projects WHERE id = $1 AND deleted_at IS NULL`,
      [id]
    );
    const existing = existingResult.rows[0];
    if (!existing) throw new ApiError(404, "Project not found");

    try {
      const normalizedTechStack =
        input.tech_stack !== undefined
          ? JSON.stringify(normalizeTechStackList(input.tech_stack))
          : null;
      const result = await tx.query<Project>(
        `UPDATE projects
         SET name = COALESCE($3, name),
             description = COALESCE($4, description),
             owner_status = COALESCE($5, owner_status),
             tech_stack = COALESCE($6::jsonb, tech_stack),
             updated_at = now()
         WHERE id = $1
           AND date_trunc('milliseconds', updated_at) = date_trunc('milliseconds', $2::timestamptz)
           AND deleted_at IS NULL
         RETURNING *`,
        [
          id,
          input.updated_at,
          input.name ?? null,
          input.description ?? null,
          input.owner_status ?? null,
          normalizedTechStack,
        ]
      );
      const updated = result.rows[0];
      if (!updated) {
        throw new ApiError(
          409,
          "Project was modified by someone else; refresh and try again",
          "CONFLICT"
        );
      }
      await logActivity("project", updated.id, "update", actingPeopleId, existing, updated, tx);
      return updated;
    } catch (err) {
      if (err instanceof ApiError) throw err;
      if ((err as { code?: string }).code === UNIQUE_VIOLATION) {
        throw new ApiError(
          409,
          "A project with this name already exists for this client",
          "CONFLICT"
        );
      }
      throw err;
    }
  });
}

export async function softDeleteProject(
  id: string,
  actingPeopleId: string
): Promise<Project> {
  return withTransaction(async (tx) => {
    const existingResult = await tx.query<Project>(
      `SELECT * FROM projects WHERE id = $1 AND deleted_at IS NULL`,
      [id]
    );
    const existing = existingResult.rows[0];
    if (!existing) throw new ApiError(404, "Project not found");

    const result = await tx.query<Project>(
      `UPDATE projects SET deleted_at = now()
       WHERE id = $1 AND deleted_at IS NULL
       RETURNING *`,
      [id]
    );
    const deleted = result.rows[0];
    await logActivity("project", deleted.id, "delete", actingPeopleId, existing, deleted, tx);
    return deleted;
  });
}

export async function restoreProject(
  id: string,
  actingPeopleId: string
): Promise<Project> {
  return withTransaction(async (tx) => {
    const existingResult = await tx.query<Project>(
      `SELECT * FROM projects WHERE id = $1`,
      [id]
    );
    const existing = existingResult.rows[0];
    if (!existing) throw new ApiError(404, "Project not found");
    if (!existing.deleted_at) {
      throw new ApiError(409, "Project is not deleted", "CONFLICT");
    }

    try {
      const result = await tx.query<Project>(
        `UPDATE projects SET deleted_at = NULL, updated_at = now()
         WHERE id = $1 AND deleted_at IS NOT NULL
         RETURNING *`,
        [id]
      );
      const restored = result.rows[0];
      await logActivity("project", restored.id, "restore", actingPeopleId, existing, restored, tx);
      return restored;
    } catch (err) {
      if ((err as { code?: string }).code === UNIQUE_VIOLATION) {
        throw new ApiError(
          409,
          "A project with this name already exists for this client",
          "CONFLICT"
        );
      }
      throw err;
    }
  });
}

interface ServerTechRow {
  server_id: string;
  server_display_name: string;
  server_hostname: string;
  server_service_type: string | null;
  server_tech_stack: unknown;
  environment_id: string;
  environment_name: string;
}

/**
 * Aggregates tech_stack across all active (non-deleted) servers in active
 * environments of a project, merged case-insensitively with project-level manual entries.
 */
export async function getProjectTechStack(id: string): Promise<ProjectTechStackResponse> {
  const projectResult = await pool.query<{ id: string; tech_stack: unknown }>(
    `SELECT id, tech_stack FROM projects WHERE id = $1 AND deleted_at IS NULL`,
    [id]
  );
  const project = projectResult.rows[0];
  if (!project) throw new ApiError(404, "Project not found");

  const manualTechStack = normalizeTechStackList(project.tech_stack);

  const serverRows = await pool.query<ServerTechRow>(
    `SELECT
       s.id AS server_id,
       s.display_name AS server_display_name,
       s.hostname AS server_hostname,
       s.service_type AS server_service_type,
       s.tech_stack AS server_tech_stack,
       e.id AS environment_id,
       e.name AS environment_name
     FROM servers s
     JOIN environments e ON e.id = s.environment_id
     WHERE e.project_id = $1
       AND e.deleted_at IS NULL
       AND s.deleted_at IS NULL
     ORDER BY e.name ASC, s.display_name ASC`,
    [id]
  );

  interface Bucket {
    key: string;
    name: string;
    sources: Set<"project" | "server">;
    servers: Map<string, ProjectTechStackServer>;
    environments: Map<string, ProjectTechStackEnv>;
  }

  const buckets = new Map<string, Bucket>();

  function getOrCreateBucket(rawLabel: string): Bucket {
    const trimmed = rawLabel.trim();
    const key = trimmed.toLowerCase();
    const existing = buckets.get(key);
    if (existing) {
      existing.name = pickPreferredTechLabel(existing.name, trimmed);
      return existing;
    }
    const created: Bucket = {
      key,
      name: trimmed,
      sources: new Set(),
      servers: new Map(),
      environments: new Map(),
    };
    buckets.set(key, created);
    return created;
  }

  for (const label of manualTechStack) {
    const bucket = getOrCreateBucket(label);
    bucket.sources.add("project");
  }

  for (const row of serverRows.rows) {
    const stackList = normalizeTechStackList(row.server_tech_stack);
    for (const label of stackList) {
      const bucket = getOrCreateBucket(label);
      bucket.sources.add("server");
      bucket.environments.set(row.environment_id, {
        id: row.environment_id,
        name: row.environment_name,
      });
      bucket.servers.set(row.server_id, {
        id: row.server_id,
        display_name: row.server_display_name,
        hostname: row.server_hostname,
        environment_id: row.environment_id,
        environment_name: row.environment_name,
        service_type: row.server_service_type,
      });
    }
  }

  const items: ProjectTechStackItem[] = Array.from(buckets.values())
    .map((b) => ({
      key: b.key,
      name: b.name,
      sources: Array.from(b.sources),
      server_count: b.servers.size,
      environments: Array.from(b.environments.values()),
      servers: Array.from(b.servers.values()),
    }))
    .sort((a, b) => {
      if (b.server_count !== a.server_count) return b.server_count - a.server_count;
      return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
    });

  return {
    project_id: id,
    manual_tech_stack: manualTechStack,
    items,
  };
}

export async function updateProjectTechStack(
  id: string,
  input: UpdateProjectTechStackInput,
  actingPeopleId: string
): Promise<ProjectTechStackResponse> {
  const normalized = normalizeTechStackList(input.tech_stack);

  await withTransaction(async (tx) => {
    const existingResult = await tx.query<Project>(
      `SELECT * FROM projects WHERE id = $1 AND deleted_at IS NULL`,
      [id]
    );
    const existing = existingResult.rows[0];
    if (!existing) throw new ApiError(404, "Project not found");

    const result = await tx.query<Project>(
      `UPDATE projects
       SET tech_stack = $2::jsonb,
           updated_at = now()
       WHERE id = $1 AND deleted_at IS NULL
       RETURNING *`,
      [id, JSON.stringify(normalized)]
    );
    const updated = result.rows[0];
    await logActivity("project", updated.id, "update", actingPeopleId, existing, updated, tx);
  });

  return getProjectTechStack(id);
}
