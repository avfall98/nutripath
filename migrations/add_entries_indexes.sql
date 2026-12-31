-- Composite indexes for the hottest entries queries.
-- 1) Dashboard day log and stats ranges filter on (user_id, entry_date).
-- 2) Recent-foods dedupes with DISTINCT ON (food_id) ORDER BY created_at.
-- The single-column user_id index is superseded by the first composite's
-- leftmost prefix.
CREATE INDEX IF NOT EXISTS entries_user_id_entry_date_idx ON entries (user_id, entry_date);
CREATE INDEX IF NOT EXISTS entries_user_id_food_created_at_idx ON entries (user_id, food_id, created_at);
DROP INDEX IF EXISTS entries_user_id_idx;
