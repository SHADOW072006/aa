"""
The Telegram collector processes media entirely in RAM: image bytes are
downloaded into an in-memory buffer, hashed and OCR'd there, and no image
file is written to local storage. Non-image media is never downloaded.
"""
from __future__ import annotations

import hashlib
import io
from contextlib import asynccontextmanager
from datetime import datetime
from types import SimpleNamespace

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.classifiers.lexicon_loader import init_lexicons
from app.collectors import telegram_collector
from app.core.config import settings
from app.db.models import Base, Channel, Message


@pytest.fixture(scope="module", autouse=True)
def _lexicons():
    init_lexicons(
        drug_path=settings.DRUG_LEXICON_PATH,
        financial_path=settings.FINANCIAL_LEXICON_PATH,
        arms_path=settings.ARMS_LEXICON_PATH,
        scam_path=settings.SCAM_LEXICON_PATH,
        extended_path=settings.EXTENDED_LEXICON_PATH,
        overlay_path="",
    )


IMAGE_BYTES = b"placeholder-image-bytes-standing-in-for-a-photo"
OCR_TEXT = "placeholder ocr text 9876543210"


class _FakeClient:
    """Stands in for Telethon: writes canned image bytes into whatever target it is given."""

    def __init__(self):
        self.targets = []

    async def download_media(self, tg_msg, file=None):
        self.targets.append(file)
        file.write(IMAGE_BYTES)
        return file


def _msg(msg_id: int, caption: str = "placeholder neutral caption", **media) -> SimpleNamespace:
    return SimpleNamespace(
        id=msg_id,
        message=caption,
        media=object(),
        sender_id=12345,
        sender=None,
        date=datetime(2025, 5, 1, 12, 0, 0),
        **media,
    )


async def _setup(monkeypatch):
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    Session = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)

    @asynccontextmanager
    async def _test_session():
        async with Session() as s:
            yield s
            await s.commit()

    monkeypatch.setattr(telegram_collector, "get_session", _test_session)

    async with Session() as s:
        s.add(Channel(username="placeholder_ram_ch", is_active=True, poll_tier="HIGH"))
        await s.commit()
        channel = (await s.execute(select(Channel))).scalar_one()

    fake = _FakeClient()
    collector = object.__new__(telegram_collector.TelegramCollector)
    collector.client = fake
    return Session, engine, collector, channel


@pytest.mark.asyncio
async def test_collector_ocrs_photo_in_ram_without_writing_a_file(monkeypatch):
    Session, engine, collector, channel = await _setup(monkeypatch)
    seen = {}

    async def _fake_ocr(image_bytes, media_hash):
        seen["bytes"], seen["key"] = image_bytes, media_hash
        return OCR_TEXT

    monkeypatch.setattr(telegram_collector, "_cached_ocr_bytes", _fake_ocr)

    await collector._process_message(_msg(9101, photo=object(), document=None), channel)

    # Downloaded into an in-memory stream, never a path
    assert isinstance(collector.client.targets[0], io.BytesIO)
    assert seen["bytes"] == IMAGE_BYTES

    async with Session() as s:
        msg = (await s.execute(select(Message))).scalar_one()
    assert msg.ocr_text == OCR_TEXT
    assert msg.media_hash == hashlib.sha256(IMAGE_BYTES).hexdigest()
    assert seen["key"] == msg.media_hash  # OCR cache is keyed by the media hash
    assert msg.media_path is None and msg.has_media is True
    assert msg.ocr_status == "success"
    await engine.dispose()


@pytest.mark.asyncio
async def test_collector_never_pulls_non_image_media_into_ram(monkeypatch):
    Session, engine, collector, channel = await _setup(monkeypatch)

    video = _msg(9102, "placeholder neutral caption one", photo=None,
                 document=SimpleNamespace(mime_type="video/mp4"))
    link_preview = _msg(9103, "placeholder neutral caption two",
                        photo=None, document=None)  # media = web-page preview
    await collector._process_message(video, channel)
    await collector._process_message(link_preview, channel)

    assert collector.client.targets == []  # nothing downloaded at all
    async with Session() as s:
        msgs = (await s.execute(select(Message).order_by(Message.id))).scalars().all()
    assert len(msgs) == 2  # both posts are still stored (text only)
    assert all(m.ocr_text is None and m.media_hash is None for m in msgs)
    assert all(m.ocr_status == "not_applicable" for m in msgs)
    await engine.dispose()
