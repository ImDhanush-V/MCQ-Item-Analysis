from __future__ import annotations

from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session, joinedload

from app.database.session import get_db
from app.models import Question
from app.services.export_service import export_docx, export_excel, export_json, serialize_question

router = APIRouter(prefix="/exports", tags=["exports"])


@router.get("/{fmt}")
def download_export(fmt: str, status: str = "", db: Session = Depends(get_db)):
    q = (
        db.query(Question)
        .options(joinedload(Question.options), joinedload(Question.sources), joinedload(Question.validations), joinedload(Question.versions))
        .order_by(Question.id)
    )
    if status:
        q = q.filter(Question.status == status)
    items = [serialize_question(r) for r in q.all()]

    if fmt == "xlsx":
        return Response(
            content=export_excel(items),
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": 'attachment; filename="MedQGen_Questions.xlsx"'},
        )
    if fmt == "docx":
        return Response(
            content=export_docx(items),
            media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            headers={"Content-Disposition": 'attachment; filename="MedQGen_Questions.docx"'},
        )
    return Response(
        content=export_json(items),
        media_type="application/json",
        headers={"Content-Disposition": 'attachment; filename="MedQGen_Questions.json"'},
    )
