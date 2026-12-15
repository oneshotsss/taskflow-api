-- Baseline: the schema that src/db/migrate.js used to create on every start.
-- IF NOT EXISTS keeps it a no-op on databases created before versioned migrations.
-- Schema migrations must be EXPAND-only (add tables/columns/defaults): during a
-- blue-green deploy the previous version keeps serving traffic on this schema.
-- Indexes are NOT created here — see migrations/indexes/.
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS projects (
  id SERIAL PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  user_id INT REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tasks (
  id SERIAL PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  status VARCHAR(50) NOT NULL DEFAULT 'TODO' CHECK (status IN ('TODO', 'IN_PROGRESS', 'DONE')),
  project_id INT REFERENCES projects(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Idempotency-Key storage for POST /projects (see spec.md, Scenario 1).
-- response_body is NULL only inside the transaction that claimed the key.
CREATE TABLE IF NOT EXISTS idempotency_keys (
  scope VARCHAR(50) NOT NULL,
  key VARCHAR(255) NOT NULL,
  request_hash CHAR(64) NOT NULL,
  response_body JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (scope, key)
);
