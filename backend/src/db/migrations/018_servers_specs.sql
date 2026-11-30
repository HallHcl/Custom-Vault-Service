-- Migration 018: Add concise server hardware & OS specification fields
ALTER TABLE servers ADD COLUMN IF NOT EXISTS cpu TEXT;
ALTER TABLE servers ADD COLUMN IF NOT EXISTS memory TEXT;
ALTER TABLE servers ADD COLUMN IF NOT EXISTS disk TEXT;
ALTER TABLE servers ADD COLUMN IF NOT EXISTS os TEXT;
