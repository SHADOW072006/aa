"""
Evidence-image retention and PDF embedding:
- The scanner keeps the image of FLAGGED posts only (hash-named, deduped);
  unflagged images are never written to disk (RAM-first policy).
- Investigation PDFs embed the original poster image when the evidence
  copy exists, and still render when it does not.
"""
from __future__ import annotations

import hashlib
import io

import pytest

from app.collectors.scanner import _image_extension, _retain_evidence_image
from app.reports.pdf_generator import generate_channel_dossier_pdf


def _jpeg_bytes() -> bytes:
    from PIL import Image as PILImage

    buf = io.BytesIO()
    PILImage.new("RGB", (480, 320), (200, 40, 40)).save(buf, "JPEG", quality=85)
    return buf.getvalue()


def _png_bytes() -> bytes:
    from PIL import Image as PILImage

    buf = io.BytesIO()
    PILImage.new("RGB", (64, 64), (10, 10, 200)).save(buf, "PNG")
    return buf.getvalue()


def test_image_extension_sniffs_real_containers():
    assert _image_extension(_jpeg_bytes()) == ".jpg"
    assert _image_extension(_png_bytes()) == ".png"
    assert _image_extension(b"not-an-image-at-all") == ".bin"


def test_retention_writes_hash_named_deduped_file(tmp_path, monkeypatch):
    from app.collectors import scanner

    monkeypatch.setattr(scanner.settings, "IMPORT_MEDIA_ROOT", str(tmp_path))
    data = _jpeg_bytes()
    h = hashlib.sha256(data).hexdigest()

    p1 = _retain_evidence_image("Doc-Editing Service!", h, data)
    assert p1 is not None
    from pathlib import Path

    p = Path(p1)
    assert p.exists() and p.read_bytes() == data
    # hash-named so identical posters dedupe; channel slug is filesystem-safe
    assert p.name.startswith(h[:32]) and p.suffix == ".jpg"
    assert " " not in p.parent.name and "!" not in p.parent.name

    p2 = _retain_evidence_image("Doc-Editing Service!", h, data)
    assert p2 == p1  # same hash -> same file, no duplicate


def test_retention_refuses_empty_input():
    assert _retain_evidence_image("chan", "a" * 64, b"") is None
    assert _retain_evidence_image("chan", None, _jpeg_bytes()) is None


def _dossier_pdf_with_media(media_path: str | None) -> bytes:
    return generate_channel_dossier_pdf(
        {
            "username": "pdf_media_chan",
            "title": "PDF Media Channel",
            "risk_level": "HIGH",
            "avg_score": 0.9,
            "messages_scanned": 3,
            "flagged_count": 1,
            "high_count": 1,
            "medium_count": 0,
            "top_categories": ["fake_docs"],
            "top_identifiers": [],
            "connected_nodes": {},
            "sample_messages": [
                {
                    "id": 1,
                    "score": 0.9,
                    "risk_level": "HIGH",
                    "date": "2026-11-29T10:00:00",
                    "matched_terms": ["fake documents"],
                    "text": "poster intercept caption",
                    "ocr_text": "TEXT RECOVERED FROM THE POSTER",
                    "media_path": media_path,
                    "media_hash": "b" * 64,
                }
            ],
        }
    )


def test_dossier_pdf_embeds_evidence_image(tmp_path):
    img_path = tmp_path / "poster.jpg"
    img_path.write_bytes(_jpeg_bytes())

    with_img = _dossier_pdf_with_media(str(img_path))
    without_img = _dossier_pdf_with_media(None)

    assert with_img.startswith(b"%PDF") and without_img.startswith(b"%PDF")
    # the embedded JPEG travels inside the PDF as a DCT stream
    assert b"DCTDecode" in with_img
    assert b"DCTDecode" not in without_img
    assert len(with_img) > len(without_img)


def test_dossier_pdf_still_renders_when_media_file_is_gone(tmp_path):
    missing = str(tmp_path / "deleted.jpg")  # never created
    pdf_bytes = _dossier_pdf_with_media(missing)
    assert pdf_bytes.startswith(b"%PDF") and len(pdf_bytes) > 1000


# Real OCR noise recovered from a scanned poster: "<rz" opened a tag in
# ReportLab's markup parser and made that channel's dossier export return 500.
_NOISY_OCR = "02688928 24 Sep 2026,08.49 PM cT31yd5} z<rz <dlz *4 &} - Send SMS drgfti"


def test_fs_escapes_markup_characters():
    from app.reports.pdf_generator import _fs

    assert _fs("a<b & c>") == "a&lt;b &amp; c&gt;"
    assert _fs(None) == ""


def test_pdfs_survive_markup_characters_in_post_and_ocr_text():
    from app.reports.pdf_generator import generate_scan_job_pdf

    dossier = generate_channel_dossier_pdf(
        {
            "username": "markup_chan", "title": "Markup <Channel> & Co",
            "risk_level": "HIGH", "avg_score": 0.9, "messages_scanned": 2,
            "flagged_count": 1, "high_count": 1, "medium_count": 0,
            "top_categories": ["fake_docs"], "top_identifiers": [], "connected_nodes": {},
            "sample_messages": [{
                "id": 1, "score": 0.9, "risk_level": "HIGH", "date": "2026-11-29T10:00:00",
                "matched_terms": ["<term>"], "text": "buy <b>docs</b> fast & cheap",
                "ocr_text": _NOISY_OCR,
            }],
        }
    )
    assert dossier.startswith(b"%PDF")

    job = generate_scan_job_pdf(
        {"id": 1, "status": "done", "seed_terms": ["s"], "total_flagged": 1},
        [{
            "channel_username": "markup_chan", "channel_title": "Markup <Channel> & Co",
            "risk_level": "HIGH", "avg_score": 0.9, "messages_scanned": 2, "flagged_count": 1,
            "top_categories": ["fake_docs"],
            "top_identifiers": [{"type": "site", "value": "x<y & z.com"}],
            "sample_messages": [{
                "id": 1, "text": "buy <b>docs</b> fast & cheap", "score": 0.9,
                "matched_terms": ["<term>"], "ocr_text": _NOISY_OCR,
            }],
        }],
    )
    assert job.startswith(b"%PDF")


def test_scan_job_pdf_embeds_image_for_ocr_intercept(tmp_path):
    from app.reports.pdf_generator import generate_scan_job_pdf

    img_path = tmp_path / "poster.jpg"
    img_path.write_bytes(_jpeg_bytes())

    def _job(sample):
        return generate_scan_job_pdf(
            {"id": 7, "status": "done", "seed_terms": ["seed"], "total_flagged": 1},
            [{
                "channel_username": "job_pdf_chan", "channel_title": "Job PDF Channel",
                "risk_level": "HIGH", "avg_score": 0.9, "messages_scanned": 10,
                "flagged_count": 1, "top_categories": ["fake_docs"], "top_identifiers": [],
                "sample_messages": [sample],
            }],
        )

    with_img = _job({"id": 2, "text": "caption", "score": 0.8, "matched_terms": ["fake documents"],
                     "ocr_text": "OCR TEXT FROM POSTER", "media_path": str(img_path)})
    ocr_only = _job({"id": 1, "text": "caption", "score": 0.9, "matched_terms": ["fake documents"],
                     "ocr_text": "OCR TEXT FROM POSTER", "media_path": None})

    assert b"DCTDecode" in with_img           # real poster embedded
    assert b"DCTDecode" not in ocr_only        # OCR text alone never invents an image
    assert ocr_only.startswith(b"%PDF")

    # a high-scoring but text-only sample listed FIRST must not hide the
    # image-bearing intercept: the box prefers OCR/media samples
    both = generate_scan_job_pdf(
        {"id": 7, "status": "done", "seed_terms": ["seed"], "total_flagged": 2},
        [{
            "channel_username": "job_pdf_chan", "channel_title": "Job PDF Channel",
            "risk_level": "HIGH", "avg_score": 0.9, "messages_scanned": 10,
            "flagged_count": 2, "top_categories": ["fake_docs"], "top_identifiers": [],
            "sample_messages": [
                {"id": 1, "text": "text-only higher score", "score": 0.95,
                 "matched_terms": ["fake documents"], "ocr_text": None, "media_path": None},
                {"id": 2, "text": "poster intercept", "score": 0.8,
                 "matched_terms": ["fake documents"], "ocr_text": "OCR TEXT", "media_path": str(img_path)},
            ],
        }],
    )
    assert b"DCTDecode" in both
