-- Remove server password storage and credential_references table.
-- The inventory now keeps host/IP, username, access method, and hardware/OS specs,
-- without storing passwords or credential references.

DROP TABLE IF EXISTS credential_references;
ALTER TABLE servers DROP COLUMN IF EXISTS password;
