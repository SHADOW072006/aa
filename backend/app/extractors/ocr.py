"""
OCR extractor — reads text from images in flagged messages.

Uses EasyOCR (pure-Python, no Tesseract binary needed) with an adaptive
multi-variant pipeline tuned for speed and handle/UPI accuracy:
1. Fast Pass 1 (en + hi) on a resolution-capped copy (max 1280px edge) with
   bounded CRAFT canvas size so high-res posters don't stall CPU inference.
2. Conditional Pass 2 (en) on an upscaled, sharpened, contrast-enhanced variant
   ONLY when Pass 1 produced sparse text (< 60 chars) and missed actionable
   identifiers (phones, UPI IDs, handles, wallets, URLs).
3. Auto-enables CUDA GPU when `torch.cuda.is_available()` is True; otherwise CPU.

Devanagari digits (०-९) in OCR output are normalised to ASCII (0-9).
"""

from __future__ import annotations

import asyncio
import io
import logging
import re
from pathlib import Path
from typing import List, Optional

import numpy as np
from PIL import Image, ImageEnhance, ImageFilter

logger = logging.getLogger(__name__)

_reader_hi = None
_reader_en = None
_reader_lock = asyncio.Lock()
_gpu_checked: Optional[bool] = None

# Cap longest dimension before CRAFT detection so 4K posters don't take 10s+ each
_MAX_OCR_EDGE = 1280
_MAX_SHARP_EDGE = 1400

_DEVANAGARI_DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")

# EasyOCR sometimes drops the dot in "UPI prefix sub@psp" -> "UPI prefix sub@psp"
_DROPPED_UPI_DOT_RE = re.compile(
    r"\b(?:upi\s+)([a-z0-9_-]{3,})\s+([a-z0-9_-]{2,}@(?:oksbi|okicici|okaxis|okhdfcbank|okhdfc|okbizaxis|ybl|axl|ibl|paytm|upi|airtel|jio|kotak|sbi|icici|axis|hdfc))\b",
    re.IGNORECASE,
)

# EasyOCR sometimes drops "-" in bare domains ("pvcprint hub.in" -> "pvcprint-hub.in")
_DROPPED_SITE_HYPHEN_RE = re.compile(
    r"\b([a-z0-9]{3,})\s+([a-z0-9]{2,}\.(?:in|com|org|net|co|io|xyz|online|site|shop|store))\b",
    re.IGNORECASE,
)


def _use_gpu() -> bool:
    global _gpu_checked
    if _gpu_checked is not None:
        return _gpu_checked
    try:
        import torch  # type: ignore

        _gpu_checked = bool(torch.cuda.is_available())
    except Exception:
        _gpu_checked = False
    return _gpu_checked


def get_ocr_status() -> dict:
    """Return runtime OCR capability and device status for /health diagnostics."""
    try:
        import easyocr  # type: ignore  # noqa: F401
        easyocr_installed = True
    except ImportError:
        easyocr_installed = False

    gpu = _use_gpu() if easyocr_installed else False
    device_name: Optional[str] = None
    if gpu:
        try:
            import torch  # type: ignore

            device_name = torch.cuda.get_device_name(0)
        except Exception:
            device_name = "cuda"

    return {
        "enabled": easyocr_installed,
        "device": "cuda" if gpu else ("cpu" if easyocr_installed else "disabled"),
        "gpu_name": device_name,
        "reader_warm": _reader_hi is not None,
    }


async def _get_reader_hi():
    """Lazy-load bilingual EasyOCR reader (en + hi) under lock."""
    global _reader_hi
    if _reader_hi is not None:
        return _reader_hi
    async with _reader_lock:
        if _reader_hi is not None:
            return _reader_hi
        try:
            import easyocr  # type: ignore

            loop = asyncio.get_running_loop()
            gpu = _use_gpu()
            _reader_hi = await loop.run_in_executor(
                None,
                lambda: easyocr.Reader(["en", "hi"], gpu=gpu, verbose=False),
            )
            logger.info("EasyOCR bilingual reader initialised (en+hi, gpu=%s)", gpu)
        except ImportError:
            logger.warning("easyocr not installed — image OCR disabled")
        except Exception as exc:
            logger.error("EasyOCR bilingual init failed: %s", exc)
    return _reader_hi


async def _get_reader_en():
    """Lazy-load English-only fallback EasyOCR reader only when needed."""
    global _reader_en
    if _reader_en is not None:
        return _reader_en
    async with _reader_lock:
        if _reader_en is not None:
            return _reader_en
        try:
            import easyocr  # type: ignore

            loop = asyncio.get_running_loop()
            gpu = _use_gpu()
            _reader_en = await loop.run_in_executor(
                None,
                lambda: easyocr.Reader(["en"], gpu=gpu, verbose=False),
            )
            logger.info("EasyOCR English fallback reader initialised (gpu=%s)", gpu)
        except ImportError:
            pass
        except Exception as exc:
            logger.error("EasyOCR English init failed: %s", exc)
    return _reader_en


async def _get_readers():
    """Backward-compatible accessor returning (reader_hi, reader_en)."""
    hi = await _get_reader_hi()
    en = await _get_reader_en() if hi is not None else None
    return hi, en


def _normalise_ocr_text(text: str) -> str:
    text = text.translate(_DEVANAGARI_DIGITS)
    text = _DROPPED_UPI_DOT_RE.sub(lambda m: f"UPI {m.group(1)}.{m.group(2)}", text)
    text = _DROPPED_SITE_HYPHEN_RE.sub(lambda m: f"{m.group(1)}-{m.group(2)}", text)
    # In Base58 TRC20 addresses (34 chars starting with 'T'), uppercase 'I' is never valid Base58 (it is '1').
    text = re.sub(r"\bT[A-Za-z0-9]{33}\b", lambda m: m.group().replace("I", "1"), text)
    return re.sub(r"\s+", " ", text).strip()


_QUICK_IDENT_RE = re.compile(
    r"(?:@[a-z0-9_]{3,}|[a-z0-9._-]+@[a-z]{2,}|\+?\d[\d\s-]{8,}\d|https?://|\bt\.me/)",
    re.IGNORECASE,
)


def _has_actionable_identifier(text: str) -> bool:
    try:
        from app.extractors.identifier_extractor import extract as extract_identifiers

        return bool(extract_identifiers(text))
    except ImportError:
        return bool(_QUICK_IDENT_RE.search(text))


def _should_skip_en_retry(norm_hi: str) -> bool:
    """Skip expensive sharpened Pass 2 when Pass 1 already yielded clear text or identifiers."""
    if not norm_hi:
        return False
    if len(norm_hi) >= 60:
        return True
    return len(norm_hi) >= 20 and _has_actionable_identifier(norm_hi)


def _resize_to_max_edge(rgb: Image.Image, max_edge: int) -> Image.Image:
    longest = max(rgb.width, rgb.height)
    if longest <= max_edge:
        return rgb
    ratio = max_edge / float(longest)
    return rgb.resize(
        (max(1, int(rgb.width * ratio)), max(1, int(rgb.height * ratio))),
        Image.Resampling.LANCZOS,
    )


def _open_rgb(image_source) -> Image.Image:
    if hasattr(image_source, "seek"):
        image_source.seek(0)
    with Image.open(image_source) as im:
        return im.convert("RGB")


def _run_pass_hi(image_source, reader_hi) -> str:
    rgb = _resize_to_max_edge(_open_rgb(image_source), _MAX_OCR_EDGE)
    orig_arr = np.array(rgb)
    tokens = reader_hi.readtext(
        orig_arr,
        detail=0,
        paragraph=False,
        canvas_size=_MAX_OCR_EDGE,
        mag_ratio=1.0,
    )
    return " ".join(str(t) for t in tokens).strip()


def _run_pass_en_sharp(image_source, reader_en) -> str:
    rgb = _open_rgb(image_source)
    longest = max(rgb.width, rgb.height)
    if longest < 1100:
        scale = min(1.5, _MAX_SHARP_EDGE / float(max(1, longest)))
        up = rgb.resize(
            (int(rgb.width * scale), int(rgb.height * scale)),
            Image.Resampling.LANCZOS,
        )
    else:
        up = _resize_to_max_edge(rgb, _MAX_SHARP_EDGE)
    sharp = ImageEnhance.Contrast(up.filter(ImageFilter.SHARPEN)).enhance(1.5)
    sharp_arr = np.array(sharp)
    tokens = reader_en.readtext(
        sharp_arr,
        detail=0,
        paragraph=False,
        canvas_size=_MAX_OCR_EDGE,
        mag_ratio=1.0,
    )
    return " ".join(str(t) for t in tokens).strip()


async def _extract_text_from_source(image_source, source_label: str) -> Optional[str]:
    """Shared GPU two-pass adaptive OCR pipeline for file paths and in-memory streams."""
    reader_hi = await _get_reader_hi()
    if reader_hi is None:
        return None

    try:
        loop = asyncio.get_running_loop()
        hi_raw = await loop.run_in_executor(None, lambda: _run_pass_hi(image_source, reader_hi))
        norm_hi = _normalise_ocr_text(hi_raw) if hi_raw else ""

        if _should_skip_en_retry(norm_hi):
            logger.debug("OCR single-pass extracted %d chars from %s", len(norm_hi), source_label)
            return norm_hi

        reader_en = await _get_reader_en()
        parts: List[str] = [hi_raw] if hi_raw else []
        if reader_en is not None:
            en_raw = await loop.run_in_executor(None, lambda: _run_pass_en_sharp(image_source, reader_en))
            if en_raw and en_raw not in parts:
                parts.append(en_raw)

        if not parts:
            return None
        merged = _normalise_ocr_text(" ".join(parts))
        if merged:
            logger.debug("OCR two-pass extracted %d chars from %s", len(merged), source_label)
        return merged or None
    except Exception as exc:
        logger.warning("OCR failed for %s: %s", source_label, exc)
        return None


async def extract_text_from_image(image_path: str) -> Optional[str]:
    """
    Run adaptive OCR on a local image file.
    Pass 1 handles normal Hindi/English posters in one fast pass; Pass 2 runs only
    when Pass 1 yielded sparse text without extracted identifiers.
    Returns extracted, digit-normalised text joined into a single string, or None on failure.
    """
    p = Path(image_path)
    if not p.exists():
        return None

    suffix = p.suffix.lower()
    if suffix not in {".jpg", ".jpeg", ".png", ".webp", ".bmp", ".tiff", ".tif"}:
        return None

    return await _extract_text_from_source(str(p), p.name)


async def extract_text_from_bytes(image_bytes: bytes) -> Optional[str]:
    """
    Run the same GPU-enabled adaptive OCR pipeline on in-memory image bytes
    (no temp files written to disk).
    """
    if not image_bytes:
        return None

    return await _extract_text_from_source(io.BytesIO(image_bytes), "in-memory image")
