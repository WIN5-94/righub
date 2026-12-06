-- RigHub: таблицы для Cloudflare D1.
-- Вставь весь этот текст в D1 → righub-db → Console и нажми Execute.

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  garage_json   TEXT NOT NULL DEFAULT '{}',
  created_at    TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

-- Демо-аккаунт: логин demo, пароль demo1234
INSERT OR IGNORE INTO users (username, email, password_hash)
VALUES ('demo', 'demo@righub.gg', 'pbkdf2:100000:1de85044cb26de4133b885b868c8ad4c:03674563bc2d3f6931131da65916eac7b44a0abb1daf01cc8b8d7c7113bec1a6');
