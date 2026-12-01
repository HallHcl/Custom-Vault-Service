-- Add project-level tech_stack JSONB array (mirrors servers.tech_stack).
-- Project-level items complement server-level tech_stack aggregation
-- (e.g. SaaS, CDN, cloud services not tied to a single server).

ALTER TABLE projects ADD COLUMN IF NOT EXISTS tech_stack JSONB NOT NULL DEFAULT '[]';
