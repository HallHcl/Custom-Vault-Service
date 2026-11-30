-- Migration 019: Add filter_preferences JSONB to users table for user-level filter persistence
ALTER TABLE users ADD COLUMN IF NOT EXISTS filter_preferences JSONB NOT NULL DEFAULT '{}'::jsonb;
