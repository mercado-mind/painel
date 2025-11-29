-- Remove a constraint de unicidade da coluna clickup_task_id
ALTER TABLE market_research DROP CONSTRAINT IF EXISTS market_research_clickup_task_id_key;