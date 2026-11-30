import type {
  AnalyticsOut,
  AskResponse,
  AskTurn,
  BulkDeleteOut,
  LevelOut,
  PrerequisitesOut,
  ReadingLevel,
  ComparisonOut,
  ExplainGrade,
  ExplainPrompt,
  PaperProgress,
  PaperResponse,
  PaperSummary,
  QuizAttemptOut,
  QuizOut,
  QuizPhase,
  SimilarPapersOut,
} from "@/types/paper";
import { DEMO_PAPER, DEMO_PAPER_ID } from "@/lib/demoPaper";
import {
  demoAnalytics,
  demoExplain,
  demoExplainPrompts,
  demoQuiz,
  demoSubmit,
  isDemo,
} from "@/lib/demoQuiz";

export const API_BASE_URL: string = (
  process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000/api"
).replace(/\/+$/, "");

/** Error thrown for any non-2xx response or network failure. */
export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status = 0) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

/**
 * Extracts a human-readable message from a failed response.
 * FastAPI returns `{ "detail": string | Array<{ msg: string }> }`.
 */
async function extractErrorMessage(response: Response): Promise<string> {
  const fallback = `Request failed with status ${response.status}${
    response.statusText ? ` (${response.statusText})` : ""
  }`;

  try {
    const body: unknown = await response.json();
    if (body && typeof body === "object" && "detail" in body) {
      const detail = (body as { detail: unknown }).detail;
      if (typeof detail === "string" && detail.trim()) return detail;
      if (Array.isArray(detail)) {
        const messages = detail
          .map((d) =>
            d && typeof d === "object" && "msg" in d
              ? String((d as { msg: unknown }).msg)
              : null
          )
          .filter((m): m is string => Boolean(m));
        if (messages.length > 0) return messages.join("; ");
      }
    }
  } catch {
    // Body was not JSON; use the fallback message.
  }
  return fallback;
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch {
    throw new ApiError(
      "Unable to reach the server. Check that the backend is running and try again."
    );
  }

  if (!response.ok) {
    throw new ApiError(await extractErrorMessage(response), response.status);
  }

  try {
    return (await response.json()) as T;
  } catch {
    throw new ApiError("Server returned an invalid response.", response.status);
  }
}

/**
 * Uploads a PDF. The server validates it and answers 202 right away with the
 * paper's id and per-section progress; sections are processed in the background.
 * POST {API_BASE_URL}/paper/upload  (multipart/form-data, field: "file")
 *
 * Note: Content-Type is deliberately NOT set so the browser can add the
 * multipart boundary automatically.
 */
export async function uploadPaper(file: File): Promise<PaperProgress> {
  const formData = new FormData();
  formData.append("file", file);

  return request<PaperProgress>(`${API_BASE_URL}/paper/upload`, {
    method: "POST",
    body: formData,
  });
}

/** Per-section processing state. GET {API_BASE_URL}/paper/{id}/status */
export async function getPaperStatus(paperId: string): Promise<PaperProgress> {
  return request<PaperProgress>(
    `${API_BASE_URL}/paper/${encodeURIComponent(paperId)}/status`,
    { method: "GET", headers: { Accept: "application/json" }, cache: "no-store" }
  );
}

/** Re-run one failed section (and any sections after it). */
export async function retrySection(
  paperId: string,
  index: number
): Promise<PaperProgress> {
  return request<PaperProgress>(
    `${API_BASE_URL}/paper/${encodeURIComponent(paperId)}/sections/${index}/retry`,
    { method: "POST" }
  );
}

/**
 * Fetches a finished paper (the server answers 409 until processing is complete).
 * GET {API_BASE_URL}/paper/{paper_id}
 *
 * The bundled demo paper is served locally so it works without a backend.
 */
export async function getPaper(paperId: string): Promise<PaperResponse> {
  if (paperId === DEMO_PAPER_ID) return DEMO_PAPER;

  return request<PaperResponse>(`${API_BASE_URL}/paper/${encodeURIComponent(paperId)}`, {
    method: "GET",
    headers: { Accept: "application/json" },
    cache: "no-store",
  });
}

/** URL of the PNG for one extracted figure or table. */
export function figureUrl(paperId: string, figureId: number): string {
  return `${API_BASE_URL}/paper/${encodeURIComponent(paperId)}/figures/${figureId}`;
}

/** All stored papers, newest first. GET {API_BASE_URL}/papers */
export async function listPapers(): Promise<PaperSummary[]> {
  return request<PaperSummary[]>(`${API_BASE_URL}/papers`, {
    method: "GET",
    headers: { Accept: "application/json" },
    cache: "no-store",
  });
}

/** Deletes several papers in one request. POST {API_BASE_URL}/papers/delete */
export function deletePapers(ids: string[]): Promise<BulkDeleteOut> {
  return request<BulkDeleteOut>(`${API_BASE_URL}/papers/delete`, postJson({ ids }));
}

/** Deletes a paper and its sections. DELETE {API_BASE_URL}/paper/{id} (204). */
export async function deletePaper(paperId: string): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/paper/${encodeURIComponent(paperId)}`, {
      method: "DELETE",
    });
  } catch {
    throw new ApiError(
      "Unable to reach the server. Check that the backend is running and try again."
    );
  }
  if (!response.ok) {
    throw new ApiError(await extractErrorMessage(response), response.status);
  }
}

/* ------------------------- Understanding analytics ------------------------- */

const paperUrl = (id: string, rest: string) =>
  `${API_BASE_URL}/paper/${encodeURIComponent(id)}${rest}`;

const getJson = { method: "GET", headers: { Accept: "application/json" }, cache: "no-store" } as const;

const postJson = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

/** The pre or post quiz (no answers). GET /paper/{id}/quiz?phase= */
export function getQuiz(paperId: string, phase: QuizPhase): Promise<QuizOut> {
  if (isDemo(paperId)) return Promise.resolve(demoQuiz(phase));
  return request<QuizOut>(paperUrl(paperId, `/quiz?phase=${phase}`), getJson);
}

/** Submit answers (question id -> choice index). POST /paper/{id}/quiz/{phase} */
export function submitQuiz(
  paperId: string,
  phase: QuizPhase,
  answers: Record<string, number>
): Promise<QuizAttemptOut> {
  if (isDemo(paperId)) return Promise.resolve(demoSubmit(phase, answers));
  return request<QuizAttemptOut>(paperUrl(paperId, `/quiz/${phase}`), postJson({ answers }));
}

export function getExplainPrompts(paperId: string): Promise<ExplainPrompt[]> {
  if (isDemo(paperId)) return Promise.resolve(demoExplainPrompts());
  return request<ExplainPrompt[]>(paperUrl(paperId, "/explain-prompts"), getJson);
}

/** Grade a free-text explanation. POST /paper/{id}/explain */
export function explainBack(
  paperId: string,
  promptId: string,
  text: string
): Promise<ExplainGrade> {
  if (isDemo(paperId)) return Promise.resolve().then(() => demoExplain(promptId, text));
  return request<ExplainGrade>(
    paperUrl(paperId, "/explain"),
    postJson({ prompt_id: promptId, text })
  );
}

export function getAnalytics(paperId: string): Promise<AnalyticsOut> {
  if (isDemo(paperId)) return Promise.resolve(demoAnalytics());
  return request<AnalyticsOut>(paperUrl(paperId, "/analytics"), getJson);
}

/* ------------------------------ Compare papers ------------------------------ */

/** 2-4 finished papers, aligned. GET {API_BASE_URL}/compare?ids=a,b */
export function getComparison(ids: string[]): Promise<ComparisonOut> {
  const query = ids.map(encodeURIComponent).join(",");
  return request<ComparisonOut>(`${API_BASE_URL}/compare?ids=${query}`, getJson);
}

/** Per-section summaries at a reading level (cached server-side). */
export function getLevel(paperId: string, level: ReadingLevel): Promise<LevelOut> {
  return request<LevelOut>(paperUrl(paperId, `/levels/${level}`), getJson);
}

/** "What to know before reading" concept map, or `visual: null`. */
export function getPrerequisites(paperId: string): Promise<PrerequisitesOut> {
  return request<PrerequisitesOut>(paperUrl(paperId, "/prerequisites"), getJson);
}

/** Ask a question answered only from the paper's text. POST /paper/{id}/ask */
export function askPaper(
  paperId: string,
  question: string,
  history: AskTurn[] = []
): Promise<AskResponse> {
  return request<AskResponse>(paperUrl(paperId, "/ask"), postJson({ question, history }));
}

/** Similar papers from Semantic Scholar (server-side, cached). GET /paper/{id}/similar */
export function getSimilarPapers(paperId: string): Promise<SimilarPapersOut> {
  return request<SimilarPapersOut>(paperUrl(paperId, "/similar"), getJson);
}
