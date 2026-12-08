"""Where the API keeps its data (standards/coding.md CODE-10..12).

PostgreSQL when DATABASE_URL is set: sandboxes, and UAT and production once Cloud SQL is
connected. Without it, an in-memory store for local runs, which behaves the same way:
it hands out copies, so code must call put() to save a change in both modes.

Every query is parameterised (%s). Table names come from the fixed set below, never from input.
"""

from __future__ import annotations

import asyncio
import copy
import hashlib
import json
import os
from datetime import datetime
from pathlib import Path

import psycopg

DATABASE_URL = os.environ.get("DATABASE_URL", "")
MIGRATIONS = Path(__file__).parent / "migrations"


async def connect() -> psycopg.AsyncConnection:
    return await psycopg.AsyncConnection.connect(DATABASE_URL, autocommit=True, connect_timeout=5)


async def migrate() -> list[str]:
    """Apply every migration file in order (each is safe to run twice). Returns their names."""
    if not DATABASE_URL:
        return []
    applied = []
    for attempt in range(30):  # the database may still be starting (a new sandbox)
        try:
            conn = await connect()
            break
        except psycopg.OperationalError:
            if attempt == 29:
                raise
            await asyncio.sleep(2)
    async with conn:
        # One instance migrates at a time, even when several copies start together.
        await conn.execute("SELECT pg_advisory_lock(424242)")
        try:
            await conn.execute(
                "CREATE TABLE IF NOT EXISTS schema_migrations ("
                " name text PRIMARY KEY, sha256 text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())"
            )
            for f in sorted(MIGRATIONS.glob("*.sql")):
                text = f.read_text(encoding="utf-8")
                await conn.execute(text)
                await conn.execute(
                    "INSERT INTO schema_migrations (name, sha256) VALUES (%s, %s) "
                    "ON CONFLICT (name) DO UPDATE SET sha256 = EXCLUDED.sha256",
                    (f.name, hashlib.sha256(text.encode()).hexdigest()),
                )
                applied.append(f.name)
        finally:
            await conn.execute("SELECT pg_advisory_unlock(424242)")
    return applied


async def schema_state() -> dict:
    """What this database looks like, so two environments can be compared (db-sync workflow).

    migrations: every migration file applied, with the checksum of its text.
    schema_hash: a fingerprint of every table and column (name, type, nullability). Two
    databases with the same schema_hash have the same structure; their data is never compared.
    """
    if not DATABASE_URL:
        return {"storage": "memory", "migrations": [], "schema_hash": None}
    async with await connect() as conn:
        cur = await conn.execute("SELECT name, sha256 FROM schema_migrations ORDER BY name")
        migrations = [{"name": n, "sha256": s} for n, s in await cur.fetchall()]
        cur = await conn.execute(
            "SELECT table_name, column_name, data_type, is_nullable FROM information_schema.columns "
            "WHERE table_schema = 'public' ORDER BY table_name, column_name"
        )
        columns = await cur.fetchall()
    fingerprint = hashlib.sha256(json.dumps(columns).encode()).hexdigest()
    return {"storage": "postgres", "migrations": migrations, "schema_hash": fingerprint}


def _escape_like(term: str) -> str:
    """Escape SQL LIKE/ILIKE wildcards so user input is matched literally (CODE-10, SEC-6)."""
    return term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


_SEARCH_SQL_BASE = (
    "SELECT data FROM requests "
    "WHERE (%s::text IS NULL OR member = %s) "
    "AND (%s::text IS NULL OR data->>'type' = %s) "
    "AND (%s::text[] IS NULL OR EXISTS ("
    "  SELECT 1 FROM unnest(%s::text[]) AS p "
    "  WHERE id ILIKE p ESCAPE '\\' "
    "     OR COALESCE(data->>'type', '') ILIKE p ESCAPE '\\' "
    "     OR COALESCE(data->>'location', '') ILIKE p ESCAPE '\\' "
    "     OR COALESCE(data->>'notes', '') ILIKE p ESCAPE '\\' "
    "     OR COALESCE(data->>'driver', '') ILIKE p ESCAPE '\\' "
    "     OR COALESCE(data->>'driver_name', '') ILIKE p ESCAPE '\\'"
    ")) "
)
_SEARCH_SQL_DESC = _SEARCH_SQL_BASE + "ORDER BY created_at DESC"
_SEARCH_SQL_ASC = _SEARCH_SQL_BASE + "ORDER BY created_at ASC"


class Requests:
    """Help requests, keyed by id."""

    def __init__(self) -> None:
        self._mem: dict[str, dict] = {}

    async def get(self, request_id: str) -> dict | None:
        if not DATABASE_URL:
            row = self._mem.get(request_id)
            return copy.deepcopy(row) if row else None
        async with await connect() as conn:
            cur = await conn.execute("SELECT data FROM requests WHERE id = %s", (request_id,))
            row = await cur.fetchone()
        return row[0] if row else None

    async def list(
        self,
        member: str | None = None,
        terms: list[str] | None = None,
        help_type: str | None = None,
        sort: str = "newest",
    ) -> list[dict]:
        """Filter, search (OR across terms), and sort. member=None means everyone's (dispatchers)."""
        clean_terms = [t.lower() for t in (terms or []) if t]
        if not DATABASE_URL:
            rows = []
            for r in self._mem.values():
                if member is not None and r["member"] != member:
                    continue
                if help_type is not None and r.get("type") != help_type:
                    continue
                if clean_terms:
                    fields = (
                        r.get("id") or "",
                        r.get("type") or "",
                        r.get("location") or "",
                        r.get("notes") or "",
                        r.get("driver") or "",
                        r.get("driver_name") or "",
                    )
                    haystack = " ".join(str(v) for v in fields).lower()
                    if not any(t in haystack for t in clean_terms):
                        continue
                rows.append(r)
            return copy.deepcopy(sorted(rows, key=lambda r: r["created_at"], reverse=(sort != "oldest")))

        patterns = [f"%{_escape_like(t)}%" for t in clean_terms] if clean_terms else None
        sql = _SEARCH_SQL_ASC if sort == "oldest" else _SEARCH_SQL_DESC
        params = (member, member, help_type, help_type, patterns, patterns)
        async with await connect() as conn:
            cur = await conn.execute(sql, params)
            return [row[0] for row in await cur.fetchall()]

    async def put(self, r: dict, only_if_new: bool = False) -> None:
        if not DATABASE_URL:
            if not (only_if_new and r["id"] in self._mem):
                self._mem[r["id"]] = copy.deepcopy(r)
            return
        values = (r["id"], r["member"], r["status"], datetime.fromisoformat(r["created_at"]), json.dumps(r))
        async with await connect() as conn:
            if only_if_new:
                await conn.execute(
                    "INSERT INTO requests (id, member, status, created_at, data) VALUES (%s, %s, %s, %s, %s) "
                    "ON CONFLICT (id) DO NOTHING",
                    values,
                )
            else:
                await conn.execute(
                    "INSERT INTO requests (id, member, status, created_at, data) VALUES (%s, %s, %s, %s, %s) "
                    "ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, data = EXCLUDED.data",
                    values,
                )

    async def clear(self) -> None:
        if not DATABASE_URL:
            self._mem.clear()
            return
        async with await connect() as conn:
            await conn.execute("DELETE FROM requests")


class Drivers:
    """Driver profiles and rating totals, keyed by driver name."""

    def __init__(self) -> None:
        self._mem: dict[str, dict] = {}

    async def get(self, driver_name: str) -> dict | None:
        if not DATABASE_URL:
            row = self._mem.get(driver_name)
            return copy.deepcopy(row) if row else None
        async with await connect() as conn:
            cur = await conn.execute("SELECT data FROM drivers WHERE driver_name = %s", (driver_name,))
            row = await cur.fetchone()
        return row[0] if row else None

    async def all(self) -> list[dict]:
        if not DATABASE_URL:
            return copy.deepcopy(list(self._mem.values()))
        async with await connect() as conn:
            cur = await conn.execute("SELECT data FROM drivers ORDER BY driver_name")
            return [row[0] for row in await cur.fetchall()]

    async def put(self, d: dict, only_if_new: bool = False) -> None:
        if not DATABASE_URL:
            if not (only_if_new and d["driver_name"] in self._mem):
                self._mem[d["driver_name"]] = copy.deepcopy(d)
            return
        async with await connect() as conn:
            if only_if_new:
                await conn.execute(
                    "INSERT INTO drivers (driver_name, data) VALUES (%s, %s) ON CONFLICT DO NOTHING",
                    (d["driver_name"], json.dumps(d)),
                )
            else:
                await conn.execute(
                    "INSERT INTO drivers (driver_name, data) VALUES (%s, %s) "
                    "ON CONFLICT (driver_name) DO UPDATE SET data = EXCLUDED.data",
                    (d["driver_name"], json.dumps(d)),
                )

    async def add_rating(self, driver_name: str, stars: int) -> None:
        """Add one rating to a driver's totals in a single statement, so ratings never get lost."""
        if not DATABASE_URL:
            d = self._mem[driver_name]
            d["total_stars"] += stars
            d["rating_count"] += 1
            return
        async with await connect() as conn:
            await conn.execute(
                "UPDATE drivers SET data = jsonb_set(jsonb_set(data, '{total_stars}', "
                "to_jsonb((data->>'total_stars')::int + %s)), '{rating_count}', "
                "to_jsonb((data->>'rating_count')::int + 1)) WHERE driver_name = %s",
                (stars, driver_name),
            )

    async def clear(self) -> None:
        if not DATABASE_URL:
            self._mem.clear()
            return
        async with await connect() as conn:
            await conn.execute("DELETE FROM drivers")


REQUESTS = Requests()
DRIVERS = Drivers()
