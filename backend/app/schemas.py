from typing import List, Literal, Optional

from pydantic import BaseModel, Field, model_validator


class Section(BaseModel):
    section_name: str
    summary: str
    grounded_text: str
    page_number: int = Field(..., ge=1)


class Methodology(BaseModel):
    problem_formulation: str
    core_equation_or_rule: str
    assumptions: List[str] = Field(default_factory=list)


class SimulationParameter(BaseModel):
    name: str
    label: str
    min: float
    max: float
    default: float
    step: float = Field(..., gt=0)

    @model_validator(mode="after")
    def validate_range(self) -> "SimulationParameter":
        if self.min >= self.max:
            raise ValueError("min must be strictly less than max")
        if not (self.min <= self.default <= self.max):
            raise ValueError("default must lie within [min, max]")
        return self


class InteractiveConfig(BaseModel):
    simulation_type: Literal["parameter_sweep"] = "parameter_sweep"
    title: str
    description: str
    parameters: List[SimulationParameter] = Field(default_factory=list)


class PaperData(BaseModel):
    paper_id: str
    title: str
    authors: List[str] = Field(default_factory=list)
    abstract: str
    sections: List[Section] = Field(default_factory=list)
    methodology: Methodology
    interactive_config: InteractiveConfig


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


# Alias for backwards and spec compatibility
PaperResponse = PaperData
