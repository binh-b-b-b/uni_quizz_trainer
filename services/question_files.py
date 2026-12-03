import json
import uuid
from pathlib import Path

from services.quiz_package import load_quiz_package, read_package_media

QUESTION_FILES_DIR = Path("question_files")
QUESTION_FILES_INDEX = Path("question_files.json")
DELETED_QUESTION_FILES_DIR = Path("deleted questions")
ALLOWED_EXTENSIONS = {".quiz", ".zip"}


def _read_index() -> list:
    if not QUESTION_FILES_INDEX.exists():
        return []
    records = json.loads(QUESTION_FILES_INDEX.read_text(encoding="utf-8"))
    if not isinstance(records, list):
        raise ValueError("Question file index must contain a list")
    return records


def list_question_files() -> list:
    files = []
    for record in _read_index():
        extension = record.get("extension")
        if extension not in ALLOWED_EXTENSIONS:
            continue
        path = QUESTION_FILES_DIR / f"{record['id']}{extension}"
        if path.is_file():
            files.append({
                "id": record["id"],
                "name": record["name"],
                "title": record["title"],
                "description": record["description"],
                "size": record["size"],
            })
    return files


def save_question_file(file_bytes: bytes, filename: str) -> dict:
    safe_name = Path(filename).name
    extension = Path(safe_name).suffix.lower()
    if not safe_name or extension not in ALLOWED_EXTENSIONS:
        raise ValueError("Only .quiz and .zip packages are supported")

    package = load_quiz_package(file_bytes)

    file_id = str(uuid.uuid4())
    QUESTION_FILES_DIR.mkdir(parents=True, exist_ok=True)
    (QUESTION_FILES_DIR / f"{file_id}{extension}").write_bytes(file_bytes)

    record = {
        "id": file_id,
        "name": safe_name,
        "title": package.title,
        "description": package.description,
        "extension": extension,
        "size": len(file_bytes),
    }
    records = _read_index()
    records.insert(0, record)
    QUESTION_FILES_INDEX.write_text(
        json.dumps(records, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    return {
        "id": file_id,
        "name": safe_name,
        "title": package.title,
        "description": package.description,
        "size": len(file_bytes),
    }


def rename_question_file(file_id: str, new_name: str) -> dict | None:
    try:
        normalized_id = str(uuid.UUID(file_id))
    except ValueError:
        return None

    name = Path(new_name.strip().replace("\\", "/")).name
    if not name:
        raise ValueError("A filename is required")

    records = _read_index()
    for record in records:
        if record.get("id") != normalized_id:
            continue

        extension = record.get("extension")
        if extension not in ALLOWED_EXTENSIONS:
            return None
        if not (QUESTION_FILES_DIR / f"{normalized_id}{extension}").is_file():
            return None

        supplied_extension = Path(name).suffix.lower()
        if supplied_extension in ALLOWED_EXTENSIONS:
            if supplied_extension != extension:
                raise ValueError(f"Filename must keep the {extension} extension")
            stem = name[:-len(supplied_extension)]
        else:
            stem = name

        stem = stem.rstrip(". ")
        if not stem or any(character in '<>:"|?*' or ord(character) < 32 for character in stem):
            raise ValueError("Filename contains invalid characters")

        record["name"] = f"{stem}{extension}"
        QUESTION_FILES_INDEX.write_text(
            json.dumps(records, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        return {
            "id": normalized_id,
            "name": record["name"],
            "title": record["title"],
            "description": record["description"],
            "size": record["size"],
        }

    return None


def delete_question_file(file_id: str) -> bool:
    try:
        normalized_id = str(uuid.UUID(file_id))
    except ValueError:
        return False

    records = _read_index()
    for index, record in enumerate(records):
        if record.get("id") != normalized_id:
            continue

        extension = record.get("extension")
        if extension not in ALLOWED_EXTENSIONS:
            return False

        file_path = QUESTION_FILES_DIR / f"{normalized_id}{extension}"
        archived_path = None
        if file_path.is_file():
            DELETED_QUESTION_FILES_DIR.mkdir(parents=True, exist_ok=True)
            original_name = Path(str(record.get("name") or "").replace("\\", "/")).name
            archived_name = original_name or f"question{extension}"
            prefix = f"{normalized_id}_"
            if len(archived_name) > 255 - len(prefix):
                suffix = Path(archived_name).suffix
                stem = archived_name[:-len(suffix)] if suffix else archived_name
                max_stem_length = 255 - len(prefix) - len(suffix)
                archived_name = (
                    f"{stem[:max_stem_length]}{suffix}"
                    if max_stem_length > 0
                    else f"question{extension}"
                )
            archived_path = DELETED_QUESTION_FILES_DIR / f"{prefix}{archived_name}"
            if archived_path.exists():
                raise FileExistsError(f"Deleted question file already exists: {archived_path.name}")
            file_path.replace(archived_path)

        records.pop(index)
        try:
            QUESTION_FILES_INDEX.write_text(
                json.dumps(records, ensure_ascii=False, indent=2),
                encoding="utf-8",
            )
        except OSError:
            if archived_path is not None:
                try:
                    archived_path.replace(file_path)
                except OSError as rollback_error:
                    raise RuntimeError(
                        "Could not update the question file index or restore the archived file"
                    ) from rollback_error
            raise
        return True

    return False


def get_question_file(file_id: str) -> tuple[dict, bytes] | None:
    try:
        normalized_id = str(uuid.UUID(file_id))
    except ValueError:
        return None

    for record in _read_index():
        if record.get("id") != normalized_id:
            continue
        extension = record.get("extension")
        if extension not in ALLOWED_EXTENSIONS:
            return None
        path = QUESTION_FILES_DIR / f"{normalized_id}{extension}"
        if not path.is_file():
            return None
        metadata = {
            "id": normalized_id,
            "name": record["name"],
            "title": record["title"],
            "description": record["description"],
            "size": record["size"],
        }
        return metadata, path.read_bytes()
    return None


def get_question_media(file_id: str, image_path: str) -> tuple[bytes, str] | None:
    stored_file = get_question_file(file_id)
    if not stored_file:
        return None
    _, file_bytes = stored_file
    return read_package_media(file_bytes, image_path)
