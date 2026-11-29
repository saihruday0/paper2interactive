"""Tests for model specs (roadmap #5): validation, fallback and mock model choice."""

import asyncio

import pytest
from pydantic import ValidationError

from app.schemas import DataSpec, InteractiveConfig, ModelSpec
from app.services import llm_service
from app.services.llm_service import _DraftDiagram, _DraftModel, _DraftParam
from app.services.source_verifier import SourceIndex


def _parsed(text="Gradient descent is studied here.", names=("Abstract", "Methodology", "Results")):
    secs = [
        {"section_name": n, "grounded_text": text, "page_number": i + 1, "page_end": i + 1}
        for i, n in enumerate(names)
    ]
    return {
        "title": "T",
        "pages": [{"page_number": i + 1, "text": text} for i in range(len(secs))],
        "sections": secs,
        "metadata": {},
    }


def _build(parsed):
    return asyncio.run(llm_service.build_paper_response(parsed, "p"))


def _params(*roles):
    return llm_service._sanitize_parameters(
        [
            _DraftParam(name=f"p{i}", label=f"P{i}", min=0, max=1, default=0.5, step=0.1, role=r)
            for i, r in enumerate(roles)
        ]
    )


def _sanitize(model, params, n_sections=3):
    return llm_service._sanitize_model_spec(model, params, n_sections, SourceIndex(_parsed()), None)


def _model(**kw):
    base = dict(model_type="linear_regression", equation_text="y = w x + b")
    base.update(kw)
    return _DraftModel(**base)


# --- schema ----------------------------------------------------------------- #


def test_data_spec_enforces_limits():
    with pytest.raises(ValidationError):
        DataSpec(n_points=100000)
    with pytest.raises(ValidationError):
        DataSpec(noise=-1)
    assert DataSpec().seed == 42


def test_model_spec_rejects_unknown_type():
    with pytest.raises(ValidationError):
        ModelSpec(model_type="exec_python", equation_text="x")


def test_config_without_model_spec_is_valid():
    cfg = InteractiveConfig(title="t", description="d")
    assert cfg.model_spec is None


# --- parameter roles --------------------------------------------------------- #


def test_roles_are_kept_when_valid_and_unique():
    ps = _params("learning_rate", "iterations", "noise")
    assert [p.role for p in ps] == ["learning_rate", "iterations", "noise"]


def test_unknown_and_duplicate_roles_are_dropped():
    ps = _params("learning_rate", "learning_rate", "rm -rf", "")
    assert [p.role for p in ps] == ["learning_rate", None, None, None]


# --- spec validation --------------------------------------------------------- #


def test_valid_spec_is_accepted():
    spec = _sanitize(_model(), _params("learning_rate", "iterations"))
    assert spec is not None and spec.model_type == "linear_regression"


@pytest.mark.parametrize("bad_type", ["", "neural_net", "eval", "LINEAR; DROP"])
def test_unknown_model_type_returns_none(bad_type):
    assert _sanitize(_model(model_type=bad_type), _params("learning_rate", "iterations")) is None


def test_empty_equation_returns_none():
    assert _sanitize(_model(equation_text="  "), _params("learning_rate", "iterations")) is None


@pytest.mark.parametrize("roles", [("learning_rate",), ("iterations",), ("noise",), ()])
def test_data_models_need_learning_rate_and_iterations(roles):
    assert _sanitize(_model(), _params(*roles)) is None
    assert _sanitize(_model(model_type="logistic_classification"), _params(*roles)) is None


def test_quadratic_does_not_need_roles():
    assert _sanitize(_model(model_type="quadratic_gd"), _params()) is not None


def test_model_type_is_normalised():
    spec = _sanitize(_model(model_type=" Linear_Regression "), _params("learning_rate", "iterations"))
    assert spec is not None and spec.model_type == "linear_regression"


def test_diagrams_are_filtered_and_defaulted():
    ps = _params("learning_rate", "iterations")
    good = _DraftDiagram(kind="regression_fit", section_index=1, caption="c", alt_text="a")
    out_of_range = _DraftDiagram(kind="regression_fit", section_index=9, caption="c", alt_text="a")
    bad_kind = _DraftDiagram(kind="pie_chart", section_index=0, caption="c", alt_text="a")
    no_alt = _DraftDiagram(kind="regression_fit", section_index=0, caption="c", alt_text="")

    spec = _sanitize(_model(diagrams=[good, out_of_range, bad_kind, no_alt]), ps)
    assert [(d.kind, d.section_index) for d in spec.diagrams] == [("regression_fit", 1)]

    # Nothing usable -> one default diagram that always has alt text.
    spec = _sanitize(_model(diagrams=[out_of_range, bad_kind]), ps)
    assert len(spec.diagrams) == 1
    assert spec.diagrams[0].alt_text and spec.diagrams[0].caption


def test_lists_are_capped_and_blank_items_dropped():
    spec = _sanitize(
        _model(assumptions=["a"] * 20 + [" "], limitations=["x" * 1000]),
        _params("learning_rate", "iterations"),
    )
    assert len(spec.assumptions) == 5
    assert len(spec.limitations[0]) <= 301


# --- end to end through _assemble -------------------------------------------- #


def test_invalid_llm_spec_falls_back_to_no_spec():
    parsed = _parsed()
    draft = llm_service._mock_draft(parsed)
    draft.interactive_config.model_spec = _DraftModel(model_type="neural_net", equation_text="x")
    paper = llm_service._assemble(parsed, "p", draft)
    assert paper.interactive_config.model_spec is None
    assert paper.interactive_config.parameters  # the sliders still work


def test_equation_quote_from_llm_gets_verified_source():
    parsed = _parsed("The update rule is w = w - a * g(w) here.")
    draft = llm_service._mock_draft(parsed)
    draft.interactive_config.model_spec = _model(
        model_type="quadratic_gd", equation_quote="w = w - a * g(w)"
    )
    paper = llm_service._assemble(parsed, "p", draft)
    src = paper.interactive_config.model_spec.source
    assert src is not None and src.verified and src.quote == "w = w - a * g(w)"


@pytest.mark.parametrize(
    "text, expected",
    [
        ("We train a logistic classifier on two classes.", "logistic_classification"),
        ("The decision boundary separates the data.", "logistic_classification"),
        ("We fit a linear regression by least squares.", "linear_regression"),
        ("We minimise a smooth objective with momentum.", "quadratic_gd"),
    ],
)
def test_mock_picks_model_type_from_paper_text(text, expected):
    paper = _build(_parsed(text))
    assert paper.interactive_config.model_spec.model_type == expected


def test_mock_spec_always_validates_and_has_a_diagram_in_range():
    paper = _build(_parsed("We fit a linear regression."))
    spec = paper.interactive_config.model_spec
    assert spec.diagrams
    assert all(0 <= d.section_index < len(paper.sections) for d in spec.diagrams)
    roles = {p.role for p in paper.interactive_config.parameters}
    assert {"learning_rate", "iterations", "noise"} <= roles
    # Round-trips through JSON as the API serialises it.
    assert type(paper).model_validate(paper.model_dump(mode="json")) == paper


def test_paper_with_no_sections_has_no_diagrams_but_still_a_spec():
    parsed = {"title": "T", "pages": [], "sections": [], "metadata": {}}
    paper = _build(parsed)
    assert paper.interactive_config.model_spec.diagrams == []
