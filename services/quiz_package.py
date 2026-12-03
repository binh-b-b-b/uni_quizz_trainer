import json
import re
import zipfile
from io import BytesIO
from pathlib import PurePosixPath

from pydantic import ValidationError

from models.schemas import QuizPackage


IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".svg"}
IDENTIFIER_PATTERN = re.compile(r"^[A-Za-z0-9_-]+$")


def is_valid_media_path(image_path: str) -> bool:
    if "\\" in image_path or not image_path.startswith("media/"):
        return False
    path = PurePosixPath(image_path)
    return (
        len(path.parts) == 2
        and path.as_posix() == image_path
        and path.parts[0] == "media"
        and path.parts[1] not in {"", ".", ".."}
        and path.suffix.lower() in IMAGE_EXTENSIONS
    )


def _validate_archive_entries(archive: zipfile.ZipFile) -> set[str]:
    names = [entry.filename for entry in archive.infolist()]
    if len(names) != len(set(names)):
        raise ValueError("The package contains duplicate ZIP paths")

    media_files = set()
    has_questions = False
    has_media = False

    for entry in archive.infolist():
        name = entry.filename
        if name == "questions.json" and not entry.is_dir():
            has_questions = True
        elif name == "media/" and entry.is_dir():
            has_media = True
        elif name.startswith("media/") and not entry.is_dir():
            if not is_valid_media_path(name):
                raise ValueError(f"Invalid media file path: {name}")
            has_media = True
            media_files.add(name)
        else:
            raise ValueError(f"Unexpected item in package root: {name}")

    if not has_questions:
        raise ValueError("The package must contain questions.json at its root")
    if not has_media:
        raise ValueError("The package must contain a media/ directory")
    return media_files


def _validate_questions(package: QuizPackage, media_files: set[str]) -> None:
    if not package.title.strip():
        raise ValueError("The package title cannot be empty")
    if package.total_questions != len(package.questions):
        raise ValueError("total_questions must match the questions array length")

    question_ids = [question.id for question in package.questions]
    if len(question_ids) != len(set(question_ids)):
        raise ValueError("Question IDs must be unique")

    for question in package.questions:
        option_ids = [option.id for option in question.options]
        if any(not IDENTIFIER_PATTERN.fullmatch(option_id) for option_id in option_ids):
            raise ValueError(f"Question {question.id} has an invalid option ID")
        if len(option_ids) != len(set(option_ids)):
            raise ValueError(f"Question {question.id} has duplicate option IDs")
        if len(question.correct_answers) != len(set(question.correct_answers)):
            raise ValueError(f"Question {question.id} has duplicate correct answers")
        if not set(question.correct_answers).issubset(option_ids):
            raise ValueError(f"Question {question.id} references an unknown correct answer")
        if question.type == "single_choice" and len(question.correct_answers) != 1:
            raise ValueError(f"Question {question.id} must have exactly one correct answer")
        if question.type == "multiple_choice" and len(question.correct_answers) < 2:
            raise ValueError(f"Question {question.id} must have multiple correct answers")

        image_paths = list(question.question.images)
        image_paths.extend(image for option in question.options for image in option.images)
        if question.explanation is not None:
            image_paths.extend(question.explanation.images)
        for image_path in image_paths:
            if not is_valid_media_path(image_path):
                raise ValueError(f"Invalid image path in question {question.id}: {image_path}")
            if image_path not in media_files:
                raise ValueError(f"Image file is missing from package: {image_path}")


def load_quiz_package(file_bytes: bytes) -> QuizPackage:
    try:
        archive = zipfile.ZipFile(BytesIO(file_bytes))
    except zipfile.BadZipFile as error:
        raise ValueError("The selected file is not a valid ZIP package") from error

    with archive:
        media_files = _validate_archive_entries(archive)
        try:
            payload = json.loads(archive.read("questions.json").decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError, RuntimeError, zipfile.BadZipFile) as error:
            raise ValueError("questions.json must be valid UTF-8 JSON without a BOM") from error
        try:
            package = QuizPackage.model_validate(payload)
        except ValidationError as error:
            raise ValueError(f"Invalid questions.json: {error}") from error
        _validate_questions(package, media_files)
        return package


def read_package_media(file_bytes: bytes, image_path: str) -> tuple[bytes, str] | None:
    if not is_valid_media_path(image_path):
        return None
    try:
        with zipfile.ZipFile(BytesIO(file_bytes)) as archive:
            if image_path not in archive.namelist():
                return None
            suffix = PurePosixPath(image_path).suffix.lower()
            return archive.read(image_path), suffix
    except zipfile.BadZipFile:
        return None
