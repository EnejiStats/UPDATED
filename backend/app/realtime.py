"""
realtime.py
===========
Live updates for the dashboards over the existing member socket (/ws/member/{id}).

The database is watched once, centrally, so nothing has to remember to "send" an update:
whoever writes (admin, DCO, supervisor, a background job) the people concerned are told.

    notifications            →  {"type": "notification", ...}   to the recipient
    work, presence, scores   →  {"type": "sync", "topics": [...]} to the supervisor and DCO concerned

A MongoDB change stream is used where the server supports it (replica set / Atlas). On a
stand-alone server the same collections are polled. Each worker process watches for its own
sockets, so several workers need no extra message broker.
"""
from __future__ import annotations

import asyncio
import json
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Iterable, List, Optional, Set

from bson import ObjectId

_database = None
_ws = None
_logger = None
_task: Optional[asyncio.Task] = None
_flush_task: Optional[asyncio.Task] = None
_pending: Dict[str, Set[str]] = {}           # room -> topics waiting to be sent
_dco_cache: Dict[str, tuple] = {}            # dco id -> (expires, supervisor ids, dco aliases)
MODE = "off"                                 # "stream" or "poll", for diagnostics
FLUSH_SECONDS = 1.0
POLL_SECONDS = 2.0

# collection -> topics the dashboards reload when it changes
WATCHED: Dict[str, tuple] = {
    "notifications": ("notifications",),
    "liveness_sessions": ("monitoring",),
    "live_matches": ("monitoring",),
    "stat_drafts": ("monitoring",),
    "matchday_lineups": ("monitoring", "matches"),
    "dco_assignments": ("assignments", "monitoring", "matches"),
    "stats_requests": ("assignments", "matches"),
    "matches": ("assignments", "matches"),
    "supervisor_dco_recruitments": ("matches",),
    "stat_submissions": ("reviews", "earnings", "assignments", "monitoring"),
    "supervisor_payout_requests": ("earnings",),
    "supervisor_chat_messages": ("messages",),
    "dcos": ("team",),
}
_DCO_TOPICS = {"assignments", "messages"}


def setup(main_globals: dict) -> None:
    global _database, _ws, _logger
    _database = main_globals["database"]
    _ws = main_globals.get("ws_manager")
    _logger = main_globals.get("logger")


def _warn(message: str, *args: Any) -> None:
    if _logger is not None:
        _logger.warning(message, *args)


def _text(value: Any) -> str:
    return "" if value is None else str(value).strip()


def _listening() -> bool:
    return bool(_ws) and any(room.startswith("user:") and sockets for room, sockets in _ws.active_connections.items())


def _json(value: Any) -> str:
    def default(item: Any) -> str:
        if isinstance(item, datetime):
            stamp = item if item.tzinfo else item.replace(tzinfo=timezone.utc)
            return stamp.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
        return str(item)

    return json.dumps(value, default=default)


# ── who is concerned ──────────────────────────────────────────
def recipients_of_notification(doc: dict) -> Set[str]:
    """Every identifier a stored notification is addressed to."""
    keys = ("user_id", "unique_id", "player_id", "club_id", "dco_id", "supervisor_id")
    return {_text(doc.get(k)) for k in keys} - {""}


async def _supervisors_of_dco(dco_id: str) -> tuple:
    """(supervisor ids, every id the DCO is known by)."""
    cached = _dco_cache.get(dco_id)
    if cached and cached[0] > time.monotonic():
        return cached[1], cached[2]
    clauses: List[dict] = [{"dco_id": dco_id}, {"user_id": dco_id}]
    if ObjectId.is_valid(dco_id):
        clauses.append({"_id": ObjectId(dco_id)})
    dco = await _database["dcos"].find_one({"$or": clauses}) or {}
    aliases = {_text(dco.get(k)) for k in ("dco_id", "user_id", "_id")} - {""} | {dco_id}
    supervisors = {_text(dco.get("supervisor_id"))} - {""}
    rows = await _database["dco_assignments"].find(
        {"assigned_dco_id": {"$in": list(aliases)}, "status": {"$in": ["assigned", "accepted", "in_progress", "pending_approval"]}},
        {"assigned_supervisor_id": 1}).limit(100).to_list(length=100)
    supervisors |= {_text(r.get("assigned_supervisor_id")) for r in rows} - {""}
    _dco_cache[dco_id] = (time.monotonic() + 10, supervisors, aliases)
    return supervisors, aliases


async def concerned(collection: str, doc: dict) -> Dict[str, Set[str]]:
    """{"supervisors": ids, "dcos": ids} touched by one changed document."""
    supervisors: Set[str] = set()
    dcos: Set[str] = set()

    def take(source: dict) -> None:
        for key in ("supervisor_id", "assigned_supervisor_id"):
            if _text(source.get(key)):
                supervisors.add(_text(source[key]))
        for key in ("dco_id", "assigned_dco_id", "scout_id"):
            if _text(source.get(key)):
                dcos.add(_text(source[key]))

    take(doc)
    if collection == "liveness_sessions" and _text(doc.get("user_id")):
        dcos.add(_text(doc["user_id"]))
    if collection == "stats_requests":
        for child in (doc.get("player_requests") or []) + (doc.get("player_request_states") or []):
            if isinstance(child, dict):
                take(child)
    for value in doc.get("supervisor_ids") or []:
        supervisors.add(_text(value))
    if collection == "matchday_lineups" and _text(doc.get("match_id")):
        rows = await _database["dco_assignments"].find({"match_id": doc["match_id"]}).limit(100).to_list(length=100)
        for row in rows:
            take(row)

    for dco_id in list(dcos):
        found, aliases = await _supervisors_of_dco(dco_id)
        supervisors |= found
        dcos |= aliases
    return {"supervisors": supervisors - {""}, "dcos": dcos - {""}}


# ── sending ───────────────────────────────────────────────────
async def _send_notification(doc: dict) -> None:
    payload = _json({
        "type": "notification", "id": _text(doc.get("_id")), "title": doc.get("title") or "",
        "message": doc.get("message") or "", "kind": doc.get("type") or "",
        "match_id": doc.get("match_id"), "action_url": doc.get("action_url"),
    })
    sent: set = set()
    for identifier in recipients_of_notification(doc):
        for socket in list(_ws.active_connections.get(f"user:{identifier}", [])):
            if id(socket) in sent:          # one person, several identifiers: tell them once
                continue
            sent.add(id(socket))
            await _ws.send_personal_message(payload, socket)


async def handle_change(collection: str, doc: dict, inserted: bool) -> None:
    if not doc or not _listening():
        return
    if collection == "notifications":
        if inserted:
            await _send_notification(doc)
        return
    topics = set(WATCHED.get(collection, ()))
    who = await concerned(collection, doc)
    for identifier in who["supervisors"]:
        _queue(f"user:{identifier}", topics)
    if topics & _DCO_TOPICS:
        for identifier in who["dcos"]:
            _queue(f"user:{identifier}", topics & _DCO_TOPICS)


def _queue(room: str, topics: Iterable[str]) -> None:
    if _ws.active_connections.get(room):
        _pending.setdefault(room, set()).update(topics)


async def _flush_loop() -> None:
    """Changes arriving together (a busy match) are sent as one message."""
    while True:
        await asyncio.sleep(FLUSH_SECONDS)
        if not _pending:
            continue
        batch = dict(_pending)
        _pending.clear()
        for room, topics in batch.items():
            try:
                await _ws.broadcast(_json({"type": "sync", "topics": sorted(topics)}), room)
            except Exception as exc:
                _warn("Live update to %s failed: %s", room, exc)


# ── watching ──────────────────────────────────────────────────
async def _stream() -> None:
    global MODE
    pipeline = [{"$match": {"ns.coll": {"$in": list(WATCHED)},
                            "operationType": {"$in": ["insert", "update", "replace"]}}}]
    async with _database.watch(pipeline, full_document="updateLookup") as changes:
        MODE = "stream"
        async for change in changes:
            try:
                await handle_change(change["ns"]["coll"], change.get("fullDocument") or {},
                                    change["operationType"] == "insert")
            except Exception as exc:
                _warn("Live change could not be processed: %s", exc)


async def _poll() -> None:
    global MODE
    MODE = "poll"
    since = datetime.now(timezone.utc)
    seen: Dict[str, float] = {}
    while True:
        await asyncio.sleep(POLL_SECONDS)
        if not _listening():
            since = datetime.now(timezone.utc)
            continue
        started = datetime.now(timezone.utc)
        window = since - timedelta(seconds=2)
        for name in WATCHED:
            try:
                fields = ("created_at",) if name == "notifications" else ("updated_at", "created_at", "submitted_at")
                rows = await _database[name].find(
                    {"$or": [{field: {"$gt": window}} for field in fields]}).limit(200).to_list(length=200)
                for doc in rows:
                    key = f"{name}:{doc.get('_id')}:{doc.get('updated_at') or doc.get('submitted_at') or doc.get('created_at')}"
                    if key in seen:
                        continue
                    seen[key] = time.monotonic()
                    await handle_change(name, doc, True)
            except Exception as exc:
                _warn("Live polling of %s failed: %s", name, exc)
        since = started
        cutoff = time.monotonic() - 120
        for key in [k for k, at in seen.items() if at < cutoff]:
            seen.pop(key, None)


async def _run() -> None:
    while True:
        try:
            await _stream()
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            if getattr(exc, "code", None) in (40573, 40324) or "replica set" in str(exc).lower():
                _warn("Change streams are not available on this MongoDB server; polling for live updates instead.")
                await _poll()
            _warn("Live update watcher stopped (%s); restarting.", exc)
            await asyncio.sleep(5)


def start() -> None:
    global _task, _flush_task
    if _database is None or _ws is None or (_task and not _task.done()):
        return
    _task = asyncio.create_task(_run())
    _flush_task = asyncio.create_task(_flush_loop())


async def stop() -> None:
    for task in (_task, _flush_task):
        if task:
            task.cancel()
            try:
                await task
            except (asyncio.CancelledError, Exception):
                pass
