from typing import Literal

from pydantic import BaseModel, Field


class TextWithImages(BaseModel):
    text: str
    images: list[str]


class QuizOption(BaseModel):
    id: str
    text: str
    images: list[str]


class QuizQuestion(BaseModel):
    id: str = Field(pattern=r"^[A-Za-z0-9_-]+$")
    type: Literal["single_choice", "multiple_choice"]
    tags: list[str] = Field(default_factory=list)
    question: TextWithImages
    options: list[QuizOption] = Field(min_length=2, max_length=6)
    correct_answers: list[str] = Field(min_length=1)
    explanation: TextWithImages | None = None


class QuizPackage(BaseModel):
    schema_version: Literal["1.0"]
    title: str = Field(min_length=1)
    description: str = ""
    total_questions: int = Field(ge=1)
    questions: list[QuizQuestion] = Field(min_length=1)


class QuestionFileInfo(BaseModel):
    id: str
    name: str
    title: str
    description: str
    size: int


class QuestionFileRename(BaseModel):
    name: str = Field(min_length=1, max_length=255)
