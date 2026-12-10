-- 009: messages from the public site's forms (contact, report an issue,
-- support, newsletter sign-up, job applications). Before this, the forms
-- showed "sent" but nothing was stored or delivered.
-- Safe to run more than once.

CREATE TABLE IF NOT EXISTS contact_messages (
    id          SERIAL PRIMARY KEY,
    kind        VARCHAR(20)  NOT NULL
                CHECK (kind IN ('contact', 'report', 'support', 'newsletter', 'job')),
    name        VARCHAR(120),
    email       VARCHAR(255) NOT NULL,
    phone       VARCHAR(40),
    subject     VARCHAR(200),
    message     TEXT,
    details     JSONB        NOT NULL DEFAULT '{}'::jsonb,   -- form-specific fields
    status      VARCHAR(12)  NOT NULL DEFAULT 'new'
                CHECK (status IN ('new', 'read', 'done')),
    ip_hash     VARCHAR(64),                                  -- hashed, for abuse checks only
    user_agent  VARCHAR(255),
    handled_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
    handled_at  TIMESTAMPTZ,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_contact_messages_status ON contact_messages (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_contact_messages_kind   ON contact_messages (kind, created_at DESC);
-- one newsletter sign-up per address
CREATE UNIQUE INDEX IF NOT EXISTS uq_contact_messages_newsletter
    ON contact_messages (LOWER(email)) WHERE kind = 'newsletter';

SELECT COUNT(*) AS contact_messages FROM contact_messages;