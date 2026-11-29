"""Quizzes, explain-it-back grading, persistence and the analytics rollup (feature 6)."""

import pytest

from app import db
from app.schemas import QuizQuestion
from app.services import llm_service, quiz_service
from app.services.pdf_parser import extract_paper_structure
from app.services.source_verifier import SourceIndex


@pytest.fixture
def parsed(long_pdf):
    return extract_paper_structure(long_pdf)


@pytest.fixture
def pid(client, long_pdf):
    r = client.post("/api/paper/upload", files={"file": ("p.pdf", long_pdf, "application/pdf")})
    assert r.status_code == 202
    return r.json()["paper_id"]


def answers_for(pid, phase, correct=True):
    """Answers for every question of `phase`, all right (or all wrong), from the stored bank."""
    bank, _ = db.get_quiz(pid)
    return {
        q["id"]: q["correct_index"] if correct else (q["correct_index"] + 1) % 4
        for q in bank if q["phase"] == phase
    }


def long_sentences(parsed, sec_idx):
    return [s for s in llm_service._sentences(parsed["sections"][sec_idx]["grounded_text"])
            if len(s) > 40]


# --- generation -------------------------------------------------------------- #

def test_mock_bank_is_valid_and_grounded(parsed):
    bank, source = quiz_service.generate_quiz(parsed)
    assert source == "mock"
    assert 4 <= len(bank) <= quiz_service.MAX_QUESTIONS
    index = SourceIndex(parsed)
    for q in bank:
        assert len(q.choices) == 4 and len(set(q.choices)) == 4
        assert 0 <= q.correct_index < 4
        assert q.concept and q.source.page_number >= 1
        located = index.locate(q.source.quote)
        assert located is not None and located.verified


def test_pre_and_post_are_disjoint_and_balanced(parsed):
    bank, _ = quiz_service.generate_quiz(parsed)
    pre = [q for q in bank if q.phase == "pre"]
    post = [q for q in bank if q.phase == "post"]
    assert pre and post and abs(len(pre) - len(post)) <= 1
    assert not {q.id for q in pre} & {q.id for q in post}


def test_generation_is_deterministic(parsed):
    a, _ = quiz_service.generate_quiz(parsed)
    b, _ = quiz_service.generate_quiz(parsed)
    assert [q.model_dump() for q in a] == [q.model_dump() for q in b]


def test_sanitize_drops_bad_questions(parsed):
    index = SourceIndex(parsed)
    good = {"concept": "Intro", "prompt": "Q?", "choices": ["a", "b", "c", "d"],
            "correct_index": 2, "source_quote": long_sentences(parsed, 0)[0],
            "section_index": 0}
    bad = [
        {**good, "prompt": "dup choices", "choices": ["a", "a", "c", "d"]},
        {**good, "prompt": "3 choices", "choices": ["a", "b", "c"]},
        {**good, "prompt": "bad index", "correct_index": 4},
        {**good, "prompt": "bool index", "correct_index": True},
        {**good, "prompt": "invented", "source_quote": "This sentence never appears anywhere."},
        {**good, "prompt": ""},
        "not a dict",
    ]
    kept = quiz_service._sanitize([good, good, *bad], parsed, index)
    assert len(kept) == 1  # the exact duplicate prompt is dropped too
    assert kept[0]["source"].verified


def test_thin_or_failing_llm_falls_back_to_mock(parsed, monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "fake")
    monkeypatch.setattr(quiz_service, "_run_quiz_sync", lambda p, d: [])
    bank, source = quiz_service.generate_quiz(parsed)
    assert source == "mock" and len(bank) >= 4

    def boom(provider, data):
        raise RuntimeError("down")

    monkeypatch.setattr(quiz_service, "_run_quiz_sync", boom)
    assert quiz_service.generate_quiz(parsed)[1] == "mock"


def test_valid_llm_questions_are_used(parsed, monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "fake")
    items = []
    for i, sec in enumerate(parsed["sections"][:3]):
        for s in long_sentences(parsed, i)[:2]:
            items.append({"concept": sec["section_name"], "prompt": f"Q{len(items)}?",
                          "choices": ["w", "x", "y", "z"], "correct_index": 1,
                          "source_quote": s, "section_index": i})
    assert len(items) >= 4
    monkeypatch.setattr(quiz_service, "_run_quiz_sync", lambda p, d: items)
    bank, source = quiz_service.generate_quiz(parsed)
    assert source == "llm" and len(bank) == len(items)


def test_too_little_text_raises():
    parsed = {"pages": [{"page_number": 1, "text": "Tiny."}],
              "sections": [{"section_name": "A", "grounded_text": "Tiny.", "page_number": 1}]}
    with pytest.raises(quiz_service.QuizUnavailable):
        quiz_service.generate_quiz(parsed)


# --- grading ------------------------------------------------------------------ #

def test_explain_prompts_are_sourced(parsed):
    prompts = quiz_service.explain_prompts(parsed)
    assert 1 <= len(prompts) <= 3
    assert all(p.source.page_number >= 1 and p.id.startswith("e") for p in prompts)


def test_mock_grader_ranks_on_topic_above_off_topic(parsed):
    prompt = quiz_service.explain_prompts(parsed)[0]
    text = parsed["sections"][int(prompt.id[1:])]["grounded_text"][:600]
    good = quiz_service.grade_explanation(parsed, prompt, text)
    bad = quiz_service.grade_explanation(
        parsed, prompt, "Bananas are yellow fruit that people enjoy eating for breakfast daily."
    )
    short = quiz_service.grade_explanation(parsed, prompt, "no idea")
    assert good.score >= 0.7 > bad.score
    assert short.score == 0 and short.evidence is None
    assert bad.evidence is None or bad.evidence.verified
    assert good == quiz_service.grade_explanation(parsed, prompt, text)  # deterministic
    assert good.graded_by == "mock"


def test_llm_grade_is_clamped_and_evidence_verified(parsed, monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "fake")
    prompt = quiz_service.explain_prompts(parsed)[0]
    answer = "some answer here with enough words"
    monkeypatch.setattr(quiz_service, "_run_grade_sync", lambda *a: {
        "score": 7, "feedback": "Nice.", "evidence_quote": "A sentence the paper never says."})
    g = quiz_service.grade_explanation(parsed, prompt, answer)
    assert g.score == 1.0 and g.graded_by == "llm" and g.evidence is None

    def boom(*args):
        raise RuntimeError("down")

    monkeypatch.setattr(quiz_service, "_run_grade_sync", boom)
    assert quiz_service.grade_explanation(parsed, prompt, answer).graded_by == "mock"


# --- analytics rollup ----------------------------------------------------------- #

def _bank():
    src = {"page_number": 1, "quote": "q"}

    def mk(i, concept, phase):
        return QuizQuestion(id=f"q{i}", concept=concept, prompt="p", choices=list("abcd"),
                            correct_index=0, phase=phase, source=src)

    return [mk(1, "A", "pre"), mk(2, "A", "post"), mk(3, "B", "pre"), mk(4, "B", "post")]


def _attempt(phase, wrong=()):
    res = [{"concept": q.concept, "correct": q.concept not in wrong}
           for q in _bank() if q.phase == phase]
    return {"phase": phase, "score": sum(r["correct"] for r in res) / len(res),
            "result": {"results": res}}


def test_rollup_uses_latest_attempt():
    attempts = [_attempt("pre", wrong="AB"), _attempt("post", wrong="B"), _attempt("post")]
    out = quiz_service.compute_analytics("p", _bank(), attempts, [])
    assert (out.pre_score, out.post_score) == (0.0, 1.0)
    assert (out.pre_attempts, out.post_attempts) == (1, 2)
    assert {c.concept: c.status for c in out.concepts} == {"A": "understood", "B": "understood"}


def test_rollup_weak_untested_and_explain_blend():
    expl = [{"prompt_id": "e1", "concept": "A", "score": 0.2},
            {"prompt_id": "e1", "concept": "A", "score": 0.6}]  # latest per prompt wins
    out = quiz_service.compute_analytics("p", _bank(), [_attempt("post", wrong="B")], expl)
    by = {c.concept: c for c in out.concepts}
    assert by["A"].explain_score == pytest.approx(0.6) and by["A"].status == "understood"
    assert by["B"].status == "weak"
    none = quiz_service.compute_analytics("p", _bank(), [], [])
    assert {c.status for c in none.concepts} == {"untested"}
    assert none.pre_score is None and none.post_score is None


# --- API ---------------------------------------------------------------------------- #

def test_quiz_endpoint_hides_answers(client, pid):
    r = client.get(f"/api/paper/{pid}/quiz?phase=pre")
    assert r.status_code == 200
    body = r.json()
    assert body["phase"] == "pre" and body["questions"]
    for q in body["questions"]:
        assert "correct_index" not in q and "source" not in q and q["source_page"] >= 1
    post = client.get(f"/api/paper/{pid}/quiz?phase=post").json()
    assert not {q["id"] for q in body["questions"]} & {q["id"] for q in post["questions"]}
    assert client.get(f"/api/paper/{pid}/quiz?phase=pre").json() == body  # stable


def test_unknown_and_incomplete_papers(client, parsed):
    for path in ("quiz", "explain-prompts", "analytics"):
        assert client.get(f"/api/paper/nope/{path}").status_code == 404
    db.create_paper("proc", parsed)  # still 'processing'
    assert client.get("/api/paper/proc/quiz").status_code == 409
    assert client.get("/api/paper/proc/analytics").status_code == 409
    assert client.post("/api/paper/proc/quiz/pre", json={"answers": {}}).status_code == 409


def test_submit_scores_and_persists(client, pid):
    client.get(f"/api/paper/{pid}/quiz")
    r = client.post(f"/api/paper/{pid}/quiz/pre", json={"answers": answers_for(pid, "pre")})
    assert r.status_code == 200
    body = r.json()
    assert body["score"] == 1.0 and body["correct"] == body["total"] and body["attempt_id"] > 0
    assert all(x["correct"] and x["source"]["quote"] for x in body["results"])
    wrong = client.post(f"/api/paper/{pid}/quiz/pre",
                        json={"answers": answers_for(pid, "pre", correct=False)}).json()
    assert wrong["score"] == 0.0 and wrong["attempt_id"] != body["attempt_id"]
    assert len(db.list_attempts(pid)) == 2
    # unanswered questions count as wrong
    assert client.post(f"/api/paper/{pid}/quiz/post", json={"answers": {}}).json()["score"] == 0.0


def test_submit_validation(client, pid):
    client.get(f"/api/paper/{pid}/quiz")
    bank, _ = db.get_quiz(pid)
    post_id = next(q["id"] for q in bank if q["phase"] == "post")
    pre_id = next(q["id"] for q in bank if q["phase"] == "pre")
    assert client.post(f"/api/paper/{pid}/quiz/pre", json={"answers": {post_id: 0}}).status_code == 422
    assert client.post(f"/api/paper/{pid}/quiz/pre", json={"answers": {pre_id: 9}}).status_code == 422
    assert client.post(f"/api/paper/{pid}/quiz/middle", json={"answers": {}}).status_code == 422


def test_explain_endpoint_and_persistence(client, pid, parsed):
    prompts = client.get(f"/api/paper/{pid}/explain-prompts").json()
    assert prompts
    p = prompts[0]
    text = parsed["sections"][int(p["id"][1:])]["grounded_text"][:600]
    r = client.post(f"/api/paper/{pid}/explain", json={"prompt_id": p["id"], "text": text})
    assert r.status_code == 200
    g = r.json()
    assert g["score"] >= 0.7 and g["feedback"] and g["attempt_id"] > 0 and g["graded_by"] == "mock"
    assert db.list_explanations(pid)[0]["concept"] == p["concept"]
    assert client.post(f"/api/paper/{pid}/explain",
                       json={"prompt_id": "e999", "text": text}).status_code == 404
    assert client.post(f"/api/paper/{pid}/explain",
                       json={"prompt_id": p["id"], "text": "   "}).status_code == 422


def test_analytics_endpoint_pre_vs_post_and_cascade(client, pid):
    client.get(f"/api/paper/{pid}/quiz")
    empty = client.get(f"/api/paper/{pid}/analytics").json()
    assert empty["pre_score"] is None and {c["status"] for c in empty["concepts"]} == {"untested"}
    client.post(f"/api/paper/{pid}/quiz/pre", json={"answers": answers_for(pid, "pre", False)})
    client.post(f"/api/paper/{pid}/quiz/post", json={"answers": answers_for(pid, "post")})
    a = client.get(f"/api/paper/{pid}/analytics").json()
    assert a["pre_score"] == 0.0 and a["post_score"] == 1.0
    assert any(c["status"] == "understood" for c in a["concepts"])
    assert client.delete(f"/api/paper/{pid}").status_code == 204
    assert db.list_attempts(pid) == [] and db.get_quiz(pid) is None
