"""
30-Point Granular Risk Engine (risk_30pt_v1).

Implements exact 5-module scoring out of 30.00 points:
  A. Trade & Transaction Intent          (8.00 pts max, 26.7%)
  B. Obfuscation & Evasion Tricks        (7.00 pts max, 23.3%)
  C. Payment & Contact Funnel            (6.00 pts max, 20.0%)
  D. Network & Syndicate Links           (5.00 pts max, 16.7%)
  E. Logistics & Context Verification    (4.00 pts max, 13.3%, floored at 0.00 after guardrails)

Severity Thresholds:
  CRITICAL : 24.00 - 30.00 pts (80% - 100%), hits in >= 4/5 sub-categories
             (or >= 18.00 pts with a CRITICAL_CATEGORIES tag)
  HIGH     : 18.00 - 23.99 pts (60% - 79.9%), hits in >= 3 sub-categories incl. A + (C or D)
  MEDIUM   : 10.50 - 17.99 pts (35% - 59.9%)
  LOW      :  0.00 - 10.49 pts ( 0% - 34.9%), storable only if >= 9.00 pts (30%)
"""

from __future__ import annotations

import re
import unicodedata
from typing import Any, Dict, Iterable, List, Optional, Sequence, Set, Tuple

import emoji as emoji_lib

from app.extractors.normaliser import CONFUSABLE_MAP

# ---------------------------------------------------------------------------
# Sub-Category A patterns (Trade & Transaction Intent - 8.00 pts max)
# ---------------------------------------------------------------------------
_A1_EXPLICIT_SALE_RENT_RE = re.compile(
    r"(?<!\w)(?:"
    r"for\s+sale|on\s+rent|for\s+rent|rent\s+par|kiraye(?:\s+par)?|kiraya|"
    r"bikau|wholesale|bulk\s+order|bulk\s+me|selling|sell|buy\s+now|order\s+now|"
    r"sale\b|बिकाऊ(?:\s+है)?|किराए(?:\s+पर)?|थोक(?:\s+में)?|बेचना\s+है|खरीदें"
    r")(?!\w)",
    re.IGNORECASE,
)

_A2_BUYER_RECRUITMENT_RE = re.compile(
    r"(?<!\w)(?:"
    r"(?:need|wanted|required)\s+(?:\w+\s+){0,3}(?:accounts?|upi|atm|sim\b|bank\s+kit|debit\s+card|credit\s+card)|"
    r"chahiye|wanted|required|चाहिए|तुरंत\s+चाहिए"
    r")(?!\w)",
    re.IGNORECASE,
)

_A3_PRICE_RATE_SPLIT_RE = re.compile(
    r"(?<!\w)(?:"
    r"rates?|price|prices|token\s+advance|"
    r"\d+\s*[-–/]\s*\d+(?:\s*split)?|50[-/\s]50|profit\s+split|"
    r"\d+(?:\.\d+)?\s*%?\s*(?:commission|cut)|commission|कमीशन"
    r")(?!\w)|(?:₹|rs\.?|inr)\s*\d+",
    re.IGNORECASE,
)

_A4_URGENCY_STOCK_RE = re.compile(
    r"(?<!\w)(?:"
    r"fresh\s+stock|ready\s+to\s+use|limited\s+slots?|urgent|hurry|"
    r"live\s+video\s+verification|video\s+verification|available\s+hai|"
    r"ready\s+stock|stock\s+available|उपलब्ध\s+है|तुरंत"
    r")(?!\w)",
    re.IGNORECASE,
)

# ---------------------------------------------------------------------------
# Sub-Category B patterns (Obfuscation & Evasion Tricks - 7.00 pts max)
# ---------------------------------------------------------------------------
_ZERO_WIDTH_RE = re.compile(r"[\u200b-\u200f\u00ad\u2060\ufeff]")
_FANCY_MATH_UNICODE_RE = re.compile(r"[\U0001D400-\U0001D7FF]")
_CONFUSABLE_CHARS = frozenset(CONFUSABLE_MAP.keys())

_DOT_SPLIT_RE = re.compile(
    r"(?<![A-Za-z0-9./])(?:[A-Za-z]\.){2,}[A-Za-z](?![A-Za-z0-9.])"
)
_SPACE_SPLIT_RE = re.compile(
    r"(?<![A-Za-z])(?:[A-Za-z]\s+){2,}[A-Za-z](?![A-Za-z])"
)

_LEET_SAFE_WHITELIST = frozenset({
    "24x7", "mp3", "mp4", "m4a", "h2h", "f2f", "b2b", "b2c", "p2p",
    "v1", "v2", "v3", "3d", "4g", "5g", "covid19", "ak47", "trc20", "erc20",
})
_LEET_SYMBOL_WORD_RE = re.compile(r"^(?=.*[A-Za-z])(?=.*[@!$])[A-Za-z0-9@!$]{3,}$")
_LEET_DIGIT_WORD_RE = re.compile(r"^[A-Za-z]+[01357]+[A-Za-z][A-Za-z0-9]*$")

# Exact DEA / Pune Police coded emoji combinations
_CODED_EMOJI_PAIR_STRINGS = (
    "❄️👃", "👃❄️",
    "🧸🔫", "🔫🧸",
    "📶📲", "📲📶",
    "🍀😮‍💨", "😮‍💨🍀", "🍀😮💨", "😮💨🍀",
    "🍁🍁",
    "🍃🏔️", "🏔️🍃",
)

# ---------------------------------------------------------------------------
# Sub-Category C patterns (Payment & Contact Funnel - 6.00 pts max)
# ---------------------------------------------------------------------------
_FINANCIAL_IDENT_TYPES = frozenset({
    "upi", "ifsc", "wallet_btc", "wallet_eth", "wallet_usdt", "bank_account", "bank_card",
})
_WHATSAPP_FUNNEL_RE = re.compile(
    r"(?:https?://)?(?:wa\.me|api\.whatsapp\.com|chat\.whatsapp\.com)/|whatsapp\s*(?:me|on|no\.?|number|:|\+?\d)",
    re.IGNORECASE,
)
_PRIVATE_INVITE_RE = re.compile(
    r"(?:https?://)?(?:t\.me|telegram\.me)/(?:\+[A-Za-z0-9_\-]+|joinchat/[A-Za-z0-9_\-]+)",
    re.IGNORECASE,
)
_BIO_OR_REPLY_TRAP_RE = re.compile(
    r"(?<!\w)(?:"
    r"(?:check|see|visit|link\s+in|profile|my)\s+bio|bio\s+(?:me|link|pe|par)|"
    r"check\s+(?:first\s+)?(?:reply|comment|comments)|self[\s\-]?reply"
    r")(?!\w)",
    re.IGNORECASE,
)

# ---------------------------------------------------------------------------
# Sub-Category E patterns (Logistics & Context Verification - 4.00 pts max)
# ---------------------------------------------------------------------------
_E1_DELIVERY_RE = re.compile(
    r"(?<!\w)(?:"
    r"dead\s+drop|hand\s+to\s+hand|h2h|f2f|face\s+to\s+face|"
    r"porter|courier|escrow|otp\s+forwarder\s+apk|otp\s+apk|forwarder\s+apk|"
    r"home\s+delivery|stealth\s+shipping|discreet\s+delivery|speed\s+post|"
    r"cash\s+on\s+delivery|cod\b|होम\s+डिलीवरी|कैश\s+ऑन\s+डिलीवरी"
    r")(?!\w)",
    re.IGNORECASE,
)

_E3_NEGATIVE_CONTEXT_RE = re.compile(
    r"(?<!\w)(?:"
    r"news|breaking|arrested|seized|busted|police|ncb|cyber\s+cell|"
    r"fir|court|chargesheet|awareness|scam\s+alert|beware|warning|alert|"
    r"do\s+not\s+share|never\s+share|avoid|report\s+karo|fraud\s+hai|scam\s+hai|"
    r"official\s+notice|helpline|1930|1933|manas|counselling|hospital|"
    r"nasha\s+mukt|nasha\s+chhodne|editorial|press\s+release|awareness\s+campaign|"
    r"गिरफ्तार|पुलिस|चेतावनी|सावधान|जागरूकता|नशा\s+मुक्त|सूचना"
    r")(?!\w)",
    re.IGNORECASE,
)


def detect_fancy_unicode_fold(text: str) -> str:
    """Fold Mathematical Bold/Italic/Script/Fraktur characters (e.g. '𝕯𝕸' -> 'DM')."""
    if not text or not _FANCY_MATH_UNICODE_RE.search(text):
        return text
    out_chars: List[str] = []
    for ch in text:
        if 0x1D400 <= ord(ch) <= 0x1D7FF:
            out_chars.append(unicodedata.normalize("NFKC", ch))
        else:
            out_chars.append(ch)
    return "".join(out_chars)


def collapse_split_acronyms(text: str) -> str:
    """Collapse dot-split ('A.T.M') and space-split ('P A N') letters for lexicon matching."""
    out = _DOT_SPLIT_RE.sub(lambda m: m.group().replace(".", ""), text)
    out = _SPACE_SPLIT_RE.sub(lambda m: re.sub(r"\s+", "", m.group()), out)
    return out


def _has_leetspeak_token(raw_text: str) -> bool:
    for raw_tok in (raw_text or "").split():
        tok = raw_tok.strip(".,;:!?()[]{}\"'`~*-_+/\\")
        if not tok or len(tok) < 3:
            continue
        low = tok.lower()
        if (
            low.startswith("@")
            or low.startswith("http")
            or "t.me/" in low
            or "wa.me/" in low
            or low in _LEET_SAFE_WHITELIST
        ):
            continue
        # Exclude normal email / UPI addresses
        if "@" in low and "." in low.split("@", 1)[-1]:
            continue
        if re.match(r"^[a-z0-9.\-_+]{2,}@[a-z]{2,}$", low):
            continue
        # Excludes pure dates, phone numbers, ratios, units like 500mg/30ml
        if _LEET_SYMBOL_WORD_RE.match(tok):
            return True
        if _LEET_DIGIT_WORD_RE.match(tok):
            return True
    return False


def _has_invisible_or_fancy_unicode(raw_text: str) -> bool:
    if not raw_text:
        return False
    if _ZERO_WIDTH_RE.search(raw_text) or _FANCY_MATH_UNICODE_RE.search(raw_text):
        return True
    # Only flag Cyrillic/Greek confusable characters when mixed alongside ASCII Latin text
    has_ascii_alpha = any("a" <= ch.lower() <= "z" for ch in raw_text)
    if has_ascii_alpha and any(ch in _CONFUSABLE_CHARS for ch in raw_text):
        return True
    return False


def _has_coded_emoji_pair(raw_text: str) -> bool:
    if not raw_text:
        return False
    if any(pair in raw_text for pair in _CODED_EMOJI_PAIR_STRINGS):
        return True
    em_list = [tok["emoji"] for tok in emoji_lib.emoji_list(raw_text)]
    if len(em_list) < 2:
        return False
    for a, b in zip(em_list, em_list[1:]):
        if f"{a}{b}" in _CODED_EMOJI_PAIR_STRINGS:
            return True
    return False


def _make_check(key: str, label: str, max_pts: float, matched: bool, detail: str = "") -> Dict[str, Any]:
    return {
        "key": key,
        "label": label,
        "points": round(max_pts if matched else 0.0, 2),
        "max_points": round(max_pts, 2),
        "matched": bool(matched),
        "detail": detail,
    }


def evaluate_30pt_risk(
    raw_text: str,
    norm_text: str,
    *,
    identifiers: Optional[Sequence[Any]] = None,
    categories: Optional[Iterable[str]] = None,
    critical_categories: Optional[Set[str]] = None,
    context: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """
    Evaluate an intercept using the exact 30.00-point 5-module Risk Engine.

    Optional `context` keys supplied by collectors/scanners:
      caption_text             str    Original post caption (without OCR text appended)
      ocr_text                 str    Extracted OCR text for image
      bio_has_contact          bool   Sender bio / profile contains actionable contact
      split_reply_has_contact  bool   Immediate self-reply carries contact info
      shared_actor_channels    int    Number of other flagged channels sharing an extracted contact
      flagged_forward_origin   bool   Forwarded from a HIGH/CRITICAL monitored channel
      near_duplicate_campaign  bool   MinHash >= 0.70 or image pHash distance <= 10 bits
    """
    ctx = context or {}
    cats = list(categories or [])
    crit_cats = critical_categories or set()
    idents = list(identifiers or [])

    # ── Sub-Category A: Trade & Transaction Intent (8.00 pts max) ─────────────
    a1_hit = bool(_A1_EXPLICIT_SALE_RENT_RE.search(norm_text))
    a2_hit = bool(_A2_BUYER_RECRUITMENT_RE.search(norm_text))
    a3_hit = bool(_A3_PRICE_RATE_SPLIT_RE.search(norm_text))
    a4_hit = bool(_A4_URGENCY_STOCK_RE.search(norm_text))

    a_checks = [
        _make_check("explicit_sale_rent_verb", "Explicit Sale / Rent Verb", 3.00, a1_hit),
        _make_check("buyer_side_recruitment", "Buyer-Side Recruitment", 2.00, a2_hit),
        _make_check("price_rate_split", "Price / Rate / Percentage Split", 1.50, a3_hit),
        _make_check("urgency_stock_cue", "Urgency / Stock Drop Cue", 1.50, a4_hit),
    ]
    sub_a = min(8.00, round(sum(c["points"] for c in a_checks), 2))

    # ── Sub-Category B: Obfuscation & Evasion Tricks (7.00 pts max) ───────────
    b1_hit = _has_leetspeak_token(raw_text)
    b2_hit = bool(_DOT_SPLIT_RE.search(raw_text) or _SPACE_SPLIT_RE.search(raw_text))
    b3_hit = _has_invisible_or_fancy_unicode(raw_text)
    b4_hit = _has_coded_emoji_pair(raw_text)

    b_checks = [
        _make_check("leetspeak_substitution", "Leetspeak / Symbol Substitution", 2.00, b1_hit),
        _make_check("dot_space_splitting", "Dot / Space Splitting", 1.50, b2_hit),
        _make_check("invisible_unicode_fancy_font", "Invisible Unicode / Fancy Font", 1.50, b3_hit),
        _make_check("coded_emoji_pair", "Coded Emoji Pair", 2.00, b4_hit),
    ]
    sub_b = min(7.00, round(sum(c["points"] for c in b_checks), 2))

    # ── Sub-Category C: Payment & Contact Funnel (6.00 pts max) ───────────────
    ident_types = {getattr(i, "type", i.get("type") if isinstance(i, dict) else "") for i in idents}
    c1_hit = bool(ident_types & _FINANCIAL_IDENT_TYPES)
    c2_hit = ("phone" in ident_types) or bool(_WHATSAPP_FUNNEL_RE.search(raw_text))
    c3_hit = ("handle" in ident_types) or bool(_PRIVATE_INVITE_RE.search(raw_text))

    text_contact_present = bool(ident_types & (_FINANCIAL_IDENT_TYPES | {"phone", "handle", "email"})) or c2_hit or c3_hit
    bio_or_reply_signal = bool(
        ctx.get("bio_has_contact")
        or ctx.get("split_reply_has_contact")
        or _BIO_OR_REPLY_TRAP_RE.search(norm_text)
    )
    c4_hit = (not text_contact_present) and bio_or_reply_signal

    c_checks = [
        _make_check("direct_financial_id", "Direct Financial Identifier (UPI/IFSC/Crypto)", 2.50, c1_hit),
        _make_check("phone_whatsapp_funnel", "Phone Number / WhatsApp Funnel", 1.50, c2_hit),
        _make_check("telegram_handle_invite", "Telegram Handle / Private Invite", 1.00, c3_hit),
        _make_check("bio_split_reply_trap", "Bio-Redirect / Split-Reply Trap", 1.00, c4_hit),
    ]
    sub_c = min(6.00, round(sum(c["points"] for c in c_checks), 2))

    # ── Sub-Category D: Network & Syndicate Links (5.00 pts max) ──────────────
    shared_ch_count = int(ctx.get("shared_actor_channels") or 0)
    d1_hit = shared_ch_count >= 2
    d2_hit = bool(ctx.get("flagged_forward_origin"))
    d3_hit = bool(ctx.get("near_duplicate_campaign"))

    d_checks = [
        _make_check(
            "shared_actor_identifier",
            "Shared Actor Identifier (2+ channels)",
            2.00,
            d1_hit,
            f"{shared_ch_count} linked channels" if d1_hit else "",
        ),
        _make_check("flagged_forward_origin", "Flagged Forward Origin (HIGH/CRITICAL watchlist)", 1.50, d2_hit),
        _make_check("near_duplicate_campaign", "Near-Duplicate Text / Image Campaign", 1.50, d3_hit),
    ]
    sub_d = min(5.00, round(sum(c["points"] for c in d_checks), 2))

    # ── Sub-Category E: Logistics & Context Verification (4.00 pts max) ───────
    e1_hit = bool(_E1_DELIVERY_RE.search(norm_text))

    ocr_text = str(ctx.get("ocr_text") or "")
    caption_text = ctx.get("caption_text")
    if caption_text is None:
        # Fallback if caller merged "[OCR]" inline without separate context fields
        if "[OCR]" in raw_text:
            cap_part, _, ocr_part = raw_text.partition("[OCR]")
            caption_text = cap_part
            ocr_text = ocr_text or ocr_part
        else:
            caption_text = raw_text
    ocr_words = len(ocr_text.split()) if ocr_text.strip() else 0
    caption_len = len(str(caption_text).strip())
    e2_hit = ocr_words >= 15 and caption_len < 20

    neg_matches = _E3_NEGATIVE_CONTEXT_RE.findall(norm_text)
    neg_hits = len(neg_matches)
    if neg_hits >= 2:
        neg_deduction = 4.00
    elif neg_hits == 1:
        neg_deduction = 2.50
    else:
        neg_deduction = 0.00

    e_raw_pos = min(4.00, round((2.00 if e1_hit else 0.0) + (2.00 if e2_hit else 0.0), 2))
    sub_e = max(0.00, round(e_raw_pos - neg_deduction, 2))

    e_checks = [
        _make_check("delivery_method", "Physical / Digital Delivery Method", 2.00, e1_hit),
        _make_check(
            "ocr_menu_density",
            "OCR Menu / Rate-Card Density",
            2.00,
            e2_hit,
            f"{ocr_words} OCR words, {caption_len} caption chars" if e2_hit else "",
        ),
        {
            "key": "negative_context_deduction",
            "label": "Negative Context Deduction",
            "points": round(-neg_deduction, 2),
            "max_points": -4.00,
            "matched": neg_hits > 0,
            "detail": f"{neg_hits} news/police cue{'s' if neg_hits != 1 else ''}" if neg_hits > 0 else "",
        },
    ]

    # Exact sub-scored total across A..E (0.00 - 30.00)
    total_points = min(30.00, max(0.00, round(sub_a + sub_b + sub_c + sub_d + sub_e, 2)))
    percentage = round((total_points / 30.00) * 100.0, 1)

    sub_scores = (sub_a, sub_b, sub_c, sub_d, sub_e)
    active_subcategories = sum(1 for v in sub_scores if v > 0.0)
    has_critical_tag = any(c in crit_cats for c in cats)

    # Severity thresholds & qualification rules (Section 3)
    if (total_points >= 24.00 and active_subcategories >= 4) or (
        total_points >= 18.00 and has_critical_tag
    ):
        tier = "CRITICAL"
    elif (
        total_points >= 18.00
        and active_subcategories >= 3
        and sub_a > 0.0
        and (sub_c > 0.0 or sub_d > 0.0)
    ):
        tier = "HIGH"
    elif total_points >= 10.50:
        tier = "MEDIUM"
    else:
        tier = "LOW"

    # Guardrail: 2+ police/news cues cannot produce CRITICAL/HIGH without obfuscated evasion + payment
    if neg_hits >= 2 and tier in ("CRITICAL", "HIGH") and not (sub_b > 0.0 and sub_c > 0.0):
        tier = "MEDIUM" if total_points >= 10.50 else "LOW"

    db_risk_level = "HIGH" if tier in ("CRITICAL", "HIGH") else tier

    return {
        "engine": "risk_30pt_v1",
        "total_points": total_points,
        "max_points": 30.00,
        "percentage": percentage,
        "normalized_score": round(total_points / 30.00, 4),
        "tier": tier,
        "risk_level": db_risk_level,
        "active_subcategories": active_subcategories,
        "should_store": total_points >= 9.00,
        "negative_deduction": neg_deduction,
        "negative_hits": neg_hits,
        "subcategories": {
            "A": {
                "code": "A",
                "label": "Trade & Transaction Intent",
                "score": sub_a,
                "max": 8.00,
                "share_pct": 26.7,
                "checks": a_checks,
            },
            "B": {
                "code": "B",
                "label": "Obfuscation & Evasion Tricks",
                "score": sub_b,
                "max": 7.00,
                "share_pct": 23.3,
                "checks": b_checks,
            },
            "C": {
                "code": "C",
                "label": "Payment & Contact Funnel",
                "score": sub_c,
                "max": 6.00,
                "share_pct": 20.0,
                "checks": c_checks,
            },
            "D": {
                "code": "D",
                "label": "Network & Syndicate Links",
                "score": sub_d,
                "max": 5.00,
                "share_pct": 16.7,
                "checks": d_checks,
            },
            "E": {
                "code": "E",
                "label": "Context & Negative Guardrails",
                "score": sub_e,
                "max": 4.00,
                "share_pct": 13.3,
                "raw_positive": e_raw_pos,
                "negative_deduction": neg_deduction,
                "checks": e_checks,
            },
        },
    }


async def load_network_context_index(db: Any) -> Dict[str, Any]:
    """Load flagged channels, actor identifiers, and image pHashes for Sub-Category D."""
    import json
    from collections import defaultdict
    from sqlalchemy import select
    from app.db.models import Channel, ChannelScanResult, Identifier, Message
    from app.extractors.identifier_extractor import CONTACT_TYPES

    flagged_channels: Set[str] = set()
    ident_to_channels: Dict[str, Set[str]] = defaultdict(set)
    phash_entries: List[Tuple[str, int]] = []

    try:
        ch_rows = (
            await db.execute(select(Channel.username, Channel.telegram_id, Channel.is_active))
        ).all()
        for uname, tg_id, is_act in ch_rows:
            if uname and is_act:
                flagged_channels.add(uname.lstrip("@").lower())
            if tg_id:
                flagged_channels.add(f"channel_{tg_id}")
    except Exception:
        pass

    try:
        csr_rows = (
            await db.execute(
                select(
                    ChannelScanResult.channel_username,
                    ChannelScanResult.risk_level,
                    ChannelScanResult.is_serious,
                    ChannelScanResult.top_identifiers,
                )
            )
        ).all()
        for uname, r_lvl, is_ser, top_id_json in csr_rows:
            if not uname:
                continue
            ch_key = uname.lstrip("@").lower()
            if (r_lvl or "").upper() in ("HIGH", "CRITICAL") or is_ser:
                flagged_channels.add(ch_key)
            if top_id_json:
                try:
                    for item in json.loads(top_id_json) or []:
                        if isinstance(item, dict) and item.get("type") in CONTACT_TYPES and item.get("value"):
                            norm_v = str(item["value"]).strip().lstrip("@").lower()
                            if norm_v:
                                ident_to_channels[norm_v].add(ch_key)
                except Exception:
                    pass
    except Exception:
        pass

    try:
        id_rows = (
            await db.execute(
                select(Identifier.type, Identifier.normalised, Channel.username)
                .join(Message, Identifier.message_id == Message.id)
                .join(Channel, Message.channel_id == Channel.id)
            )
        ).all()
        for itype, norm_v, uname in id_rows:
            if uname and norm_v and itype in CONTACT_TYPES:
                ident_to_channels[str(norm_v).strip().lstrip("@").lower()].add(uname.lstrip("@").lower())
    except Exception:
        pass

    try:
        ph_rows = (
            await db.execute(
                select(Channel.username, Message.image_phash)
                .join(Message, Message.channel_id == Channel.id)
                .where(Message.image_phash.is_not(None))
                .limit(2000)
            )
        ).all()
        for uname, ph in ph_rows:
            if uname and ph:
                try:
                    phash_entries.append((uname.lstrip("@").lower(), int(ph, 16)))
                except ValueError:
                    pass
    except Exception:
        pass

    return {
        "flagged_channels": flagged_channels,
        "ident_to_channels": ident_to_channels,
        "phash_entries": phash_entries,
    }


def resolve_message_network_signals(
    index: Dict[str, Any],
    *,
    channel_username: Optional[str],
    channel_id: Optional[int],
    text: str,
    extracted_idents: Sequence[Any],
    phash: Optional[str] = None,
    fwd_from_name: Optional[str] = None,
    fwd_channel_id: Optional[int] = None,
) -> Dict[str, Any]:
    """Compute Sub-Category D flags (D1 Shared Actor, D2 Flagged Forward, D3 Near-Dup)."""
    cur_ch = (channel_username or "").lstrip("@").lower()
    ident_map = index.get("ident_to_channels") or {}
    flagged_chs = index.get("flagged_channels") or set()

    max_other_channels = 0
    for ident in extracted_idents or []:
        norm_v = str(getattr(ident, "normalised", "") or "").strip().lstrip("@").lower()
        if not norm_v:
            continue
        others = {c for c in ident_map.get(norm_v, set()) if c and c != cur_ch}
        if len(others) > max_other_channels:
            max_other_channels = len(others)

    flagged_fwd = False
    if fwd_from_name and fwd_from_name.lstrip("@").lower() in flagged_chs:
        flagged_fwd = True
    if fwd_channel_id and f"channel_{fwd_channel_id}" in flagged_chs:
        flagged_fwd = True

    near_dup = False
    if text and len(text.split()) >= 6:
        try:
            from app.services.minhash_service import compute_minhash, get_minhash_index
            sig = compute_minhash(text)
            if sig:
                sim_chs = get_minhash_index().query_similar_channels(
                    sig, exclude_channel_id=channel_id if channel_id is not None else -1
                )
                if sim_chs:
                    near_dup = True
        except Exception:
            pass

    if not near_dup and phash:
        try:
            ph_val = int(phash, 16)
            for other_ch, other_val in index.get("phash_entries") or []:
                if other_ch != cur_ch and (ph_val ^ other_val).bit_count() <= 10:
                    near_dup = True
                    break
        except ValueError:
            pass

    return {
        "shared_actor_channels": max_other_channels,
        "flagged_forward_origin": flagged_fwd,
        "near_duplicate_campaign": near_dup,
    }
