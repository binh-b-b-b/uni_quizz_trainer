from fastapi import APIRouter, HTTPException
from models.schemas import QuizPackage
from services.quiz_package import load_quiz_package
from services.question_files import get_question_file

router = APIRouter(prefix="/quiz", tags=["quiz"])


@router.post("/from-file/{file_id}", response_model=QuizPackage)
def from_file(file_id: str):
    stored_file = get_question_file(file_id)
    if not stored_file:
        raise HTTPException(status_code=404, detail="Question file not found")
    _, file_bytes = stored_file
    try:
        return load_quiz_package(file_bytes)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error