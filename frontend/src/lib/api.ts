import type { PaperResponse } from "@/types/paper";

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

async function request(url: string, init?: RequestInit): Promise<PaperResponse> {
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
    return (await response.json()) as PaperResponse;
  } catch {
    throw new ApiError("Server returned an invalid response.", response.status);
  }
}

/**
 * Uploads a PDF and returns the processed paper.
 * POST {API_BASE_URL}/upload  (multipart/form-data, field: "file")
 *
 * Note: Content-Type is deliberately NOT set so the browser can add the
 * multipart boundary automatically.
 */
export async function uploadPaper(file: File): Promise<PaperResponse> {
  const formData = new FormData();
  formData.append("file", file);

  return request(`${API_BASE_URL}/upload`, {
    method: "POST",
    body: formData,
  });
}

/**
 * Fetches a previously processed (cached) paper.
 * GET {API_BASE_URL}/{paper_id}
 */
export async function getPaper(paperId: string): Promise<PaperResponse> {
  return request(`${API_BASE_URL}/${encodeURIComponent(paperId)}`, {
    method: "GET",
    headers: { Accept: "application/json" },
    cache: "no-store",
  });
}