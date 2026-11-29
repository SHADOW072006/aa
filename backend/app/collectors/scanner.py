import asyncio
import io
import json
import logging
import re
from collections import Counter
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional, Set

from telethon.errors import ChannelPrivateError, FloodWaitError, UsernameInvalidError, UsernameNotOccupiedError
from telethon.tl.functions.contacts import SearchRequest
from telethon.tl.types import Channel, Chat

from app.classifiers.classifier import classify
from app.classifiers.risk_engine import load_network_context_index, resolve_message_network_signals
from app.core.config import settings
from app.collectors.import_handler import _cached_ocr_bytes, _image_phash_bytes
from app.db.crud import (
    upsert_channel,
    upsert_evidence_message,
    insert_evidence_observation,
)
from app.db.database import get_session
from app.db.models import ChannelScanResult, ScanJob
from app.extractors.identifier_extractor import extract
from app.services.evidence_hashing import compute_media_hash_bytes
from app.services.pivot_service import extract_pivot_candidates, save_pivot_candidates
from app.services.scoring_service import compute_composite_score, save_channel_score

logger = logging.getLogger(__name__)

from app.services.seed_defaults import DEFAULT_SEED_CATALOGUE, DISCOVERY_SEED_CATALOGUE, DISCOVERY_SEED_CATALOGUE

SCAN_MESSAGES_PER_CHANNEL = 1000
SCAN_MAX_CHANNELS_PER_SEED = 15
SCAN_RATE_LIMIT_SECONDS = 1.5
TELEGRAM_CONNECT_TIMEOUT_SECONDS = 20
TELEGRAM_SEARCH_TIMEOUT_SECONDS = 30
# Image-only ads are the majority in this genre — download and OCR a bounded
# number of photos per channel so they reach the classifier instead of
# silently vanishing.
SCAN_OCR_MAX_IMAGES = 20

# Channel-target syntax: t.me link, @username, or bare username. Anything
# else (spaces etc.) is a keyword seed for discovery search.
_CHANNEL_LINK_RE = re.compile(
    r"^(?:https?://)?(?:www\.)?(?:t\.me|telegram\.me)/(?:s/)?(?P<slug>[A-Za-z0-9_]{4,64})/?$",
    re.IGNORECASE,
)
_USERNAME_RE = re.compile(r"^[A-Za-z][A-Za-z0-9_]{3,63}$")


def _parse_channel_target(target: str) -> Optional[str]:
    """Return a channel username only for explicit links (`t.me/...`) or `@handles`."""
    t = (target or "").strip()
    if not t:
        return None
    m = _CHANNEL_LINK_RE.match(t)
    if m:
        return m.group("slug")
    if t.startswith("@"):
        candidate = t[1:]
        if _USERNAME_RE.match(candidate):
            return candidate
    return None

DEFAULT_SEEDS: List[str] = [entry["seed_text"] for entry in DEFAULT_SEED_CATALOGUE]
DISCOVERY_SEEDS: List[str] = [entry["seed_text"] for entry in DISCOVERY_SEED_CATALOGUE]

# Active background tasks keyed by job_id so we can track them
_active_tasks: Dict[int, asyncio.Task] = {}


async def trigger_scan(
    seed_terms: Optional[List[str]] = None,
    mode: str = None,
    profile: str = "illegal_trade",
) -> int:
    """Create a ScanJob and start it in a background task. Returns job_id."""
    effective_mode = mode or settings.SCAN_DEFAULT_MODE
    is_custom = bool(seed_terms)
    if is_custom:
        seeds = list(seed_terms)  # type: ignore[arg-type]
    else:
        # Discovery mode: the seed catalogue file (title-style seeds that
        # actually work against Telegram search).
        seeds = [e["seed_text"] for e in DISCOVERY_SEED_CATALOGUE]

    async with get_session() as db:
        job = ScanJob(
            seed_terms=json.dumps(seeds),
            status="pending",
        )
        db.add(job)
        await db.flush()
        job_id = job.id

    task = asyncio.create_task(
        _run_scan_job(job_id, seeds, mode=effective_mode, profile=profile, is_custom=is_custom)
    )
    _active_tasks[job_id] = task
    task.add_done_callback(lambda t: _active_tasks.pop(job_id, None))
    logger.info("ScanJob %d started with %d seeds (profile=%s, custom=%s)", job_id, len(seeds), profile, is_custom)
    return job_id


async def _run_scan_job(
    job_id: int,
    seeds: List[str],
    mode: str = "review",
    profile: str = "illegal_trade",
    is_custom: bool = False,
) -> None:
    """Main scan coroutine — runs in background."""
    async with get_session() as db:
        result = await db.execute(
            __import__("sqlalchemy").select(ScanJob).where(ScanJob.id == job_id)
        )
        job = result.scalar_one_or_none()
        if not job:
            return
        job.status = "running"
        job.started_at = datetime.utcnow()

    try:
        from app.collectors.telegram_collector import get_collector
        collector = get_collector()
        client = collector.client

        # A background job must not sit at zero progress when the backend was
        # restarted or its Telegram session is disconnected.  Connect using the
        # stored session only: never prompt for an OTP from a scan request.
        if not client.is_connected():
            await asyncio.wait_for(client.connect(), timeout=TELEGRAM_CONNECT_TIMEOUT_SECONDS)
        authorised = await asyncio.wait_for(
            client.is_user_authorized(), timeout=TELEGRAM_CONNECT_TIMEOUT_SECONDS
        )
        if not authorised:
            raise RuntimeError(
                "Telegram session is not authorised. Reconnect the collector from the backend terminal before starting a scan."
            )

        seen_usernames: Set[str] = set()

        # ------------------------------------------------------------------
        # Split targets: channel links / @usernames → deep scan of that exact
        # channel (1000 messages, images OCR'd, connected channels & bots
        # mapped). Everything else → keyword discovery search.
        # ------------------------------------------------------------------
        channel_targets: List[str] = []
        keyword_seeds: List[str] = []
        for t in seeds:
            slug = _parse_channel_target(t)
            if slug is not None and " " not in t.strip():
                channel_targets.append(slug)
            elif t.strip():
                keyword_seeds.append(t.strip())
        if not channel_targets and not keyword_seeds:
            keyword_seeds = [e["seed_text"] for e in DISCOVERY_SEED_CATALOGUE]

        # Thread-safe bump helper — increments atomic job counters
        _bump_lock = asyncio.Lock()

        async def _bump_job(**fields) -> None:
            async with _bump_lock:
                async with get_session() as db:
                    result = await db.execute(
                        __import__("sqlalchemy").select(ScanJob).where(ScanJob.id == job_id)
                    )
                    job = result.scalar_one_or_none()
                    if job:
                        for k, v in fields.items():
                            setattr(job, k, (getattr(job, k) or 0) + v)

        # Semaphore: at most SCAN_CONCURRENT_CHANNELS parallel channel scans
        _ch_sem = asyncio.Semaphore(settings.SCAN_CONCURRENT_CHANNELS)

        async def _scan_channel_safe(slug: str, entity, seed_term: str, deep: bool) -> None:
            """Wrapper — acquires concurrency slot, then scans one channel."""
            async with _ch_sem:
                try:
                    await _scan_one_channel(
                        client, entity, slug, job_id,
                        seed_term=seed_term,
                        query_variant_id=None,
                        mode=mode,
                        deep=deep,
                    )
                except FloodWaitError as fwe:
                    logger.warning("FloodWait scanning @%s — sleeping %ds", slug, fwe.seconds)
                    await asyncio.sleep(fwe.seconds + 5)
                except Exception as exc:
                    logger.warning("Error scanning @%s: %s", slug, exc)

        # ------------------------------------------------------------------
        # Phase A — deep scan of specific channels (link / @username)
        #   Resolve all entities first (sequential, cheap), then scan them
        #   concurrently up to SCAN_CONCURRENT_CHANNELS slots.
        # ------------------------------------------------------------------
        phase_a_tasks: List[asyncio.Task] = []
        for slug in channel_targets:
            if slug.lower() in seen_usernames:
                continue
            seen_usernames.add(slug.lower())
            try:
                entity = await asyncio.wait_for(
                    client.get_entity(slug), timeout=TELEGRAM_SEARCH_TIMEOUT_SECONDS
                )
            except FloodWaitError as fwe:
                logger.warning("FloodWait resolving @%s — sleeping %ds", slug, fwe.seconds)
                await asyncio.sleep(fwe.seconds + 5)
                continue
            except (ChannelPrivateError, UsernameInvalidError, UsernameNotOccupiedError) as exc:
                logger.info("Channel target @%s inaccessible: %s", slug, exc)
                continue
            except Exception as exc:
                logger.warning("Could not resolve @%s: %s", slug, exc)
                continue
            await _bump_job(total_channels_found=1)
            task = asyncio.create_task(_scan_channel_safe(slug, entity, slug, deep=True))
            phase_a_tasks.append(task)
            # Stagger task launches slightly to avoid burst flooding
            await asyncio.sleep(0.3)

        if phase_a_tasks:
            logger.info("Phase A: waiting for %d concurrent channel scan(s)", len(phase_a_tasks))
            await asyncio.gather(*phase_a_tasks, return_exceptions=True)

        # ------------------------------------------------------------------
        # Phase B — keyword discovery search over the seed catalogue
        #   Search is sequential (Telegram search API is a single endpoint),
        #   but all discovered channels from each seed are scanned concurrently.
        # ------------------------------------------------------------------
        for seed in keyword_seeds:
            try:
                found = await _search_channels(client, seed)
                new_chats = [
                    c for c in found
                    if getattr(c, "username", None)
                    and getattr(c, "username", "").lower() not in seen_usernames
                ]
                await _bump_job(total_channels_found=len(new_chats))

                # When a username-shaped seed finds nothing, try a direct resolve
                if not found and _USERNAME_RE.match(seed):
                    try:
                        entity = await asyncio.wait_for(
                            client.get_entity(seed), timeout=TELEGRAM_SEARCH_TIMEOUT_SECONDS
                        )
                        if getattr(entity, "username", None):
                            seen_usernames.add(seed.lower())
                            await _bump_job(total_channels_found=1)
                            task = asyncio.create_task(
                                _scan_channel_safe(seed, entity, seed, deep=True)
                            )
                            await asyncio.gather(task, return_exceptions=True)
                            continue
                    except FloodWaitError as fwe:
                        logger.warning("FloodWait resolving %r — sleeping %ds", seed, fwe.seconds)
                        await asyncio.sleep(fwe.seconds + 5)
                        continue
                    except (ChannelPrivateError, UsernameInvalidError, UsernameNotOccupiedError):
                        pass
                    except Exception as exc:
                        logger.warning("Direct resolve failed for %r: %s", seed, exc)

                # Fan out all chats for this seed concurrently
                seed_tasks: List[asyncio.Task] = []
                for chat in new_chats:
                    username = getattr(chat, "username", None)
                    if not username:
                        continue
                    seen_usernames.add(username.lower())
                    t = asyncio.create_task(_scan_channel_safe(username, chat, seed, deep=False))
                    seed_tasks.append(t)
                    await asyncio.sleep(0.2)  # stagger

                if seed_tasks:
                    logger.info(
                        "Phase B seed=%r: fanning out %d channel scan(s) concurrently",
                        seed, len(seed_tasks),
                    )
                    await asyncio.gather(*seed_tasks, return_exceptions=True)

            except FloodWaitError as fwe:
                logger.warning("FloodWait during scan seed=%s — sleeping %ds", seed, fwe.seconds)
                await asyncio.sleep(fwe.seconds + 5)
            except Exception as exc:
                logger.error("Seed scan error for %r: %s", seed, exc)

        async with get_session() as db:
            result = await db.execute(
                __import__("sqlalchemy").select(ScanJob).where(ScanJob.id == job_id)
            )
            job = result.scalar_one_or_none()
            if job:
                job.status = "done"
                job.finished_at = datetime.utcnow()

        logger.info("ScanJob %d finished. Scanned=%d Flagged=%d",
                    job_id,
                    (await _get_job_field(job_id, "total_channels_scanned")),
                    (await _get_job_field(job_id, "total_flagged")))

    except Exception as exc:
        logger.error("ScanJob %d failed: %s", job_id, exc, exc_info=True)
        async with get_session() as db:
            result = await db.execute(
                __import__("sqlalchemy").select(ScanJob).where(ScanJob.id == job_id)
            )
            job = result.scalar_one_or_none()
            if job:
                job.status = "failed"
                job.error = str(exc)
                job.finished_at = datetime.utcnow()


async def _get_job_field(job_id: int, field: str) -> int:
    async with get_session() as db:
        from sqlalchemy import select
        result = await db.execute(select(ScanJob).where(ScanJob.id == job_id))
        job = result.scalar_one_or_none()
        return getattr(job, field, 0) if job else 0


_SEARCH_FILLER_TOKENS = frozenset({
    "sale", "for", "buy", "sell", "available", "supply", "supplies", "store",
    "shop", "club", "tools", "service", "services", "india", "indian", "online",
    "live", "bulk", "wholesale", "wanted", "needed", "required", "daily",
    "payment", "metal", "delivery", "home", "cod", "chahiye", "hai", "bina",
    "par", "ke", "sath", "me", "ki", "ka", "on", "with", "and", "or",
})

# Explicit contraband terms censored by Telegram's directory search (sensitive_enabled=False)
# mapped to verified Telegram-searchable Hinglish/euphemistic equivalents.
_TELEGRAM_SAFE_SYNONYMS: Dict[str, List[str]] = {
    "arms": ["air gun", "kartoos", "bandook", "tactical gear", "hathiyar", "katta"],
    "drugs": ["charas", "afeem", "chill zone", "party supplies", "green vibes", "cough syrup"],
    "synthetic_drugs": ["brown sugar", "smack", "chitta", "nasha", "cough syrup", "corex"],
    "cards": ["bins", "otp bot", "flash usdt", "payin", "payout"],
    "mules": ["gaming fund", "payin", "payout", "khata", "mule"],
    "fake_docs": ["document editing", "aadhar", "pan card", "marksheet", "driving licence"],
    "sim": ["sim wholesale", "bulk sim", "number sale", "otp bot"],
}

_TOKEN_TO_SYNONYM_GROUP: Dict[str, str] = {
    **{t: "arms" for t in (
        "ak47", "rifle", "assault", "pistol", "revolver", "handgun", "shotgun",
        "carbine", "gun", "weapon", "weapons", "firearm", "firearms", "ammo",
        "ammunition", "bullets", "cartridges", "katta", "tamancha", "mauser",
        "glock", "beretta", "silencer", "suppressor", "bore", "hathiyar",
    )},
    **{t: "drugs" for t in (
        "ganja", "cannabis", "marijuana", "weed", "hash", "hashish",
        "hydroponic", "kush", "psilocybin", "mushrooms", "opium", "poppy",
    )},
    **{t: "synthetic_drugs" for t in (
        "heroin", "cocaine", "coke", "mdma", "molly", "ecstasy", "meth",
        "methamphetamine", "lsd", "blotter", "ketamine", "amphetamine",
        "fentanyl", "morphine", "codeine", "phensedyl", "tramadol", "alprazolam",
    )},
    **{t: "cards" for t in (
        "carding", "cvv", "dump", "dumps", "fullz", "skimmer", "cloned", "msr605", "vbv",
    )},
    **{t: "mules" for t in (
        "mule", "bank", "account", "cashout", "netbanking", "payin", "payout", "usdt", "upi",
    )},
    **{t: "fake_docs" for t in (
        "passport", "forged", "fake", "certificate", "degree", "marksheet",
        "aadhar", "aadhaar", "pan", "licence", "license", "voter",
    )},
    **{t: "sim" for t in ("sim", "esim", "burner", "otp")},
}


_TELEGRAM_CENSORED_TOKENS = frozenset({
    "ak47", "assault", "rifle", "pistol", "revolver", "handgun", "shotgun",
    "carbine", "gun", "weapon", "weapons", "firearm", "firearms", "ammo",
    "ammunition", "bullets", "cartridges", "ganja", "cannabis", "marijuana",
    "weed", "hashish", "carding", "cvv", "dump", "dumps", "fullz", "cashout",
    "passport",
})


def _build_search_queries(seed: str) -> List[str]:
    """Build ordered fallback queries when an exact multi-word seed returns 0 Telegram chats."""
    raw = " ".join((seed or "").strip().split())
    if not raw:
        return []

    queries: List[str] = [raw]
    seen = {raw.lower()}

    def _add(q: str) -> None:
        cleaned = " ".join(q.strip().split())
        if cleaned and len(cleaned) >= 3 and cleaned.lower() not in seen:
            seen.add(cleaned.lower())
            queries.append(cleaned)

    words = raw.split()
    lower_words = [w.lower() for w in words]

    # 1) Strip trailing generic/filler modifiers ("chill zone supplies" -> "chill zone")
    trimmed = list(words)
    while len(trimmed) > 1 and trimmed[-1].lower() in _SEARCH_FILLER_TOKENS:
        trimmed.pop()
    if 1 <= len(trimmed) <= 2 and any(w.lower() not in _TELEGRAM_CENSORED_TOKENS for w in trimmed):
        _add(" ".join(trimmed))

    # 2) Strip all filler tokens for short core phrase, prioritizing unblocked words first
    core_words = [w for w in words if w.lower() not in _SEARCH_FILLER_TOKENS]
    unblocked_core = [w for w in core_words if w.lower() not in _TELEGRAM_CENSORED_TOKENS]
    for tok in sorted(unblocked_core, key=len, reverse=True)[:2]:
        if len(tok) >= 4:
            _add(tok)
    if len(unblocked_core) >= 2:
        _add(" ".join(unblocked_core[:2]))

    # 3) Verified Telegram-searchable synonyms for censored explicit contraband terms
    matched_groups: List[str] = []
    for tok in lower_words:
        grp = _TOKEN_TO_SYNONYM_GROUP.get(tok.lstrip("#@"))
        if grp and grp not in matched_groups:
            matched_groups.append(grp)
    for grp in matched_groups:
        for syn in _TELEGRAM_SAFE_SYNONYMS.get(grp, []):
            _add(syn)

    return queries


async def _search_channels(client, seed: str) -> List:
    queries = _build_search_queries(seed)
    collected_by_username: Dict[str, Any] = {}

    for idx, q in enumerate(queries[:7]):
        if idx > 0:
            await asyncio.sleep(0.45)
        try:
            result = await asyncio.wait_for(
                client(SearchRequest(q=q, limit=SCAN_MAX_CHANNELS_PER_SEED)),
                timeout=TELEGRAM_SEARCH_TIMEOUT_SECONDS,
            )
        except FloodWaitError:
            if idx == 0 or not collected_by_username:
                raise
            break
        chats = getattr(result, "chats", [])
        for c in chats:
            uname = getattr(c, "username", None)
            if isinstance(c, (Channel, Chat)) and uname:
                key = uname.lower()
                if key not in collected_by_username:
                    collected_by_username[key] = c
        # If exact query (or cumulative fallbacks) yielded solid matches, stop early
        if len(collected_by_username) >= (5 if idx == 0 else 6):
            break

    if len(collected_by_username) > 0 and queries and len(queries) > 1:
        logger.debug("Search %r resolved %d channels across fallback queries", seed, len(collected_by_username))

    return list(collected_by_username.values())[:SCAN_MAX_CHANNELS_PER_SEED]


async def _deep_network_crawl(client, connected_nodes: Dict[str, list]) -> Dict[str, List[Dict[str, Any]]]:
    """
    Resolve the target channel's connected network against Telegram:
    linked channels and bot handles become verified entries (username, title,
    telegram id). Rate-limited, FloodWait-safe, bounded at 25 lookups.
    """
    targets: List[tuple[str, str]] = [
        (c, "channel") for c in connected_nodes.get("channels", [])[:20]
    ]
    targets += [
        (h, "bot") for h in connected_nodes.get("bots", [])[:10]
    ]
    resolved: Dict[str, List[Dict[str, Any]]] = {"channels": [], "bots": []}
    for slug, kind in targets:
        try:
            entity = await asyncio.wait_for(client.get_entity(slug), timeout=15)
            entry = {
                "username": getattr(entity, "username", None) or slug,
                "title": getattr(entity, "title", None) or "",
                "telegram_id": getattr(entity, "id", None),
                "members": getattr(entity, "participants_count", None),
            }
            resolved.setdefault(kind if kind in ("channels", "bots") else "channels", []).append(entry)
        except FloodWaitError as fwe:
            await asyncio.sleep(min(fwe.seconds, 60) + 2)
        except Exception:
            continue
        await asyncio.sleep(1.0)
    return resolved


async def _scan_one_channel(
    client,
    chat,
    seed: str,
    job_id: int,
    *,
    seed_term: Optional[str] = None,
    query_variant_id: Optional[int] = None,
    mode: str = "review",
    deep: bool = False,
) -> bool:
    """
    Scan a single channel.

    Returns True if the channel was newly added to the watchlist, False
    otherwise.  This allows callers to track channels_added_count.
    """
    username = chat.username
    title = getattr(chat, "title", None)
    tg_id = getattr(chat, "id", None)
    member_count = getattr(chat, "participants_count", None)
    is_verified = bool(getattr(chat, "verified", False))
    is_scam = bool(getattr(chat, "scam", False))
    invite_link = f"https://t.me/{username}" if username else None
    channel_desc = getattr(chat, "about", None)

    # Normalise seed_term fallback
    effective_seed_term = seed_term if seed_term is not None else seed

    # Channel storefront context (public title/bio) used to corroborate CTA/handle
    # posts inside channels whose bio/title itself advertises contraband.
    profile_text = " ".join(filter(None, [title, channel_desc])).strip()
    profile_cls = classify(profile_text) if profile_text else None
    has_illicit_profile = bool(profile_cls and profile_cls.categories)

    # Check if already in watchlist and snapshot graph/network scoring context once
    from sqlalchemy import select
    async with get_session() as db:
        from app.db.models import Channel as DBChannel
        existing_ch = (await db.execute(
            select(DBChannel).where(DBChannel.username == username)
        )).scalar_one_or_none()
        net_ctx_index = await load_network_context_index(db)
    already_monitored = existing_ch is not None and existing_ch.is_active
    profile_has_contact = bool(extract(profile_text)) if profile_text else False

    scores: List[float] = []
    flagged_scores: List[float] = []
    high_count = 0
    medium_count = 0
    category_counter: Counter = Counter()
    identifier_counter: Counter = Counter()
    sample_msgs: List[dict] = []

    # Per-message evidence tracking
    evidence_rows: List[dict] = []  # for composite scoring later

    # Connecting nodes discovery
    connected_channels: Set[str] = set()
    connected_handles: Set[str] = set()
    connected_phones: Set[str] = set()
    connected_upis: Set[str] = set()
    connected_wallets: Set[str] = set()
    connected_urls: Set[str] = set()

    # We need a scan_result_id before we can link evidence rows, so we
    # collect evidence data during the message loop and persist it after
    # scan_result is flushed.
    pending_evidence: List[dict] = []

    try:
        ocr_budget = SCAN_OCR_MAX_IMAGES
        max_seen_msg_id = 0

        # Collect messages and download bounded photos into RAM first so pagination never
        # stalls waiting on OCR inference and no scan image files are left on disk.
        collected_msgs: List[Dict[str, Any]] = []
        async for msg in client.iter_messages(username, limit=SCAN_MESSAGES_PER_CHANNEL):
            raw_msg_id = getattr(msg, "id", None)
            if isinstance(raw_msg_id, int) and raw_msg_id > max_seen_msg_id:
                max_seen_msg_id = raw_msg_id
            text = (getattr(msg, "message", None) or "").strip()
            photo = getattr(msg, "photo", None)
            image_bytes: Optional[bytes] = None
            media_hash: Optional[str] = None
            phash: Optional[str] = None

            # Reserve OCR budget for image-only posters or short captions lacking identifiers.
            text_has_rich_context = len(text) >= 120 and bool(extract(text))
            if photo is not None and ocr_budget > 0 and not text_has_rich_context:
                ocr_budget -= 1
                try:
                    buf = io.BytesIO()
                    await client.download_media(msg, file=buf)
                    raw_bytes = buf.getvalue()
                    if raw_bytes:
                        image_bytes = raw_bytes
                        media_hash = compute_media_hash_bytes(image_bytes)
                        phash = _image_phash_bytes(image_bytes)
                except FloodWaitError:
                    raise
                except Exception as exc:
                    logger.debug("Media download failed for @%s msg=%s: %s", username, getattr(msg, "id", "?"), exc)

            collected_msgs.append({
                "msg": msg,
                "text": text,
                "image_bytes": image_bytes,
                "media_hash": media_hash,
                "phash": phash,
                "ocr_text": None,
            })

        # Run OCR concurrently (bounded) across in-memory images, freeing buffers immediately.
        ocr_items = [item for item in collected_msgs if item["image_bytes"] is not None]
        if ocr_items:
            sem = asyncio.Semaphore(settings.SCAN_CONCURRENT_MESSAGES)

            async def _run_item_ocr(item: Dict[str, Any]) -> None:
                async with sem:
                    try:
                        img_bytes = item.get("image_bytes")
                        if img_bytes:
                            res = await _cached_ocr_bytes(img_bytes, item["media_hash"])
                            item["ocr_text"] = (res or "").strip() or None
                    except Exception as exc:
                        logger.debug(
                            "Media OCR failed for @%s msg=%s: %s",
                            username,
                            getattr(item["msg"], "id", "?"),
                            exc,
                        )
                    finally:
                        item["image_bytes"] = None

            await asyncio.gather(*(_run_item_ocr(item) for item in ocr_items))

        for item in collected_msgs:
            msg = item["msg"]
            text = item["text"]
            ocr_text = item["ocr_text"]
            media_hash = item["media_hash"]
            phash = item["phash"]

            combined_text = " ".join(filter(None, [text, ocr_text]))
            if not combined_text.strip():
                continue

            # Forward source
            fwd_source = None
            fwd_name = None
            fwd_channel_id = None
            if hasattr(msg, "fwd_from") and msg.fwd_from:
                fwd_name = getattr(msg.fwd_from, "from_name", None)
                fwd_channel_id = getattr(msg.fwd_from, "channel_id", None)
                if fwd_name:
                    fwd_source = fwd_name
                    connected_channels.add(fwd_source)
                elif fwd_channel_id:
                    fwd_source = f"channel_{fwd_channel_id}"

            extracted_idents = extract(combined_text)
            net_signals = resolve_message_network_signals(
                net_ctx_index,
                channel_username=username,
                channel_id=existing_ch.id if existing_ch else None,
                text=text,
                extracted_idents=extracted_idents,
                phash=phash,
                fwd_from_name=fwd_name,
                fwd_channel_id=fwd_channel_id,
            )
            classify_ctx = {
                "caption_text": text,
                "ocr_text": ocr_text,
                "bio_has_contact": (not extracted_idents and profile_has_contact),
                **net_signals,
            }
            r = classify(combined_text, context=classify_ctx)
            if has_illicit_profile and not r.is_flagged and (extracted_idents or "@" in combined_text):
                corroborated = classify(f"{profile_text} | {combined_text}", context=classify_ctx)
                if corroborated.score > r.score:
                    r = corroborated
            scores.append(r.score)
            if r.is_flagged:
                flagged_scores.append(r.score)

            if r.risk_level == "HIGH":
                high_count += 1
            elif r.risk_level == "MEDIUM":
                medium_count += 1

            for cat in r.categories:
                category_counter[cat] += 1

            msg_idents = [{"type": i.type, "value": i.value} for i in extracted_idents]
            for ident in extracted_idents:
                identifier_counter[(ident.type, ident.normalised)] += 1
                if ident.type == "phone":
                    connected_phones.add(ident.normalised)
                elif ident.type == "upi":
                    connected_upis.add(ident.normalised)
                elif ident.type in ("wallet_btc", "wallet_eth", "wallet_usdt", "bank_account"):
                    connected_wallets.add(f"{ident.type}:{ident.normalised}")
                elif ident.type == "handle":
                    norm_h = ident.normalised.lstrip("@")
                    if norm_h.lower() != (username or "").lower():
                        connected_handles.add(norm_h)
                elif ident.type == "url":
                    # Check if it's a telegram channel link
                    tme_match = __import__("re").search(r"t\.me/([a-zA-Z0-9_+]{4,32})", ident.value, __import__("re").IGNORECASE)
                    if tme_match:
                        tme_ch = tme_match.group(1)
                        if tme_ch.lower() != (username or "").lower() and not tme_ch.startswith("joinchat"):
                            connected_channels.add(tme_ch)
                    else:
                        connected_urls.add(ident.value[:60])

            if r.is_flagged:
                msg_date = getattr(msg, "date", None)
                matched_terms = [t["term"] for t in r.evidence.get("matched_terms", [])] if r.evidence else []
                sender_user = getattr(msg.sender, "username", None) if hasattr(msg, "sender") and msg.sender else None
                display_text = text or (f"[OCR] {ocr_text}" if ocr_text else "")
                sample_msgs.append({
                    "id": getattr(msg, "id", None),
                    "date": msg_date.isoformat() if msg_date else None,
                    "text": display_text[:800],
                    "ocr_text": ocr_text,
                    "score": round(r.score, 4),
                    "risk_points": r.risk_points,
                    "risk_tier": r.risk_tier,
                    "risk_engine": r.risk_engine,
                    "categories": r.categories,
                    "risk_level": r.risk_level,
                    "matched_terms": matched_terms,
                    "identifiers": msg_idents,
                    "views": getattr(msg, "views", None),
                    "forwards": getattr(msg, "forwards", None),
                    "fwd_source": fwd_source,
                    "sender_username": sender_user,
                    "media_hash": media_hash,
                })

            # Collect evidence for messages above threshold (Requirements: 3.1)
            # Evidence policy: deep scans capture EVERY classified message —
            # links, phones and contact infrastructure in low-score posts are
            # exactly what investigators need. Discovery scans stay light
            # (score >= 0.3) to keep breadth-first runs fast.
            if deep or r.score >= 0.3:
                message_id = getattr(msg, "id", None)
                pending_evidence.append({
                    "telegram_message_id": message_id,
                    "raw_text": text,
                    "ocr_text": ocr_text,
                    "media_path": None,  # photos stay in RAM; hash identifies the media
                    "media_hash": media_hash,
                    "phash": phash,
                    "identifiers": json.dumps(msg_idents),
                    "normalised_text": r.normalised_text,
                    "classifier_score": r.score,
                    "risk_level": r.risk_level,
                    "severity_tier": r.severity_tier,
                    "categories": json.dumps(r.categories),
                    "matched_terms": json.dumps(r.matched_terms),
                    "seed_term": effective_seed_term,
                    "query_variant_id": query_variant_id,
                })

    except (ChannelPrivateError, UsernameInvalidError, UsernameNotOccupiedError) as exc:
        logger.debug("Cannot scan @%s: %s", username, exc)
        return False
    except FloodWaitError:
        raise
    except Exception as exc:
        logger.warning("Error scanning @%s: %s", username, exc)

    messages_scanned = len(scores)
    flagged_count = high_count + medium_count
    avg_score = round(sum(scores) / len(scores), 4) if scores else 0.0
    # Label decisions use the flagged-message average: the mean over ALL
    # messages dilutes on deep scans (mostly-benign chatter drags a
    # trafficking channel's average toward 0), so channels with several
    # HIGH intercepts still displayed LOW.
    flagged_avg = (
        round(sum(flagged_scores) / len(flagged_scores), 4)
        if flagged_scores else avg_score
    )

    # Determine channel-level risk and severity tier
    from app.classifiers.classifier import CRITICAL_CATEGORIES, HIGH_CATEGORIES, PETTY_CATEGORIES

    top_categories = [cat for cat, _ in category_counter.most_common(8)]
    is_channel_serious = any(c in CRITICAL_CATEGORIES or c in HIGH_CATEGORIES for c in top_categories)

    # Align channel-level severity & risk with the 30-Point Risk Engine
    flagged_pts = round(flagged_avg * 30.0, 2)
    _only_petty = (
        bool(top_categories)
        and all(c in PETTY_CATEGORIES for c in top_categories)
    )

    if any(c in CRITICAL_CATEGORIES for c in top_categories) and flagged_pts >= 18.0:
        channel_severity = "CRITICAL"
        channel_risk = "HIGH"
    elif flagged_pts >= 24.0 and high_count >= 1:
        channel_severity = "CRITICAL"
        channel_risk = "HIGH"
    elif any(c in HIGH_CATEGORIES for c in top_categories) and (flagged_pts >= 18.0 or high_count >= 1):
        channel_severity = "HIGH"
        channel_risk = "HIGH"
    elif flagged_pts >= 18.0 and (high_count >= 1 or medium_count >= 2):
        channel_severity = "HIGH"
        channel_risk = "HIGH"
    elif _only_petty:
        channel_severity = "PETTY"
        channel_risk = "LOW"
    elif flagged_pts >= 10.5 or medium_count >= 1 or high_count >= 1:
        channel_severity = "HIGH" if any(c in HIGH_CATEGORIES for c in top_categories) else "MEDIUM"
        channel_risk = "MEDIUM"
    else:
        channel_severity = "LOW"
        channel_risk = "LOW"

    top_identifiers = [
        {"type": t, "value": v}
        for (t, v), _ in identifier_counter.most_common(40)
    ]
    # Keep top 40 sample messages by score
    sample_msgs.sort(key=lambda x: x["score"], reverse=True)
    sample_msgs = sample_msgs[:40]

    connected_nodes_dict = {
        "channels": sorted(list(connected_channels))[:20],
        "bots": sorted([h for h in connected_handles if str(h).lower().endswith("bot")])[:20],
        "handles": sorted([h for h in connected_handles if not str(h).lower().endswith("bot")])[:20],
        "phones": sorted(list(connected_phones))[:20],
        "upis": sorted(list(connected_upis))[:20],
        "wallets": sorted(list(connected_wallets))[:20],
        "urls": sorted(list(connected_urls))[:20],
    }

    channel_added_to_watchlist = False

    async with get_session() as db:
        scan_result = ChannelScanResult(
            scan_job_id=job_id,
            channel_username=username,
            channel_title=title,
            channel_description=channel_desc,
            telegram_id=tg_id,
            member_count=member_count,
            is_verified=is_verified,
            is_scam=is_scam,
            invite_link=invite_link,
            messages_scanned=messages_scanned,
            flagged_count=flagged_count,
            high_count=high_count,
            medium_count=medium_count,
            avg_score=avg_score,
            top_categories=json.dumps(top_categories),
            top_identifiers=json.dumps(top_identifiers),
            sample_messages=json.dumps(sample_msgs),
            connected_nodes=json.dumps(connected_nodes_dict),
            risk_level=channel_risk,
            severity_tier=channel_severity,
            is_serious=is_channel_serious,
            seed_term=seed,
            already_monitored=already_monitored,
            last_scanned_msg_id=max_seen_msg_id,
        )
        db.add(scan_result)
        await db.flush()

        channel_scan_result_id = scan_result.id

        # Auto-add: only in auto mode with sufficient evidence.
        # In review mode the analyst decides from the scan results page.
        _serious_enough = (
            channel_risk in ("HIGH", "MEDIUM")
            and high_count >= settings.SCAN_AUTO_ADD_MIN_HIGH_MSGS
            and channel_severity not in ("PETTY",)
        )
        if mode == "auto" and _serious_enough and not already_monitored:
            from app.db.crud import seed_channel_from_scan

            ch = await upsert_channel(db, username=username, telegram_id=tg_id, title=title)
            await seed_channel_from_scan(db, ch, scan_result)
            channel_added_to_watchlist = True
            logger.info(
                "AUTO-ADDED @%s (risk=%s, high_msgs=%d, severity=%s)",
                username, channel_risk, high_count, channel_severity,
            )
        elif already_monitored and existing_ch is not None:
            from app.db.crud import seed_channel_from_scan

            mon_ch = (
                await db.execute(select(DBChannel).where(DBChannel.id == existing_ch.id))
            ).scalar_one_or_none()
            if mon_ch is not None:
                await seed_channel_from_scan(db, mon_ch, scan_result)
        elif channel_risk in ("HIGH", "MEDIUM") and not already_monitored:
            logger.info(
                "REVIEW-PENDING @%s (risk=%s, high_msgs=%d, severity=%s, mode=%s)",
                username, channel_risk, high_count, channel_severity, mode,
            )

        # Update job counters
        from sqlalchemy import select, update
        await db.execute(
            update(ScanJob)
            .where(ScanJob.id == job_id)
            .values(
                total_channels_scanned=ScanJob.total_channels_scanned + 1,
                total_messages_scanned=ScanJob.total_messages_scanned + messages_scanned,
                total_flagged=ScanJob.total_flagged + flagged_count,
            )
        )

        # ------------------------------------------------------------------
        # Requirement 3.1 — persist per-message evidence
        # Requirement 3.2 — extract and save pivot candidates per message
        # ------------------------------------------------------------------
        saved_evidence_list: List[dict] = []

        for ev in pending_evidence:
            message_id = ev["telegram_message_id"]
            normalised_text = ev["normalised_text"] or ""

            try:
                ev_msg = await upsert_evidence_message(
                    db,
                    channel_username=username,
                    telegram_message_id=message_id,
                    raw_text=ev["raw_text"],
                    ocr_text=ev.get("ocr_text"),
                    extracted_identifiers=ev.get("identifiers"),
                    media_path=ev.get("media_path"),
                    media_hash=ev.get("media_hash"),
                    normalised_text=ev["normalised_text"],
                    message_timestamp=ev.get("message_timestamp"),
                    ocr_outcome="success" if ev.get("ocr_text") else ("skipped" if ev.get("media_hash") else "not_applicable"),
                )
                obs = await insert_evidence_observation(
                    db,
                    evidence_message_id=ev_msg.id,
                    source_type="scheduled_scan",
                    score=ev["classifier_score"],
                    risk_level=ev["risk_level"],
                    severity_tier=ev["severity_tier"],
                    scan_job_id=job_id,
                    channel_scan_result_id=channel_scan_result_id,
                    query_variant_id=ev["query_variant_id"],
                    categories=ev["categories"],
                    matched_terms=ev["matched_terms"],
                )
                # Accumulate evidence data for composite scoring
                saved_evidence_list.append({
                    "classifier_score": ev["classifier_score"],
                    "risk_level": ev["risk_level"],
                    "severity_tier": ev["severity_tier"],
                })
            except Exception as exc:
                logger.warning(
                    "Failed to save evidence_v2 for @%s msg_id=%s: %s",
                    username, message_id, exc,
                )
                continue

            # Pivot candidate extraction (Requirement 3.2, 4.1)
            try:
                pivot_candidates = extract_pivot_candidates(normalised_text, username)
                if pivot_candidates:
                    await save_pivot_candidates(
                        db,
                        candidates=pivot_candidates,
                        source_channel_username=username,
                        source_scan_result_id=channel_scan_result_id,
                    )
            except Exception as exc:
                logger.warning(
                    "Failed to save pivot candidates for @%s msg_id=%s: %s",
                    username, message_id, exc,
                )

        # ------------------------------------------------------------------
        # Requirement 5.1 — composite scoring at end of channel scan
        # ------------------------------------------------------------------
        try:
            # Count approved pivots for this channel's scan result
            from app.db.models import PivotCandidate
            from sqlalchemy import select as sa_select
            approved_pivot_result = await db.execute(
                sa_select(PivotCandidate).where(
                    PivotCandidate.source_scan_result_id == channel_scan_result_id,
                    PivotCandidate.status == "approved",
                )
            )
            approved_pivots = approved_pivot_result.scalars().all()

            score_dict = compute_composite_score(
                saved_evidence_list,
                valid_pivot_count=len(approved_pivots),
            )
            await save_channel_score(
                db,
                channel_scan_result_id=channel_scan_result_id,
                score_dict=score_dict,
            )
        except Exception as exc:
            logger.warning(
                "Failed to compute/save composite score for @%s (result_id=%s): %s",
                username, channel_scan_result_id, exc,
            )

        # ------------------------------------------------------------------
        # Deep mode — verify and map the channel's connected network:
        # linked channels and bot handles are resolved against Telegram and
        # recorded on the scan result (the syndicate map for this target).
        # ------------------------------------------------------------------
        if deep:
            try:
                resolved = await _deep_network_crawl(client, connected_nodes_dict)
                connected_nodes_dict["bots"] = sorted(
                    {b["username"] for b in resolved.get("bots", [])}
                    | set(connected_nodes_dict.get("bots", []))
                )[:20]
                resolved_chs = {c["username"] for c in resolved.get("channels", [])}
                connected_nodes_dict["channels"] = sorted(
                    set(connected_nodes_dict.get("channels", [])) | resolved_chs
                )[:20]
                await db.execute(
                    __import__("sqlalchemy").update(ChannelScanResult)
                    .where(ChannelScanResult.id == channel_scan_result_id)
                    .values(connected_nodes=json.dumps(connected_nodes_dict))
                )
                for c in resolved.get("channels", []):
                    await upsert_channel(db, username=c["username"],
                                         telegram_id=c.get("telegram_id"), title=c.get("title"))
                logger.info(
                    "Deep network crawl @%s: %d linked channels, %d bots resolved",
                    username, len(resolved.get("channels", [])), len(resolved.get("bots", [])),
                )
            except Exception as exc:
                logger.warning("Deep network crawl failed for @%s: %s", username, exc)

    logger.info(
        "Scanned @%s: %d msgs, %d flagged, risk=%s, seed=%r",
        username, messages_scanned, flagged_count, channel_risk, seed,
    )

    return channel_added_to_watchlist
