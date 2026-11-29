-- Raw source tables mirror the RISA attendee workbook. Duplicate import copies are KEPT on purpose;
-- every analytic query deduplicates on the stable source ID (see lib/metrics.ts and the clean views below).
CREATE TABLE IF NOT EXISTS event (
  event_name text, history_start timestamp, history_end timestamp, event_starts_at timestamp, event_ends_at timestamp, timezone text, currency text
);
CREATE TABLE IF NOT EXISTS targets (
  effective_at timestamp, identified_goal int, registration_goal int, visitors_goal int, budget_inr int, target_version text
);
CREATE TABLE IF NOT EXISTS campaigns (
  campaign_id text PRIMARY KEY, campaign_name text, channel text, target_audience text, objective text,
  owner_name text, owner_id text, created_at timestamp, planned_start_at timestamp, planned_end_at timestamp
);
CREATE TABLE IF NOT EXISTS daily_marketing (
  row_id serial PRIMARY KEY, activity_id text, campaign_id text, activity_date date, impressions int, clicks int,
  reported_reach int, landing_page_sessions int, registration_starts int, marketing_spend_inr int, platform text, owner_name text
);
CREATE TABLE IF NOT EXISTS people (
  row_id serial PRIMARY KEY, person_id text, person_name text, person_type text, first_seen_at timestamp,
  first_touch_source text, first_campaign_id text, owner_name text
);
CREATE TABLE IF NOT EXISTS interactions (
  row_id serial PRIMARY KEY, interaction_id text, person_id text, campaign_id text, occurred_at timestamp, event_type text
);
CREATE TABLE IF NOT EXISTS registrations (
  row_id serial PRIMARY KEY, registration_id text, person_id text, campaign_id text, registered_at timestamp
);
CREATE TABLE IF NOT EXISTS registration_history (
  row_id serial PRIMARY KEY, history_id text, registration_id text, person_id text, campaign_id text, effective_at timestamp, status text
);
CREATE TABLE IF NOT EXISTS checkins (
  row_id serial PRIMARY KEY, event_id text, person_id text, registration_id text, campaign_id text,
  occurred_at timestamp, result text, verification text, source text
);
-- App tables (management layer)
CREATE TABLE IF NOT EXISTS plan_2026 (
  campaign_id text PRIMARY KEY, budget_inr int NOT NULL DEFAULT 0, owner_name text, status text NOT NULL DEFAULT 'active',
  decision text NOT NULL DEFAULT 'change', cpi_factor real NOT NULL DEFAULT 1.0, show_rate_override real, notes text,
  updated_at timestamp NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS tasks (
  id serial PRIMARY KEY, title text NOT NULL, description text, campaign_id text, owner_name text, due_date date,
  status text NOT NULL DEFAULT 'todo', priority text NOT NULL DEFAULT 'medium', source text NOT NULL DEFAULT 'manual',
  created_at timestamp NOT NULL DEFAULT now(), updated_at timestamp NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS settings (key text PRIMARY KEY, value text NOT NULL);
CREATE TABLE IF NOT EXISTS change_log (
  id serial PRIMARY KEY, at timestamp NOT NULL DEFAULT now(), actor text, entity text, entity_id text, action text, detail text
);

-- Clean, deduplicated layer. Materialized + indexed for speed; refreshed after every import or data edit (lib/db.ts refreshClean).
CREATE MATERIALIZED VIEW IF NOT EXISTS v_people AS
  SELECT DISTINCT ON (person_id) person_id, person_name, person_type, first_seen_at, first_touch_source, first_campaign_id
  FROM people ORDER BY person_id, row_id;
CREATE UNIQUE INDEX IF NOT EXISTS ix_v_people ON v_people (person_id);
CREATE OR REPLACE VIEW v_external_people AS SELECT * FROM v_people WHERE person_type = 'external';
CREATE MATERIALIZED VIEW IF NOT EXISTS v_registrations AS
  SELECT DISTINCT ON (r.registration_id) r.registration_id, r.person_id, r.campaign_id, r.registered_at
  FROM registrations r JOIN v_people p ON p.person_id = r.person_id AND p.person_type = 'external'
  ORDER BY r.registration_id, r.row_id;
CREATE UNIQUE INDEX IF NOT EXISTS ix_v_reg ON v_registrations (registration_id);
CREATE INDEX IF NOT EXISTS ix_v_reg_p ON v_registrations (person_id);
CREATE MATERIALIZED VIEW IF NOT EXISTS v_registration_history AS
  SELECT DISTINCT ON (history_id) history_id, registration_id, person_id, campaign_id, effective_at, status
  FROM registration_history ORDER BY history_id, row_id;
CREATE INDEX IF NOT EXISTS ix_v_rh ON v_registration_history (registration_id, effective_at DESC, history_id DESC);
CREATE MATERIALIZED VIEW IF NOT EXISTS v_checkins AS
  SELECT DISTINCT ON (event_id) event_id, person_id, registration_id, campaign_id, occurred_at, result, verification, source
  FROM checkins ORDER BY event_id, row_id;
CREATE INDEX IF NOT EXISTS ix_v_ck ON v_checkins (person_id);
CREATE OR REPLACE VIEW v_verified_admissions AS
  SELECT c.* FROM v_checkins c JOIN v_people p ON p.person_id = c.person_id AND p.person_type = 'external'
  WHERE c.result = 'admitted' AND c.verification = 'verified';
CREATE MATERIALIZED VIEW IF NOT EXISTS v_daily_marketing AS
  SELECT DISTINCT ON (activity_id) activity_id, campaign_id, activity_date, impressions, clicks, reported_reach,
    landing_page_sessions, registration_starts, marketing_spend_inr, platform
  FROM daily_marketing ORDER BY activity_id, row_id;
CREATE MATERIALIZED VIEW IF NOT EXISTS v_interactions AS
  SELECT DISTINCT ON (interaction_id) interaction_id, person_id, campaign_id, occurred_at, event_type
  FROM interactions ORDER BY interaction_id, row_id;
CREATE INDEX IF NOT EXISTS ix_v_int ON v_interactions (person_id, event_type);
CREATE OR REPLACE VIEW v_registration_latest_status AS
  SELECT DISTINCT ON (h.registration_id) h.registration_id, h.person_id, h.campaign_id, h.status, h.effective_at
  FROM v_registration_history h JOIN v_registrations r ON r.registration_id = h.registration_id
  ORDER BY h.registration_id, h.effective_at DESC, h.history_id DESC;
CREATE OR REPLACE VIEW v_visitors AS
  WITH reg1 AS (SELECT DISTINCT ON (person_id) person_id, campaign_id FROM v_registrations ORDER BY person_id, registered_at)
  SELECT a.person_id, MIN(a.occurred_at) AS first_admitted_at, COUNT(DISTINCT a.occurred_at::date)::int AS days_attended,
    COALESCE(MIN(r.campaign_id), MIN(p.first_campaign_id), 'UNATTRIBUTED') AS attributed_campaign_id
  FROM v_verified_admissions a LEFT JOIN reg1 r ON r.person_id = a.person_id LEFT JOIN v_people p ON p.person_id = a.person_id
  GROUP BY a.person_id;
