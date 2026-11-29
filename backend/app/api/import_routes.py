"""
Data import endpoints.

POST /import/csv    Upload a CSV file of posts
POST /import/json   Upload a JSON file of posts
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, File, HTTPException, Response, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.collectors.import_handler import import_csv, import_json, validate_csv, validate_json
from app.db.database import get_db
from app.services.retention_service import require_api_token

router = APIRouter(prefix="/import", tags=["import"])

_MAX_UPLOAD_BYTES = 50 * 1024 * 1024  # 50 MB


@router.post("/validate")
async def validate_import(
    file: UploadFile = File(...),
    _actor: str = Depends(require_api_token),
):
    """
    Dry-run preview of a CSV/JSON import: field mapping, timestamp health,
    classification outcome, identifier stats and label agreement.
    Writes nothing to the database.
    """
    content = await file.read()
    if len(content) > _MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="File too large (max 50 MB)")
    name = (file.filename or "").lower()
    if name.endswith(".csv"):
        return await validate_csv(content, file.filename)
    if name.endswith(".json"):
        return await validate_json(content, file.filename)
    raise HTTPException(status_code=400, detail="Expected a .csv or .json file")


@router.post("/csv")
async def upload_csv(
    file: UploadFile = File(...),
    _actor: str = Depends(require_api_token),
):
    if not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Expected a .csv file")
    content = await file.read()
    if len(content) > _MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="File too large (max 50 MB)")
    result = await import_csv(content, file.filename)
    return result


@router.post("/json")
async def upload_json(
    file: UploadFile = File(...),
    _actor: str = Depends(require_api_token),
):
    if not file.filename.lower().endswith(".json"):
        raise HTTPException(status_code=400, detail="Expected a .json file")
    content = await file.read()
    if len(content) > _MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="File too large (max 50 MB)")
    result = await import_json(content, file.filename)
    return result


@router.get("/batch/{batch_id}/export/pdf")
async def export_import_batch_pdf(
    batch_id: int,
    _actor: str = Depends(require_api_token),
    db=Depends(get_db),
):
    """
    Forensic PDF report for one import batch: what the file contained,
    per-channel breakdown, extracted identifiers and flagged samples.
    """
    from sqlalchemy import select, func
    from sqlalchemy.orm import selectinload
    from app.db.models import ImportBatch, Message, Channel, Alert, Identifier
    from app.reports.pdf_generator import generate_import_batch_pdf

    batch = (
        await db.execute(select(ImportBatch).where(ImportBatch.id == batch_id))
    ).scalar_one_or_none()
    if not batch:
        raise HTTPException(status_code=404, detail="Import batch not found")

    msg_rows = (
        await db.execute(
            select(Message, Channel.username)
            .join(Channel, Channel.id == Message.channel_id)
            .where(Message.import_batch_id == batch_id)
        )
    ).all()

    channels: dict = {}
    for m, uname in msg_rows:
        ch = channels.setdefault(uname, {"username": uname, "messages": 0, "flagged": 0, "risk": "-"})
        ch["messages"] += 1

    alert_rows = (
        await db.execute(
            select(Alert, Channel.username)
            .options(selectinload(Alert.message))
            .join(Message, Message.id == Alert.message_id)
            .join(Channel, Channel.id == Message.channel_id)
            .where(Message.import_batch_id == batch_id)
            .order_by(Alert.score.desc())
        )
    ).all()
    for a, uname in alert_rows:
        ch = channels.get(uname)
        if ch:
            ch["flagged"] += 1
            if ch["risk"] == "-":
                ch["risk"] = a.risk_level

    ident_rows = (
        await db.execute(
            select(Identifier.type, Identifier.value, func.count(Identifier.id))
            .join(Message, Message.id == Identifier.message_id)
            .where(Message.import_batch_id == batch_id)
            .group_by(Identifier.type, Identifier.value)
            .order_by(func.count(Identifier.id).desc())
            .limit(40)
        )
    ).all()
    top_identifiers = [{"type": t, "value": v, "count": n} for t, v, n in ident_rows]

    cat_rows = (
        await db.execute(
            select(Alert.categories, func.count(Alert.id))
            .join(Message, Message.id == Alert.message_id)
            .where(Message.import_batch_id == batch_id)
            .group_by(Alert.categories)
        )
    ).all()
    cat_counts: dict = {}
    for cats_s, n in cat_rows:
        for c in (cats_s or "").split(","):
            c = c.strip()
            if c:
                cat_counts[c] = cat_counts.get(c, 0) + n
    categories = [
        {"category": k, "count": v}
        for k, v in sorted(cat_counts.items(), key=lambda kv: -kv[1])[:12]
    ]

    samples = [
        {
            "channel": uname,
            "risk": a.risk_level,
            "score": a.score,
            "date": a.message.created_at.isoformat() if a.message and a.message.created_at else None,
            "text": (a.message.text if a.message else "") or "",
            "ocr": (a.message.ocr_text if a.message else "") or "",
            "media_path": (a.message.media_path if a.message else "") or "",
        }
        for a, uname in alert_rows[:12]
    ]

    stats = {
        "rows": batch.imported_count + batch.duplicate_count,
        "channels": list(channels.values()),
        "top_identifiers": top_identifiers,
        "categories": categories,
        "flagged_samples": samples,
    }
    batch_dict = {
        "id": batch.id,
        "filename": batch.filename,
        "source_type": batch.source_type,
        "imported_count": batch.imported_count,
        "duplicate_count": batch.duplicate_count,
        "failed_count": batch.failed_count,
    }
    pdf_bytes = generate_import_batch_pdf(batch_dict, stats)
    import re as _re
    safe = _re.sub(r"[^A-Za-z0-9_-]", "_", batch.filename)[:40]
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f"attachment; filename=telemonitor_import_{batch_id}_{safe}_report.pdf",
            "Access-Control-Expose-Headers": "Content-Disposition",
        },
    )
