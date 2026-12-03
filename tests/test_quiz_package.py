import json
import zipfile
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from main import app
from services.question_files import (
    get_question_file,
    get_question_media,
    list_question_files,
    rename_question_file,
    save_question_file,
)
from services.quiz_package import load_quiz_package


QUESTION_IMAGE = b"question image bytes"
OPTION_IMAGE = b"option image bytes"
EXPLANATION_IMAGE = b"explanation image bytes"


def sample_package_data() -> dict:
    return {
        "schema_version": "1.0",
        "title": "Bộ đề Vật lý",
        "description": "Câu hỏi về năng lượng",
        "total_questions": 2,
        "questions": [
            {
                "id": "q_001",
                "type": "single_choice",
                "tags": ["Chương 1", "Dễ"],
                "question": {
                    "text": "Năng lượng tương đương khối lượng theo công thức nào? $E=mc^2$",
                    "images": ["media/q001_question.png"],
                },
                "options": [
                    {"id": "A", "text": "E = mv", "images": []},
                    {"id": "B", "text": "E = mc^2", "images": ["media/q001_opt_b.png"]},
                ],
                "correct_answers": ["B"],
                "explanation": {
                    "text": "**Einstein** đưa ra hệ thức trên.",
                    "images": ["media/q001_explain.png"],
                },
            },
            {
                "id": "q_002",
                "type": "multiple_choice",
                "question": {"text": "Chọn hai đáp án đúng", "images": []},
                "options": [
                    {"id": "A", "text": "Đúng A", "images": []},
                    {"id": "B", "text": "Sai", "images": []},
                    {"id": "C", "text": "Đúng C", "images": []},
                ],
                "correct_answers": ["A", "C"],
            },
        ],
    }


def make_package(data: dict | None = None, json_bytes: bytes | None = None, extra_entries: dict | None = None) -> bytes:
    payload = data if data is not None else sample_package_data()
    encoded_json = json_bytes if json_bytes is not None else json.dumps(payload, ensure_ascii=False).encode("utf-8")
    output = BytesIO()
    with zipfile.ZipFile(output, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("questions.json", encoded_json)
        archive.writestr("media/", b"")
        archive.writestr("media/q001_question.png", QUESTION_IMAGE)
        archive.writestr("media/q001_opt_b.png", OPTION_IMAGE)
        archive.writestr("media/q001_explain.png", EXPLANATION_IMAGE)
        for name, content in (extra_entries or {}).items():
            archive.writestr(name, content)
    return output.getvalue()


class QuizPackageTests(unittest.TestCase):
    def test_only_accepts_quiz_packages_without_conversion_endpoint(self):
        with TestClient(app) as client:
            upload = client.post(
                "/question-files/",
                files={"file": ("questions.docx", b"not a quiz package", "application/octet-stream")},
            )
            conversion = client.post(
                "/question-files/convert",
                files={"file": ("questions.docx", b"not a quiz package", "application/octet-stream")},
            )

        self.assertEqual(upload.status_code, 400)
        self.assertEqual(conversion.status_code, 404)

    def test_loads_metadata_questions_and_utf8_text(self):
        package = load_quiz_package(make_package())

        self.assertEqual(package.title, "Bộ đề Vật lý")
        self.assertEqual(package.description, "Câu hỏi về năng lượng")
        self.assertEqual(package.questions[0].question.text, "Năng lượng tương đương khối lượng theo công thức nào? $E=mc^2$")
        self.assertEqual(package.questions[0].correct_answers, ["B"])
        self.assertEqual(package.questions[1].type, "multiple_choice")

    def test_rejects_utf8_bom(self):
        payload = json.dumps(sample_package_data(), ensure_ascii=False).encode("utf-8")

        with self.assertRaisesRegex(ValueError, "UTF-8 JSON without a BOM"):
            load_quiz_package(make_package(json_bytes=b"\xef\xbb\xbf" + payload))

    def test_rejects_mismatched_question_count(self):
        data = sample_package_data()
        data["total_questions"] = 1

        with self.assertRaisesRegex(ValueError, "total_questions"):
            load_quiz_package(make_package(data))

    def test_rejects_null_arrays_and_single_answer_multiple_choice(self):
        data = sample_package_data()
        data["questions"][0]["question"]["images"] = None

        with self.assertRaisesRegex(ValueError, "Invalid questions.json"):
            load_quiz_package(make_package(data))

        data = sample_package_data()
        data["questions"][1]["correct_answers"] = ["A"]
        with self.assertRaisesRegex(ValueError, "must have multiple correct answers"):
            load_quiz_package(make_package(data))

    def test_rejects_non_posix_or_missing_image_paths(self):
        data = sample_package_data()
        data["questions"][0]["question"]["images"] = ["media/../secret.png"]

        with self.assertRaisesRegex(ValueError, "Invalid image path"):
            load_quiz_package(make_package(data))

        data["questions"][0]["question"]["images"] = ["media/missing.png"]
        with self.assertRaisesRegex(ValueError, "missing from package"):
            load_quiz_package(make_package(data))

    def test_rejects_unexpected_root_items_and_invalid_answer_ids(self):
        with self.assertRaisesRegex(ValueError, "Unexpected item"):
            load_quiz_package(make_package(extra_entries={"readme.txt": b"not allowed"}))

        data = sample_package_data()
        data["questions"][0]["correct_answers"] = ["Z"]
        with self.assertRaisesRegex(ValueError, "unknown correct answer"):
            load_quiz_package(make_package(data))

    def test_saved_package_is_listed_and_serves_referenced_media(self):
        with TemporaryDirectory() as temp_dir:
            root = Path(temp_dir)
            with (
                patch("services.question_files.QUESTION_FILES_DIR", root / "files"),
                patch("services.question_files.QUESTION_FILES_INDEX", root / "files.json"),
            ):
                saved = save_question_file(make_package(), "physics.quiz")

                self.assertEqual(saved["title"], "Bộ đề Vật lý")
                self.assertEqual(list_question_files(), [saved])
                self.assertEqual(
                    get_question_media(saved["id"], "media/q001_question.png"),
                    (QUESTION_IMAGE, ".png"),
                )
                self.assertIsNone(get_question_media(saved["id"], "media/../secret.png"))

    def test_api_upload_quiz_and_media_flow(self):
        with TemporaryDirectory() as temp_dir:
            root = Path(temp_dir)
            with (
                patch("services.question_files.QUESTION_FILES_DIR", root / "files"),
                patch("services.question_files.QUESTION_FILES_INDEX", root / "files.json"),
                patch("services.question_files.DELETED_QUESTION_FILES_DIR", root / "deleted questions"),
                TestClient(app) as client,
            ):
                package_bytes = make_package()
                upload = client.post(
                    "/question-files/",
                    files={"file": ("physics.quiz", package_bytes, "application/zip")},
                )
                self.assertEqual(upload.status_code, 201)
                file_id = upload.json()["id"]

                listing = client.get("/question-files/")
                self.assertEqual(listing.status_code, 200)
                self.assertEqual(listing.json()[0]["title"], "Bộ đề Vật lý")

                rename = client.patch(
                    f"/question-files/{file_id}",
                    json={"name": "mechanics"},
                )
                self.assertEqual(rename.status_code, 200)
                self.assertEqual(rename.json()["name"], "mechanics.quiz")
                self.assertEqual(
                    client.patch(
                        f"/question-files/{file_id}",
                        json={"name": "mechanics.zip"},
                    ).status_code,
                    400,
                )

                listing = client.get("/question-files/")
                self.assertEqual(listing.json()[0]["name"], "mechanics.quiz")

                quiz = client.post(f"/quiz/from-file/{file_id}")
                self.assertEqual(quiz.status_code, 200)
                self.assertEqual(quiz.json()["questions"][1]["correct_answers"], ["A", "C"])

                image = client.get(f"/question-files/{file_id}/media/media/q001_question.png")
                self.assertEqual(image.status_code, 200)
                self.assertEqual(image.content, QUESTION_IMAGE)
                self.assertEqual(image.headers["content-type"], "image/png")

                deletion = client.delete(f"/question-files/{file_id}")
                self.assertEqual(deletion.status_code, 204)
                self.assertEqual(client.get("/question-files/").json(), [])
                archived_files = list((root / "deleted questions").iterdir())
                self.assertEqual(len(archived_files), 1)
                self.assertEqual(archived_files[0].read_bytes(), package_bytes)
                self.assertEqual(
                    client.get(f"/question-files/{file_id}/media/media/q001_question.png").status_code,
                    404,
                )

    def test_rename_question_file_preserves_package_and_extension(self):
        with TemporaryDirectory() as temp_dir:
            root = Path(temp_dir)
            package = make_package()
            with (
                patch("services.question_files.QUESTION_FILES_DIR", root / "files"),
                patch("services.question_files.QUESTION_FILES_INDEX", root / "files.json"),
            ):
                saved = save_question_file(package, "physics.quiz")

                renamed = rename_question_file(saved["id"], "advanced.physics")

                self.assertEqual(renamed["name"], "advanced.physics.quiz")
                self.assertEqual(get_question_file(saved["id"]), (renamed, package))
                with self.assertRaises(ValueError):
                    rename_question_file(saved["id"], "advanced.zip")
                self.assertEqual(list_question_files(), [renamed])


if __name__ == "__main__":
    unittest.main()
