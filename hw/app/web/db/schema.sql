-- StormEye PostgreSQL schema (PostgreSQL 16)
-- Items are the transactional outbox; enqueue_order is acceptance FIFO and
-- dispatch_seq is assigned once, on the first dispatcher pick.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS units (
    code text PRIMARY KEY,
    name text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT units_code_valid CHECK (code IN ('U1', 'U2'))
);

CREATE TABLE IF NOT EXISTS users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    username text NOT NULL UNIQUE,
    password_hash text NOT NULL,
    role text NOT NULL CHECK (role IN ('staff', 'reviewer', 'admin')),
    unit text REFERENCES units(code) ON UPDATE CASCADE ON DELETE RESTRICT,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT users_role_unit CHECK (
        (role = 'staff' AND unit IS NOT NULL) OR
        (role IN ('reviewer', 'admin') AND unit IS NULL)
    )
);

CREATE TABLE IF NOT EXISTS sessions (
    token text PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sessions_user_expiry_idx ON sessions (user_id, expires_at);
CREATE INDEX IF NOT EXISTS sessions_expiry_idx ON sessions (expires_at);

CREATE TABLE IF NOT EXISTS batches (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    submitted_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    unit text NOT NULL REFERENCES units(code) ON UPDATE CASCADE ON DELETE RESTRICT,
    urgent boolean NOT NULL DEFAULT false,
    item_count integer NOT NULL CHECK (item_count BETWEEN 1 AND 30),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS batches_unit_created_idx ON batches (unit, created_at DESC);
CREATE INDEX IF NOT EXISTS batches_submitted_by_idx ON batches (submitted_by, created_at DESC);

CREATE SEQUENCE IF NOT EXISTS items_enqueue_order_seq AS bigint;

CREATE TABLE IF NOT EXISTS items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    batch_id uuid NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
    unit text NOT NULL REFERENCES units(code) ON UPDATE CASCADE ON DELETE RESTRICT,
    urgent boolean NOT NULL DEFAULT false,
    enqueue_order bigint NOT NULL DEFAULT nextval('items_enqueue_order_seq') UNIQUE,
    file_name text NOT NULL DEFAULT 'data-item',
    file_path text NOT NULL,
    image_bytes bytea,
    mime_type text NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png')),
    size_bytes integer NOT NULL CHECK (size_bytes BETWEEN 1 AND 5242880),
    width_px integer CHECK (width_px IS NULL OR width_px > 0),
    height_px integer CHECK (height_px IS NULL OR height_px > 0),
    short_side_px integer CHECK (short_side_px IS NULL OR short_side_px > 0),
    white_px integer CHECK (white_px IS NULL OR white_px >= 0),
    total_px bigint CHECK (total_px IS NULL OR total_px > 0),
    status text NOT NULL DEFAULT 'QUEUED'
        CHECK (status IN ('QUEUED', 'PROCESSING', 'OK', 'WARN', 'ALERT', 'INVALID', 'ERROR')),
    original_status text
        CHECK (original_status IS NULL OR original_status IN ('OK', 'WARN', 'ALERT', 'INVALID', 'ERROR')),
    dispatch_seq bigint,
    attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 3),
    next_attempt_at timestamptz NOT NULL DEFAULT now(),
    lease_until timestamptz,
    label text CHECK (label IS NULL OR label IN ('damaged', 'undamaged')),
    conf_pct integer CHECK (conf_pct IS NULL OR conf_pct BETWEEN 0 AND 100),
    p_pct integer CHECK (p_pct IS NULL OR p_pct BETWEEN 0 AND 100),
    summary_th text,
    summary_len integer CHECK (summary_len IS NULL OR summary_len >= 0),
    -- S/W_pct are the source-image short side and white-pixel percentage.
    s integer CHECK (s IS NULL OR s > 0),
    w_pct numeric(7,4) CHECK (w_pct IS NULL OR w_pct BETWEEN 0 AND 100),
    raw_text text,
    logprobs jsonb,
    raw_response jsonb,
    x_upstream text,
    x_request_id text,
    error_message text,
    -- Stored as timestamptz; convert with AT TIME ZONE 'Asia/Bangkok' for reports.
    submit_date timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now(),
    completed_at timestamptz,
    CONSTRAINT items_dispatch_seq_positive CHECK (dispatch_seq IS NULL OR dispatch_seq > 0),
    CONSTRAINT items_dispatch_seq_unique UNIQUE (dispatch_seq),
    CONSTRAINT items_status_original_consistency CHECK (
        original_status IS NULL OR status IN ('OK', 'WARN', 'ALERT', 'INVALID', 'ERROR')
    )
);

-- Partial indexes keep Outbox polling small and make unit/date reporting efficient.
CREATE INDEX IF NOT EXISTS items_outbox_ready_idx
    ON items (next_attempt_at, enqueue_order)
    WHERE status = 'QUEUED' AND dispatch_seq IS NOT NULL;
CREATE INDEX IF NOT EXISTS items_outbox_new_idx
    ON items (urgent DESC, enqueue_order)
    WHERE status = 'QUEUED' AND dispatch_seq IS NULL;
CREATE INDEX IF NOT EXISTS items_outbox_lease_idx
    ON items (lease_until)
    WHERE status = 'PROCESSING';
CREATE INDEX IF NOT EXISTS items_unit_created_idx ON items (unit, created_at DESC);
CREATE INDEX IF NOT EXISTS items_batch_idx ON items (batch_id, enqueue_order);
CREATE INDEX IF NOT EXISTS items_report_date_idx ON items (created_at, unit, status);
CREATE INDEX IF NOT EXISTS items_status_idx ON items (status);

CREATE TABLE IF NOT EXISTS overrides (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    item_id uuid NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
    prev_status text NOT NULL CHECK (prev_status IN ('OK', 'WARN', 'ALERT', 'INVALID', 'ERROR')),
    new_status text NOT NULL CHECK (new_status IN ('OK', 'WARN', 'ALERT', 'INVALID', 'ERROR')),
    reason text NOT NULL CHECK (char_length(reason) >= 10),
    overridden_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS overrides_item_created_idx ON overrides (item_id, created_at DESC);
CREATE INDEX IF NOT EXISTS overrides_actor_created_idx ON overrides (overridden_by, created_at DESC);

-- One row per dispatcher; next_seq is the last sequence assigned (starts at 0).
CREATE TABLE IF NOT EXISTS dispatcher_state (
    id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    paused boolean NOT NULL DEFAULT false,
    next_seq bigint NOT NULL DEFAULT 0 CHECK (next_seq >= 0),
    urgent_streak integer NOT NULL DEFAULT 0 CHECK (urgent_streak >= 0),
    updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO dispatcher_state (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS upstream_stats (
    upstream text PRIMARY KEY,
    response_count integer NOT NULL DEFAULT 0 CHECK (response_count >= 0),
    last_ok boolean,
    last_response_at timestamptz,
    last_attempt_at timestamptz
);

-- Compatibility with the key/value state shape shown in the published ER.
CREATE TABLE IF NOT EXISTS system_state (
    key text PRIMARY KEY,
    value text NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);

