# QuizGen — Python / FastAPI

Ứng dụng nhận các gói câu hỏi `.quiz`/`.zip` và cho phép bắt đầu làm bài trực
tiếp. Không cần đăng nhập.

## Setup

```bash
# 1. Create and activate virtual environment
python -m venv venv
venv\Scripts\activate        # Windows
source venv/bin/activate     # Mac/Linux

# 2. Install dependencies
pip install -r requirements.txt

# 3. Run the server
uvicorn main:app --reload
```

Mở http://localhost:8000, thêm file câu hỏi vào thư viện, chọn và xác nhận file,
chọn thời gian (nếu cần), rồi bắt đầu làm bài. Chỉ các file `.quiz`/`.zip` có
cấu trúc gói hợp lệ mới được lưu. File được lưu trong `question_files/` và
không đưa vào Git.

Nút **Xóa vĩnh viễn** sẽ xóa bộ câu hỏi khỏi thư viện và ổ đĩa; thao tác này
không thể hoàn tác.

## Định dạng gói câu hỏi

Mỗi file `.quiz` hoặc `.zip` là một ZIP, chỉ gồm `questions.json` và thư mục
`media/` ở gốc:

```
ten_bo_de.quiz
├── questions.json
└── media/
    ├── q001_question_1.png
    └── q001_explain_1.jpg
```

`questions.json` phải là JSON UTF-8 không BOM. Ví dụ:

```json
{
  "schema_version": "1.0",
  "title": "Tên bộ đề",
  "description": "Mô tả",
  "total_questions": 1,
  "questions": [
    {
      "id": "q_001",
      "type": "single_choice",
      "tags": ["Chương 1"],
      "question": {
        "text": "Câu hỏi có thể dùng **Markdown** và $E=mc^2$.",
        "images": ["media/q001_question_1.png"]
      },
      "options": [
        {"id": "A", "text": "Đáp án A", "images": []},
        {"id": "B", "text": "Đáp án B", "images": []}
      ],
      "correct_answers": ["B"],
      "explanation": {
        "text": "Giải thích đáp án.",
        "images": ["media/q001_explain_1.jpg"]
      }
    }
  ]
}
```

Mỗi câu cần ID duy nhất không dấu, loại `single_choice` (đúng một đáp án) hoặc
`multiple_choice` (đúng từ hai đáp án), từ 2 đến 6 lựa chọn, và `correct_answers`
chứa ID lựa chọn đúng. `total_questions` phải bằng số phần tử trong `questions`.
`description`, `tags` và `explanation` có thể bỏ qua; nếu không có mô tả/nhãn/
hình ảnh, dùng chuỗi rỗng hoặc mảng rỗng (`[]`), không dùng `null` (ngoại trừ
`explanation`). Mỗi `question`, `option` và `explanation` có `text` và `images`.

Đường dẫn hình ảnh phải dùng dấu `/`, bắt đầu bằng `media/`, trỏ tới file nằm
trực tiếp trong thư mục đó; hỗ trợ PNG, JPG/JPEG, WEBP và SVG. Nên đặt tên theo
mẫu `<id_câu_hỏi>_<vị_trí>_<số_thứ_tự>.<đuôi_ảnh>`.

## Project structure

```
main.py                  FastAPI app, mounts routers + static files
requirements.txt         Python dependencies

routers/
  quiz.py                /quiz/from-file/{file_id}
  question_files.py      /question-files/ upload, rename, delete, and media endpoints

services/
  quiz_package.py        Validates ZIP packages and extracts questions/media
  question_files.py      Stores, lists, renames, and permanently deletes question files

question_files/          Uploaded question packages

models/
  schemas.py             Pydantic models for all request/response shapes

static/
  index.html             Single-page app HTML
  style.css              All styles
  app.js                 All frontend logic
```