import sqlite3
import os
from config import DB_PATH

def get_db() -> sqlite3.Connection:
    db_dir = os.path.dirname(DB_PATH)
    if db_dir and not os.path.exists(db_dir):
        os.makedirs(db_dir, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    return conn

def init_db():
    conn = get_db()
    conn.executescript("""
        CREATE TABLE IF NOT EXISTS users (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            username    TEXT NOT NULL UNIQUE,
            password    TEXT NOT NULL,
            role        TEXT NOT NULL DEFAULT 'user',
            created_at  TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS effects (
            id            INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id       INTEGER NOT NULL REFERENCES users(id),
            type_name     TEXT NOT NULL,
            category      TEXT NOT NULL DEFAULT 'filter',
            icon          TEXT DEFAULT '🤖',
            color         TEXT DEFAULT '#e94560',
            inputs        TEXT NOT NULL DEFAULT '["输入"]',
            outputs       TEXT NOT NULL DEFAULT '["输出"]',
            shader_name   TEXT NOT NULL,
            params        TEXT NOT NULL DEFAULT '[]',
            shader        TEXT NOT NULL,
            render_src    TEXT,
            vs            TEXT,
            geometry      TEXT,
            is_public     INTEGER NOT NULL DEFAULT 1,
            created_at    TEXT NOT NULL DEFAULT (datetime('now')),
            updated_at    TEXT NOT NULL DEFAULT (datetime('now')),
            UNIQUE(user_id, type_name)
        );
        CREATE INDEX IF NOT EXISTS idx_effects_public ON effects(is_public, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_effects_user ON effects(user_id);

        CREATE TABLE IF NOT EXISTS projects (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id     INTEGER NOT NULL REFERENCES users(id),
            name        TEXT NOT NULL DEFAULT 'My Project',
            data        TEXT NOT NULL,
            updated_at  TEXT NOT NULL DEFAULT (datetime('now')),
            UNIQUE(user_id, name)
        );
        CREATE INDEX IF NOT EXISTS idx_projects_user ON projects(user_id);
    """)
    # Migration: add role column for existing databases
    try:
        conn.execute("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'")
        # If this is an existing DB, promote the earliest user to admin
        conn.execute("""
            UPDATE users SET role = 'admin'
            WHERE id = (SELECT MIN(id) FROM users)
              AND (SELECT COUNT(*) FROM users WHERE role = 'admin') = 0
        """)
    except sqlite3.OperationalError:
        pass  # Column already exists
    conn.commit()
    conn.close()
