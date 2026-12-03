import mimetypes

from fastapi import APIRouter, File, HTTPException, UploadFile
from fastapi.responses import Response

from models.schemas import QuestionFileInfo, QuestionFileRename
from services.question_files import (
    delete_question_file,
    get_question_media,
    list_question_files,
    rename_question_file,
    save_question_file,
)

router = APIRouter(prefix="/question-files", tags=["question files"])


@router.get("/", response_model=list[QuestionFileInfo])
def get_question_files():
    return list_question_files()


@router.post("/", response_model=QuestionFileInfo, status_code=201)
async def upload_question_file(file: UploadFile = File(...)):
    if not file.filename:
        raise HTTPException(status_code=400, detail="A filename is required")
    try:
        return save_question_file(await file.read(), file.filename)
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error


@router.patch("/{file_id}", response_model=QuestionFileInfo)
def rename_question_file_endpoint(file_id: str, request: QuestionFileRename):
    try:
        renamed = rename_question_file(file_id, request.name)
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error
    if not renamed:
        raise HTTPException(status_code=404, detail="Question file not found")
    return renamed


@router.delete("/{file_id}", status_code=204, response_class=Response)
def remove_question_file_endpoint(file_id: str) -> Response:
    if not delete_question_file(file_id):
        raise HTTPException(status_code=404, detail="Question file not found")
    return Response(status_code=204)


@router.get("/{file_id}/media/{asset_path:path}")
def get_question_file_media(file_id: str, asset_path: str):
    media = get_question_media(file_id, asset_path)
    if not media:
        raise HTTPException(status_code=404, detail="Question image not found")
    content, extension = media
    media_type = mimetypes.guess_type(f"image{extension}")[0] or "application/octet-stream"
    return Response(
        content=content,
        media_type=media_type,
        headers={"X-Content-Type-Options": "nosniff"},
    )
