// ── State ────────────────────────────────────────────
const state = {
  questionFiles: [],
  selectedFileId: null,
  selectedFile: null,
  questions: [],
  answers: {},          // { index: answerRecord }
  currentIndex: 0,
  selectedOptions: [],  // for current question (multi-answer support)
  timerInterval: null,
  timeLeft: null,
  isFinished: false,
}

const API = ""   // same origin

// ── Utilities ────────────────────────────────────────

function api(path, options = {}) {
  return fetch(API + path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  })
}

function showToast(msg) {
  let t = document.getElementById("toast")
  if (!t) {
    t = document.createElement("div")
    t.id = "toast"
    t.className = "toast"
    document.body.appendChild(t)
  }
  t.textContent = msg
  t.classList.add("show")
  setTimeout(() => t.classList.remove("show"), 2500)
}

function showError(id, msg) {
  const el = document.getElementById(id)
  if (!el) return
  el.textContent = msg
  el.classList.remove("hidden")
}

function clearError(id) {
  const el = document.getElementById(id)
  if (el) el.classList.add("hidden")
}

function setSetupLocked(locked) {
  const setup = document.getElementById("setup-controls")
  setup.inert = locked
  setup.classList.toggle("inert", locked)
}

function showQuestionView() {
  document.getElementById("quiz-placeholder").classList.add("hidden")
  document.getElementById("question-area").classList.remove("hidden")
  document.getElementById("nav-result-score").classList.add("hidden")
  document.getElementById("question-nav-empty").classList.add("hidden")
  document.getElementById("question-nav").classList.remove("hidden")
  document.getElementById("finish-exam-button").classList.remove("hidden")
  document.getElementById("start-quiz-button").classList.add("hidden")
  document.getElementById("post-quiz-actions").classList.add("hidden")
  document.getElementById("quit-quiz-button").classList.remove("hidden")
  setSetupLocked(true)
}

// ── Question file library ─────────────────────────────

async function loadQuestionFiles() {
  try {
    const res = await api("/question-files/")
    const files = await res.json()
    if (!res.ok) {
      showError("doc-error", files.detail || "Không thể tải danh sách file")
      return
    }

    state.questionFiles = files
    state.selectedFile = files.find(file => file.id === state.selectedFileId) || null
    if (!state.selectedFile) {
      state.selectedFileId = null
    }
    renderQuestionFiles()
  } catch (error) {
    showError("doc-error", `Không thể tải danh sách file: ${error.message}`)
  }
}

function renderQuestionFiles() {
  const list = document.getElementById("question-file-list")
  list.replaceChildren()

  if (state.questionFiles.length === 0) {
    const empty = document.createElement("li")
    empty.className = "file-list-empty"
    empty.textContent = "Chưa có file nào. Nhấn “+ Thêm file” để lưu file câu hỏi."
    list.appendChild(empty)
  }

  state.questionFiles.forEach(file => {
    const item = document.createElement("li")
    const button = document.createElement("button")
    button.type = "button"
    button.className = "question-file-option"
    button.classList.toggle("selected", file.id === state.selectedFileId)
    button.setAttribute("aria-pressed", file.id === state.selectedFileId)

    const info = document.createElement("span")
    info.className = "question-file-info"
    const title = document.createElement("span")
    title.className = "question-file-title"
    title.textContent = file.name
    info.append(title)
    const size = document.createElement("span")
    size.className = "question-file-size"
    size.textContent = formatFileSize(file.size)

    button.append(info, size)
    button.addEventListener("click", () => selectQuestionFile(file.id))
    item.appendChild(button)
    list.appendChild(item)
  })

  document.getElementById("start-quiz-button").disabled = !state.selectedFile
  document.getElementById("rename-selected-file-button").disabled = !state.selectedFile
  document.getElementById("delete-selected-file-button").disabled = !state.selectedFile
}

function formatFileSize(bytes) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function selectQuestionFile(fileId) {
  state.selectedFileId = fileId
  state.selectedFile = state.questionFiles.find(file => file.id === fileId) || null
  clearError("doc-error")
  renderQuestionFiles()
}

async function renameSelectedQuestionFile() {
  const file = state.selectedFile
  if (!file) return

  const name = prompt("Tên mới (phần mở rộng .quiz hoặc .zip sẽ được giữ):", file.name)
  if (name === null) return

  clearError("doc-error")
  try {
    const res = await api(`/question-files/${encodeURIComponent(file.id)}`, {
      method: "PATCH",
      body: JSON.stringify({ name }),
    })
    const data = await res.json()
    if (!res.ok) {
      showError("doc-error", data.detail || "Không thể đổi tên file")
      return
    }

    state.questionFiles = state.questionFiles.map(item => item.id === file.id ? data : item)
    state.selectedFile = data
    renderQuestionFiles()
    showToast("Đã đổi tên file")
  } catch (error) {
    showError("doc-error", `Không thể đổi tên file: ${error.message}`)
  }
}

async function deleteSelectedQuestionFile() {
  const file = state.selectedFile
  if (!file || !confirm(`Xóa vĩnh viễn bộ câu hỏi "${file.name}"? Thao tác này không thể hoàn tác.`)) return

  const previousFiles = state.questionFiles
  const previousSelectedFileId = state.selectedFileId
  state.questionFiles = state.questionFiles.filter(item => item.id !== file.id)
  state.selectedFileId = null
  state.selectedFile = null
  renderQuestionFiles()
  clearError("doc-error")

  const restoreSelection = () => {
    state.questionFiles = previousFiles
    if (!state.selectedFile) {
      state.selectedFileId = previousSelectedFileId
      state.selectedFile = file
    }
    renderQuestionFiles()
  }

  try {
    const res = await api(`/question-files/${encodeURIComponent(file.id)}`, { method: "DELETE" })
    if (!res.ok) {
      const data = await res.json()
      restoreSelection()
      showError("doc-error", data.detail || "Không thể xóa bộ câu hỏi")
      return
    }

    showToast("Đã xóa vĩnh viễn bộ câu hỏi")
  } catch (error) {
    restoreSelection()
    showError("doc-error", `Không thể xóa bộ câu hỏi: ${error.message}`)
  }
}

async function uploadQuestionFile(input) {
  const file = input.files[0]
  if (!file) return

  clearError("doc-error")
  const button = document.getElementById("add-question-file-button")
  button.disabled = true
  button.textContent = "Đang lưu…"

  try {
    const formData = new FormData()
    formData.append("file", file)
    const res = await fetch(API + "/question-files/", { method: "POST", body: formData })
    const data = await res.json()
    if (!res.ok) {
      showError("doc-error", data.detail || "Không thể lưu gói câu hỏi")
      return
    }

    state.selectedFileId = data.id
    state.selectedFile = data
    await loadQuestionFiles()
    showToast("Đã lưu gói câu hỏi")
  } catch (error) {
    showError("doc-error", `Không thể lưu gói câu hỏi: ${error.message}`)
  } finally {
    input.value = ""
    button.disabled = false
    button.textContent = "+ Thêm file"
  }
}

function toggleTimeLimit() {
  const enabled = document.getElementById("enable-time-limit").checked
  const input = document.getElementById("time-limit-minutes")
  input.disabled = !enabled
  if (!enabled) input.value = ""
}

function getTimeLimit() {
  if (!document.getElementById("enable-time-limit").checked) return null
  const minutes = Number(document.getElementById("time-limit-minutes").value)
  if (!Number.isInteger(minutes) || minutes < 1) return undefined
  return minutes * 60
}

function normalizeQuizQuestion(question, index) {
  const correctAnswers = new Set(question.correct_answers)
  return {
    id: index,
    type: question.type,
    tags: question.tags,
    question: question.question.text,
    questionImages: question.question.images,
    options: question.options.map(option => option.text),
    optionImages: question.options.map(option => option.images),
    correct_answers: question.options
      .map((option, optionIndex) => correctAnswers.has(option.id) ? optionIndex : null)
      .filter(optionIndex => optionIndex !== null),
    is_multi: question.type === "multiple_choice",
    explanation: question.explanation?.text || "",
    explanationImages: question.explanation?.images || [],
  }
}

// ── Start quiz from a saved question file ─────────────

async function startDocQuiz() {
  clearError("doc-error")
  if (!state.selectedFile) return showError("doc-error", "Vui lòng chọn một file câu hỏi")
  const timeLimit = getTimeLimit()
  if (timeLimit === undefined) return showError("doc-error", "Nhập thời gian từ 1 phút trở lên hoặc chọn không giới hạn")

  const btn = document.getElementById("start-quiz-button")
  btn.textContent = "Đang đọc file…"
  btn.disabled = true

  try {
    const res = await api(`/quiz/from-file/${encodeURIComponent(state.selectedFile.id)}`, { method: "POST" })
    const data = await res.json()
    if (!res.ok) return showError("doc-error", data.detail || "Không thể đọc file câu hỏi")
    initQuiz(data.questions.map(normalizeQuizQuestion), timeLimit)
  } catch (error) {
    showError("doc-error", `Không thể đọc file câu hỏi: ${error.message}`)
  } finally {
    btn.textContent = "Bắt đầu làm bài →"
    btn.disabled = !state.selectedFile
  }
}

// ── Quiz initialisation ───────────────────────────────

function shuffle(array) {
  const arr = [...array]
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}

function shuffleQuestions(questions) {
  return shuffle(questions).map(q => {
    // Only shuffle options for multiple-choice and true-false
    if (!q.options || q.type === "true-false") return q

    // Track which indices are correct before shuffling
    const indexed = q.options.map((opt, i) => ({
      opt,
      images: q.optionImages[i],
      isCorrect: q.correct_answers.includes(i)
    }))

    const shuffled = shuffle(indexed)

    // Rebuild correct_answers indices based on new positions
    const newCorrectAnswers = shuffled
      .map((item, i) => item.isCorrect ? i : null)
      .filter(i => i !== null)

    return {
      ...q,
      options: shuffled.map(item => item.opt),
      optionImages: shuffled.map(item => item.images),
      correct_answers: newCorrectAnswers
    }
  })
}

function initQuiz(questions, timeLimit) {
  state.questions    = shuffleQuestions(questions)
  state.answers      = {}
  state.currentIndex = 0
  state.selectedOptions = []
  state.isFinished = false

  showQuestionView()
  buildSidebar()
  renderQuestion(0)
  startTimer(timeLimit)
}

// ── Sidebar ───────────────────────────────────────────

function buildSidebar() {
  const nav = document.getElementById("question-nav")
  nav.innerHTML = ""
  state.questions.forEach((_, i) => {
    const btn = document.createElement("button")
    btn.className = "nav-btn" + (i === 0 ? " current" : "")
    btn.textContent = i + 1
    btn.onclick = () => navigateTo(i)
    nav.appendChild(btn)
  })
}

function updateSidebar() {
  document.querySelectorAll(".nav-btn").forEach((btn, i) => {
    btn.className = "nav-btn"
    if (state.answers[i] !== undefined) {
      const status = state.isFinished
        ? (state.answers[i].isCorrect === true ? "correct" : "wrong")
        : "answered"
      btn.classList.add(status)
    }
    if (i === state.currentIndex) btn.classList.add("current")
  })
}

// ── Navigation ────────────────────────────────────────

function navigateTo(index) {
  if (state.isFinished) {
    state.currentIndex = index
    state.selectedOptions = []
    renderQuestion(index)
    updateSidebar()
    return
  }

  state.currentIndex = index
  state.selectedOptions = []
  renderQuestion(index)
  updateSidebar()
}

function escapeHtml(text) {
  const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }
  return String(text).replace(/[&<>"']/g, character => entities[character])
}

function renderMarkdown(text, inline = false) {
  const source = text || ""
  const fallback = escapeHtml(source).replace(/\n/g, inline ? " " : "<br>")
  if (!window.marked || !window.DOMPurify) return fallback
  const html = inline
    ? window.marked.parseInline(source)
    : window.marked.parse(source, { breaks: true })
  return window.DOMPurify.sanitize(html)
}

function mediaUrl(imagePath) {
  const path = imagePath.split("/").map(encodeURIComponent).join("/")
  return `/question-files/${encodeURIComponent(state.selectedFile.id)}/media/${path}`
}

function renderImages(images) {
  return images.map(imagePath =>
    `<img class="question-image" src="${escapeHtml(mediaUrl(imagePath))}" alt="" loading="lazy">`
  ).join("")
}

function typesetMath(element) {
  if (window.MathJax?.typesetPromise) {
    window.MathJax.typesetClear?.([element])
    window.MathJax.typesetPromise([element]).catch(error => console.error("Math rendering failed", error))
  }
}

// ── Render question ───────────────────────────────────

function renderQuestion(index) {
  const q   = state.questions[index]
  const area = document.getElementById("question-area")
  const existing = state.answers[index]

  const typeLabel = q.type === "multiple_choice" ? "Chọn nhiều đáp án" : "Chọn một đáp án"
  let html = `<span class="q-type-badge">${typeLabel}</span>`
  html += `<div class="q-text">${renderMarkdown(q.question)}${renderImages(q.questionImages)}</div>`

  if (q.type === "open-ended") {
    const saved = existing ? existing.userAnswer : ""
    html += `<textarea class="open-answer" id="open-input" placeholder="Type your answer here…">${saved}</textarea>`
    if (existing) {
      html += explanationHTML(q, existing)
      html += selfGradeHTML()
    } else {
      html += `<button class="btn-primary" onclick="submitOpenEnded()">Submit</button>`
    }
  } else {
    html += `<div class="options">`
    q.options.forEach((opt, i) => {
      let cls = "option"
      if (existing) {
        const selected = existing.selectedIndices.includes(i)
        if (state.isFinished) {
          if (selected) cls += q.correct_answers.includes(i) ? " correct" : " wrong"
        } else if (q.correct_answers.includes(i)) {
          cls += " correct"
        } else if (selected) {
          cls += " wrong"
        }
      } else if (state.selectedOptions.includes(i)) {
        cls += " selected"
      }
      const letter = String.fromCharCode(65 + i)
      const disabled = existing ? "disabled" : ""
      html += `<button class="${cls}" ${disabled} onclick="toggleOption(${i})">
        <span class="opt-letter">${letter}</span>
        <span class="option-content">${renderMarkdown(opt, true)}${renderImages(q.optionImages[i])}</span>
      </button>`
    })
    html += `</div>`

    if (existing) {
      html += explanationHTML(q, existing)
      if (!state.isFinished) {
        html += `<button class="btn-primary" onclick="nextQuestion()">Next →</button>`
      }
    } else {
      html += `<button class="btn-primary" id="submit-btn"
        onclick="submitMC()" ${state.selectedOptions.length === 0 ? "disabled" : ""}>
        Submit
      </button>`
    }
  }

  area.innerHTML = html
  typesetMath(area)
}

function explanationHTML(q, record) {
  const correctAnswers = q.correct_answers.map(index =>
    `<span class="correct-answer-option">${renderMarkdown(q.options[index], true)}${renderImages(q.optionImages[index])}</span>`
  ).join("")
  return `<div class="explanation">
    <p class="exp-label">Explanation</p>
    <div class="explanation-content">${renderMarkdown(q.explanation)}${renderImages(q.explanationImages)}</div>
    ${record && !record.isCorrect && q.type !== "open-ended"
      ? `<div class="correct-answer-review"><span class="rl">Correct answer:</span>${correctAnswers}</div>`
      : ""}
  </div>`
}

function selfGradeHTML() {
  return `<div class="self-grade">
    <p>Did you get it right?</p>
    <div class="grade-btns">
      <button class="btn-grade correct-btn" onclick="gradeOpen(true)">Yes ✓</button>
      <button class="btn-grade wrong-btn" onclick="gradeOpen(false)">No ✗</button>
    </div>
  </div>`
}

// ── Answer submission ─────────────────────────────────

function toggleOption(index) {
  const q = state.questions[state.currentIndex]
  if (q.is_multi) {
    // Checkboxes — toggle
    if (state.selectedOptions.includes(index)) {
      state.selectedOptions = state.selectedOptions.filter(i => i !== index)
    } else {
      state.selectedOptions.push(index)
    }
  } else {
    // Radio — single select
    state.selectedOptions = [index]
  }
  renderQuestion(state.currentIndex)
}

function submitMC() {
  const q = state.questions[state.currentIndex]
  const selected = [...state.selectedOptions].sort()
  const correct  = [...q.correct_answers].sort()
  const isCorrect = JSON.stringify(selected) === JSON.stringify(correct)

  const record = {
    question: q.question,
    questionImages: q.questionImages,
    userAnswerImages: selected.flatMap(index => q.optionImages[index]),
    correctAnswerImages: correct.flatMap(index => q.optionImages[index]),
    explanationImages: q.explanationImages,
    type: q.type,
    userAnswer: selected.map(i => q.options[i]).join(", "),
    correctAnswer: correct.map(i => q.options[i]).join(", "),
    selectedIndices: selected,
    isCorrect,
    explanation: q.explanation,
  }

  state.answers[state.currentIndex] = record
  updateSidebar()
  renderQuestion(state.currentIndex)
}

function submitOpenEnded() {
  const text = document.getElementById("open-input").value.trim()
  if (!text) return
  const q = state.questions[state.currentIndex]
  state.answers[state.currentIndex] = {
    question: q.question,
    questionImages: q.questionImages,
    explanationImages: q.explanationImages,
    type: "open-ended",
    userAnswer: text,
    correctAnswer: q.sample_answer,
    selectedIndices: [],
    isCorrect: null,   // pending self-grade
    explanation: q.explanation,
  }
  renderQuestion(state.currentIndex)
}

function gradeOpen(isCorrect) {
  state.answers[state.currentIndex].isCorrect = isCorrect
  updateSidebar()
  renderQuestion(state.currentIndex)
}

function nextQuestion() {
  const next = state.currentIndex + 1
  if (next < state.questions.length) {
    navigateTo(next)
  }
  // Do nothing on last question — wait for End Exam button
}

function confirmFinish() {
  const total = state.questions.length
  const answered = Object.keys(state.answers).length
  const unanswered = total - answered

  if (unanswered > 0) {
    const go = confirm(`You have ${unanswered} unanswered question(s). End the exam anyway?`)
    if (!go) return
  } else {
    const go = confirm("Submit the exam?")
    if (!go) return
  }

  finishQuiz()
}

// ── Timer ─────────────────────────────────────────────

function startTimer(seconds) {
  stopTimer()
  const display = document.getElementById("timer-display")
  if (!seconds) { display.classList.add("hidden"); return }

  state.timeLeft = seconds
  display.classList.remove("hidden")
  updateTimerDisplay()

  state.timerInterval = setInterval(() => {
    state.timeLeft--
    updateTimerDisplay()
    if (state.timeLeft <= 60) display.classList.add("warning")
    if (state.timeLeft <= 0) {
      stopTimer()
      onTimeExpired()
    }
  }, 1000)
}

function stopTimer() {
  if (state.timerInterval) { clearInterval(state.timerInterval); state.timerInterval = null }
}

function updateTimerDisplay() {
  const m = Math.floor(state.timeLeft / 60).toString().padStart(2, "0")
  const s = (state.timeLeft % 60).toString().padStart(2, "0")
  document.getElementById("timer-display").textContent = `${m}:${s}`
}

function recordUnansweredQuestions() {
  state.questions.forEach((q, i) => {
    if (state.answers[i] === undefined) {
      const correctIndices = q.correct_answers || []
      state.answers[i] = {
        question: q.question,
        questionImages: q.questionImages || [],
        correctAnswerImages: correctIndices.flatMap(index => q.optionImages[index] || []),
        explanationImages: q.explanationImages || [],
        type: q.type,
        userAnswer: "(no answer)",
        correctAnswer: correctIndices.map(index => q.options[index]).join(", ") || q.sample_answer || "",
        selectedIndices: [],
        isCorrect: false,
        explanation: q.explanation || "",
      }
    }
  })
}

function onTimeExpired() {
  recordUnansweredQuestions()
  showToast("Time's up!")
  setTimeout(finishQuiz, 1200)
}

// ── Finish quiz ───────────────────────────────────────

function finishQuiz() {
  stopTimer()
  const timer = document.getElementById("timer-display")
  timer.classList.add("hidden")
  timer.classList.remove("warning")
  recordUnansweredQuestions()
  state.isFinished = true
  const answers = state.questions.map((_, index) => state.answers[index])
  const score   = answers.filter(answer => answer.isCorrect === true).length
  const total   = state.questions.length
  updateSidebar()
  showQuizSummary({ score, total })
}

function showQuizSummary(result) {
  const navScore = document.getElementById("nav-result-score")
  navScore.textContent = `Số câu đúng: ${result.score} / ${result.total}`
  navScore.classList.remove("hidden")
  document.getElementById("finish-exam-button").classList.add("hidden")
  document.getElementById("post-quiz-actions").classList.remove("hidden")
  document.getElementById("quit-quiz-button").classList.add("hidden")
  renderQuestion(state.currentIndex)
}

// ── Retry wrong answers ───────────────────────────────

function retryWrongAnswers() {
  const total = state.questions.length

  // Collect wrong answers
  const wrongIndices = Object.entries(state.answers)
    .filter(([, a]) => !a.isCorrect)
    .map(([i]) => parseInt(i))

  // Collect unanswered questions
  const unansweredIndices = Array.from({ length: total }, (_, i) => i)
    .filter(i => state.answers[i] === undefined)

  // Merge and deduplicate, preserve original order
  const retryIndices = [...new Set([...wrongIndices, ...unansweredIndices])]
    .sort((a, b) => a - b)

  if (retryIndices.length === 0) {
    showToast("All questions answered correctly!")
    return
  }

  const retryQuestions = retryIndices.map(i => state.questions[i])
  showToast(`Retrying ${retryIndices.length} question(s)`)
  initQuiz(retryQuestions, null)
}

function resetQuizView() {
  stopTimer()
  state.questions = []
  state.answers = {}
  state.currentIndex = 0
  state.selectedOptions = []
  state.timeLeft = null
  state.isFinished = false
  document.getElementById("quiz-placeholder").classList.remove("hidden")
  document.getElementById("question-area").classList.add("hidden")
  document.getElementById("question-area").replaceChildren()
  document.getElementById("question-nav").replaceChildren()
  document.getElementById("question-nav").classList.add("hidden")
  document.getElementById("question-nav-empty").classList.remove("hidden")
  document.getElementById("nav-result-score").classList.add("hidden")
  document.getElementById("finish-exam-button").classList.add("hidden")
  document.getElementById("post-quiz-actions").classList.add("hidden")
  document.getElementById("quit-quiz-button").classList.add("hidden")
  document.getElementById("start-quiz-button").classList.remove("hidden")

  const timer = document.getElementById("timer-display")
  timer.classList.add("hidden")
  timer.classList.remove("warning")
  timer.textContent = "00:00"
  setSetupLocked(false)
  document.getElementById("start-quiz-button").disabled = !state.selectedFile
}

// ── Quit ──────────────────────────────────────────────

function confirmQuit() {
  if (confirm("Quit the quiz? Progress will be lost.")) {
    resetQuizView()
  }
}

loadQuestionFiles()
window.addEventListener("load", () => {
  const questionArea = document.getElementById("question-area")
  if (questionArea) typesetMath(questionArea)
})