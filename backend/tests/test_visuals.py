"""Feature 10: universal visual explanations (sanitiser, outline mock path, wiring)."""

import pytest
from pydantic import ValidationError

from app.schemas import OUTLINE_TITLE, PaperData, VisualExplanation
from app.services import llm_service, visual_service
from app.services.pdf_parser import extract_paper_structure
from app.services.source_verifier import SourceIndex
from conftest import FIXTURES


@pytest.fixture
def parsed():
    return extract_paper_structure((FIXTURES / "long_paper.pdf").read_bytes())


@pytest.fixture
def index(parsed):
    return SourceIndex(parsed)


def _quote(parsed, i=0):
    sents = [
        s
        for s in llm_service._sentences(parsed["sections"][i]["grounded_text"])
        if len(s) >= 30
    ]
    return sents[0]


def _raw(parsed, **over):
    q = _quote(parsed, 1)
    d = {
        "kind": "pipeline",
        "title": "How it works",
        "caption": "c",
        "alt_text": "a flow of three steps",
        "section_index": 1,
        "nodes": [
            {"id": "a", "label": "Input", "detail": "", "group": "", "source_quote": q},
            {"id": "b", "label": "Process", "detail": "", "group": "", "source_quote": q},
            {
                "id": "c",
                "label": "Output",
                "detail": "",
                "group": "",
                "source_quote": "made up sentence not in the paper at all",
            },
        ],
        "edges": [
            {"from_id": "a", "to_id": "b", "label": ""},
            {"from_id": "b", "to_id": "c", "label": ""},
        ],
    }
    d.update(over)
    return d


def _san(raw, parsed, index):
    return visual_service.sanitize_visuals([raw], index, len(parsed["sections"]))


def test_valid_visual_keeps_parser_quote_and_flags_unverified(parsed, index):
    (v,) = _san(_raw(parsed), parsed, index)
    assert v.kind == "pipeline" and v.origin == "llm" and v.section_index == 1
    assert v.nodes[0].source.verified and v.nodes[0].source.quote == _quote(parsed, 1)
    assert v.nodes[2].source is not None and not v.nodes[2].source.verified


def test_dangling_and_duplicate_edges_dropped(parsed, index):
    raw = _raw(
        parsed,
        edges=[
            {"from_id": "a", "to_id": "b"},
            {"from_id": "a", "to_id": "b"},
            {"from_id": "a", "to_id": "zzz"},
            {"from_id": "c", "to_id": "c"},
        ],
    )
    (v,) = _san(raw, parsed, index)
    assert [(e.from_id, e.to_id) for e in v.edges] == [("a", "b")]


@pytest.mark.parametrize(
    "override",
    [
        {"kind": "mind_blowing_3d"},
        {"nodes": [{"id": "a", "label": "x", "source_quote": ""}]},  # too few
        {"edges": []},  # pipeline needs edges
        {"title": ""},
    ],
)
def test_invalid_visuals_dropped(parsed, index, override):
    assert _san(_raw(parsed, **override), parsed, index) == []


def test_oversize_truncated_and_capped(parsed, index):
    nodes = [
        {"id": f"n{i}", "label": "L" * 200, "detail": "d" * 500, "source_quote": ""}
        for i in range(30)
    ]
    edges = [{"from_id": f"n{i}", "to_id": f"n{i + 1}"} for i in range(29)]
    (v,) = _san(_raw(parsed, nodes=nodes, edges=edges), parsed, index)
    assert len(v.nodes) == 12 and len(v.edges) <= 20
    assert all(len(n.label) <= 40 and len(n.detail) <= 160 for n in v.nodes)


def test_timeline_needs_time_labels_and_before_after_needs_both_groups(parsed, index):
    nodes = [{"id": f"e{i}", "label": f"Event {i}", "source_quote": ""} for i in range(3)]
    assert _san(_raw(parsed, kind="timeline", nodes=nodes, edges=[]), parsed, index) == []
    for n in nodes:
        n["group"] = "2020"
    assert len(_san(_raw(parsed, kind="timeline", nodes=nodes, edges=[]), parsed, index)) == 1
    ba = [
        {"id": "x", "label": "Old", "group": "before"},
        {"id": "y", "label": "New", "group": "before"},
    ]
    assert _san(_raw(parsed, kind="before_after", nodes=ba, edges=[]), parsed, index) == []
    ba[1]["group"] = "after"
    assert len(_san(_raw(parsed, kind="before_after", nodes=ba, edges=[]), parsed, index)) == 1


def test_one_per_kind(parsed, index):
    raws = [_raw(parsed) for _ in range(5)]
    assert len(visual_service.sanitize_visuals(raws, index, len(parsed["sections"]))) == 1


def test_garbage_input_is_ignored(parsed, index):
    assert visual_service.sanitize_visuals("nope", index, 3) == []
    assert visual_service.sanitize_visuals([None, 5, {"kind": 3}], index, 3) == []


def test_schema_rejects_dangling_edge_directly():
    with pytest.raises(ValidationError):
        VisualExplanation(
            kind="pipeline",
            title="t",
            alt_text="a",
            section_index=0,
            nodes=[{"id": "a", "label": "A"}, {"id": "b", "label": "B"}],
            edges=[{"from_id": "a", "to_id": "q"}],
        )


# --- mock path: outline only ------------------------------------------------ #


def test_mock_outline_is_labelled_and_sourced(parsed, index):
    v = visual_service.outline_visual(parsed, index)
    assert v is not None
    assert v.title == OUTLINE_TITLE == "Paper outline (from section headings)"
    assert v.origin == "outline" and v.kind == "pipeline"
    assert [n.label for n in v.nodes] == [s["section_name"] for s in parsed["sections"]][:12]
    assert all(
        n.source and n.source.verified and n.source.section_index == i
        for i, n in enumerate(v.nodes)
    )
    assert len(v.edges) == len(v.nodes) - 1


def test_mock_outline_never_from_page_chunks(parsed, index):
    parsed = dict(parsed, used_fallback=True)
    assert visual_service.outline_visual(parsed, index) is None


def test_mock_outline_needs_three_sections(parsed, index):
    parsed = dict(parsed, sections=parsed["sections"][:2])
    assert visual_service.outline_visual(parsed, index) is None


def test_build_visuals_without_key_is_outline_only(parsed):
    vs = visual_service.build_visuals(parsed)
    assert [v.origin for v in vs] == ["outline"]


# --- LLM path via the seam -------------------------------------------------- #


def test_llm_path_sanitises_seam_output(parsed, monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "x")
    monkeypatch.setattr(
        visual_service, "_run_visual_sync", lambda p, d: [_raw(parsed), {"kind": "bad"}]
    )
    vs = visual_service.build_visuals(parsed)
    assert len(vs) == 1 and vs[0].origin == "llm"


def test_llm_failure_gives_no_visuals_not_outline(parsed, monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "x")

    def boom(p, d):
        raise RuntimeError("quota")

    monkeypatch.setattr(visual_service, "_run_visual_sync", boom)
    assert visual_service.build_visuals(parsed) == []


def test_llm_returning_nothing_means_no_diagram(parsed, monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "x")
    monkeypatch.setattr(visual_service, "_run_visual_sync", lambda p, d: [])
    assert visual_service.build_visuals(parsed) == []


# --- wiring and compatibility ------------------------------------------------ #


def test_finalize_paper_attaches_visuals(parsed):
    paper, _ = llm_service.finalize_paper(parsed, "pid", {})
    assert [v.origin for v in paper.visuals] == ["outline"]


def test_stored_paper_without_visuals_still_loads(parsed):
    paper, _ = llm_service.finalize_paper(parsed, "pid", {})
    data = paper.model_dump()
    data.pop("visuals")
    assert PaperData.model_validate(data).visuals == []


def _upload(client, pdf):
    r = client.post("/api/paper/upload", files={"file": ("p.pdf", pdf, "application/pdf")})
    assert r.status_code == 202
    return client.get(f"/api/paper/{r.json()['paper_id']}").json()


def test_upload_flow_returns_outline_visual(client, long_pdf):
    body = _upload(client, long_pdf)
    assert body["visuals"][0]["title"] == "Paper outline (from section headings)"
    assert body["visuals"][0]["origin"] == "outline"


def test_five_page_fixture_only_ever_gets_the_labelled_outline(client, five_page_pdf):
    for v in _upload(client, five_page_pdf)["visuals"]:
        assert v["origin"] == "outline"
