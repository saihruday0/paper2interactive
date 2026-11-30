from typing import List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, model_validator


class SourceRef(BaseModel):
    """Where a claim comes from. `quote` and `page_number` are parser text, never LLM wording.

    `verified` is False when the candidate quote could not be matched verbatim in
    the PDF text; the quote is then only the candidate, and the page is a best guess.
    """

    page_number: int = Field(..., ge=1)
    quote: str
    section_index: Optional[int] = Field(default=None, ge=0)
    verified: bool = True


class Section(BaseModel):
    section_name: str
    summary: str
    grounded_text: str
    page_number: int = Field(..., ge=1)
    source: Optional[SourceRef] = None


class EquationSymbol(BaseModel):
    """One symbol of the core equation. `meaning`/`source` are set only when the
    paper itself defines it (verified quote); otherwise both are None and the UI
    says "not defined in paper"."""

    symbol: str = Field(..., min_length=1, max_length=12)
    meaning: Optional[str] = Field(default=None, max_length=120)
    source: Optional[SourceRef] = None


class Methodology(BaseModel):
    problem_formulation: str
    core_equation_or_rule: str
    assumptions: List[str] = Field(default_factory=list)
    problem_source: Optional[SourceRef] = None
    equation_source: Optional[SourceRef] = None
    # Parallel to `assumptions` (same length); None where no source was found.
    assumption_sources: List[Optional[SourceRef]] = Field(default_factory=list)
    # Optional LaTeX for the core equation (KaTeX subset, sanitised); None = render the text.
    equation_latex: Optional[str] = Field(default=None, max_length=500)
    symbols: List[EquationSymbol] = Field(default_factory=list)


ModelType = Literal["quadratic_gd", "linear_regression", "logistic_classification"]
ParamRole = Literal[
    "learning_rate", "iterations", "noise", "initial_value", "regularization", "n_points"
]
DiagramKind = Literal["loss_landscape", "regression_fit", "decision_boundary"]

MODEL_TYPES = ("quadratic_gd", "linear_regression", "logistic_classification")
PARAM_ROLES = (
    "learning_rate", "iterations", "noise", "initial_value", "regularization", "n_points"
)
DIAGRAM_KINDS = ("loss_landscape", "regression_fit", "decision_boundary")


class SimulationParameter(BaseModel):
    name: str
    label: str
    min: float
    max: float
    default: float
    step: float = Field(..., gt=0)
    source: Optional[SourceRef] = None
    # Which model input this slider drives; None = guessed from name/label by the UI.
    role: Optional[ParamRole] = None

    @model_validator(mode="after")
    def validate_range(self) -> "SimulationParameter":
        if self.min >= self.max:
            raise ValueError("min must be strictly less than max")
        if not (self.min <= self.default <= self.max):
            raise ValueError("default must lie within [min, max]")
        return self


class DataSpec(BaseModel):
    """Toy-data generator settings. All values are numbers; there is no code."""

    n_points: int = Field(60, ge=10, le=500)
    noise: float = Field(0.5, ge=0, le=10)
    seed: int = 42
    true_slope: float = Field(2.0, ge=-10, le=10)
    true_intercept: float = Field(1.0, ge=-10, le=10)
    separation: float = Field(2.0, gt=0, le=10)


class DiagramSpec(BaseModel):
    kind: DiagramKind
    section_index: int = Field(..., ge=0)
    caption: str
    alt_text: str


class ModelSpec(BaseModel):
    """Declarative description of the model the demo runs (never executed as code)."""

    model_config = ConfigDict(protected_namespaces=())

    model_type: ModelType
    equation_text: str
    data: DataSpec = Field(default_factory=DataSpec)
    assumptions: List[str] = Field(default_factory=list)
    limitations: List[str] = Field(default_factory=list)
    source: Optional[SourceRef] = None
    diagrams: List[DiagramSpec] = Field(default_factory=list)


class InteractiveConfig(BaseModel):
    model_config = ConfigDict(protected_namespaces=())

    simulation_type: Literal["parameter_sweep"] = "parameter_sweep"
    title: str
    description: str
    parameters: List[SimulationParameter] = Field(default_factory=list)
    # None = no valid spec; the UI then shows the generic stand-in model.
    model_spec: Optional[ModelSpec] = None


# --- Universal visual explanations (feature 10) ------------------------------- #

VisualKind = Literal["pipeline", "architecture", "concept_map", "timeline", "before_after"]
VISUAL_KINDS = ("pipeline", "architecture", "concept_map", "timeline", "before_after")
VisualOrigin = Literal["llm", "outline"]

MAX_VISUALS = 3
MAX_VISUAL_NODES = 12
MAX_VISUAL_EDGES = 20
MAX_NODE_LABEL = 40
MAX_NODE_DETAIL = 160
MAX_NODE_GROUP = 40
OUTLINE_TITLE = "Paper outline (from section headings)"


class VisualNode(BaseModel):
    """One box/event. Plain text only; `group` is a layer, time label or before/after."""

    id: str = Field(..., min_length=1, max_length=32)
    label: str = Field(..., min_length=1, max_length=MAX_NODE_LABEL)
    detail: Optional[str] = Field(default=None, max_length=MAX_NODE_DETAIL)
    group: Optional[str] = Field(default=None, max_length=MAX_NODE_GROUP)
    source: Optional[SourceRef] = None
    # Prerequisite maps (feature 14): "paper" = stated in the paper (has a verified
    # source), "general" = background knowledge from the model (never has a source).
    origin: Optional[Literal["paper", "general"]] = None
    # Prerequisite maps (feature 14): "paper" = stated in the paper (has a verified
    # source), "general" = background knowledge from the model (never has a source).
    origin: Optional[Literal["paper", "general"]] = None


class VisualEdge(BaseModel):
    from_id: str
    to_id: str
    label: Optional[str] = Field(default=None, max_length=MAX_NODE_LABEL)


class VisualExplanation(BaseModel):
    """Data-only diagram description. Rendered as SVG by the UI; never executed."""

    kind: VisualKind
    title: str = Field(..., min_length=1, max_length=120)
    caption: str = Field(default="", max_length=300)
    alt_text: str = Field(..., min_length=1, max_length=400)
    section_index: int = Field(..., ge=0)
    # "outline" = built from the parsed section headings, not the paper's method.
    origin: VisualOrigin = "llm"
    nodes: List[VisualNode] = Field(..., min_length=2, max_length=MAX_VISUAL_NODES)
    edges: List[VisualEdge] = Field(default_factory=list, max_length=MAX_VISUAL_EDGES)

    @model_validator(mode="after")
    def validate_graph(self) -> "VisualExplanation":
        ids = [n.id for n in self.nodes]
        if len(set(ids)) != len(ids):
            raise ValueError("node ids must be unique")
        known = set(ids)
        for e in self.edges:
            if e.from_id not in known or e.to_id not in known:
                raise ValueError("edge references an unknown node")
        return self


FigureKind = Literal["figure", "table"]
MAX_FIGURES = 30


class PaperFigure(BaseModel):
    """A figure or table cut out of the PDF. The image is served separately."""

    id: int = Field(..., ge=0)
    kind: FigureKind
    label: str = ""  # e.g. "Figure 2"; empty for an uncaptioned embedded image
    caption: str = Field(default="", max_length=400)  # parser text, never LLM wording
    page_number: int = Field(..., ge=1)
    section_index: Optional[int] = Field(default=None, ge=0)


class PaperData(BaseModel):
    paper_id: str
    title: str
    authors: List[str] = Field(default_factory=list)
    abstract: str
    sections: List[Section] = Field(default_factory=list)
    methodology: Methodology
    interactive_config: InteractiveConfig
    # Empty when no supported diagram fits the paper (never a placeholder).
    visuals: List[VisualExplanation] = Field(default_factory=list)
    # Figures/tables extracted from the PDF (feature 12); empty when none were found.
    figures: List[PaperFigure] = Field(default_factory=list)


SectionStatus = Literal["pending", "running", "done", "failed"]
PaperStatus = Literal["processing", "complete", "failed"]


class SectionProgress(BaseModel):
    index: int
    section_name: str
    page_number: int
    status: SectionStatus
    error: Optional[str] = None


class PaperProgress(BaseModel):
    """Processing state of a paper; returned by upload and the status endpoint."""

    paper_id: str
    status: PaperStatus
    error: Optional[str] = None
    sections: List[SectionProgress] = Field(default_factory=list)


class PaperSummary(BaseModel):
    """One row of the paper library (GET /api/papers)."""

    paper_id: str
    title: str
    authors: List[str] = Field(default_factory=list)
    page_count: int = 0
    status: PaperStatus
    created_at: float
    sections_done: int = 0
    sections_total: int = 0


# --- Understanding analytics (feature 6) ------------------------------------ #

QuizPhase = Literal["pre", "post"]
ConceptStatus = Literal["understood", "weak", "untested"]
UNDERSTOOD_THRESHOLD = 0.7


class QuizQuestion(BaseModel):
    """Stored form of a question (includes the answer). Never sent before submit."""

    id: str
    concept: str
    prompt: str
    choices: List[str] = Field(..., min_length=4, max_length=4)
    correct_index: int = Field(..., ge=0, le=3)
    phase: QuizPhase
    source: SourceRef


class QuizQuestionPublic(BaseModel):
    id: str
    concept: str
    prompt: str
    choices: List[str]
    source_page: int = Field(..., ge=1)  # page only; the quote would reveal the answer


class QuizOut(BaseModel):
    paper_id: str
    phase: QuizPhase
    source: Literal["llm", "mock"]
    questions: List[QuizQuestionPublic]


class QuizAttemptIn(BaseModel):
    # question id -> chosen choice index; unanswered questions count as wrong
    answers: dict[str, int] = Field(default_factory=dict)


class QuizQuestionResult(BaseModel):
    question_id: str
    concept: str
    prompt: str
    chosen_index: Optional[int] = None
    correct_index: int
    correct: bool
    source: SourceRef


class QuizAttemptOut(BaseModel):
    attempt_id: int
    paper_id: str
    phase: QuizPhase
    score: float  # 0..1
    correct: int
    total: int
    results: List[QuizQuestionResult]


class ExplainPrompt(BaseModel):
    id: str
    concept: str
    prompt: str
    source: SourceRef


class ExplainIn(BaseModel):
    prompt_id: str
    text: str = Field(..., min_length=1, max_length=4000)


class ExplainGrade(BaseModel):
    attempt_id: int
    prompt_id: str
    concept: str
    score: float  # 0..1
    feedback: str
    evidence: Optional[SourceRef] = None  # parser text that supports the feedback
    graded_by: Literal["llm", "mock"]


class ConceptAnalytics(BaseModel):
    concept: str
    pre_score: Optional[float] = None
    post_score: Optional[float] = None
    explain_score: Optional[float] = None
    status: ConceptStatus


class AnalyticsOut(BaseModel):
    paper_id: str
    pre_score: Optional[float] = None
    post_score: Optional[float] = None
    pre_attempts: int = 0
    post_attempts: int = 0
    explain_attempts: int = 0
    concepts: List[ConceptAnalytics] = Field(default_factory=list)


# --- Compare papers (feature 7) ----------------------------------------------- #

class Facet(BaseModel):
    """One comparable statement. Always carries the parser-backed source it came from."""

    statement: str
    source: SourceRef


class PaperFacets(BaseModel):
    """None means "not stated in paper"; nothing is ever invented to fill a gap."""

    problem: Optional[Facet] = None
    method: Optional[Facet] = None
    results: Optional[Facet] = None
    limitations: Optional[Facet] = None


class ComparisonPaper(BaseModel):
    paper_id: str
    title: str
    authors: List[str] = Field(default_factory=list)
    facets: PaperFacets
    source: Literal["llm", "mock"]


class ComparisonOut(BaseModel):
    papers: List[ComparisonPaper]


# --- Similar papers (feature 8) ------------------------------------------------ #

SimilarStatus = Literal["ok", "unmatched", "unavailable"]


class SimilarPaper(BaseModel):
    title: str
    authors: List[str] = Field(default_factory=list)
    year: Optional[int] = None
    url: str


class SimilarPapersOut(BaseModel):
    paper_id: str
    status: SimilarStatus
    message: str = ""  # short explanation for the reader when status != ok
    papers: List[SimilarPaper] = Field(default_factory=list)


# Alias for backwards and spec compatibility
PaperResponse = PaperData


# --- Ask the paper (feature 13) ------------------------------------------------ #

ASK_MAX_QUESTION = 500
ASK_MAX_HISTORY = 6
NOT_IN_PAPER = "Not in the paper."


class AskTurn(BaseModel):
    question: str = Field(..., max_length=ASK_MAX_QUESTION)
    answer: str = Field(..., max_length=2000)


class AskRequest(BaseModel):
    question: str = Field(..., min_length=3, max_length=ASK_MAX_QUESTION)
    history: List[AskTurn] = Field(default_factory=list, max_length=ASK_MAX_HISTORY)


class AskResponse(BaseModel):
    answer: str
    citations: List[SourceRef] = Field(default_factory=list)
    answered: bool = True
    source: Literal["llm", "mock"] = "mock"


# --- Levels and prerequisites (feature 14) -------------------------------------- #

ReadingLevel = Literal["beginner", "student", "expert"]


class LevelOut(BaseModel):
    level: ReadingLevel
    summaries: List[str]  # one per section, same order as PaperData.sections
    source: Literal["llm", "mock", "stored"] = "mock"


class PrerequisitesOut(BaseModel):
    # None = nothing could be derived honestly; the UI then shows nothing.
    visual: Optional[VisualExplanation] = None
    source: Literal["llm", "mock"] = "mock"


# --- Levels and prerequisites (feature 14) -------------------------------------- #

ReadingLevel = Literal["beginner", "student", "expert"]


class LevelOut(BaseModel):
    level: ReadingLevel
    summaries: List[str]  # one per section, same order as PaperData.sections
    source: Literal["llm", "mock", "stored"] = "mock"


class PrerequisitesOut(BaseModel):
    # None = nothing could be derived honestly; the UI then shows nothing.
    visual: Optional[VisualExplanation] = None
    source: Literal["llm", "mock"] = "mock"


# --- Bulk delete (library) ----------------------------------------------------- #

MAX_BULK_DELETE = 100


class BulkDeleteIn(BaseModel):
    ids: List[str] = Field(..., min_length=1, max_length=MAX_BULK_DELETE)


class BulkDeleteOut(BaseModel):
    deleted: List[str]
    not_found: List[str]
