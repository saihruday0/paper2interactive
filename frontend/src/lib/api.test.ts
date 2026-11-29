import { afterEach, describe, expect, it, vi } from "vitest";

import {
  ApiError,
  deletePaper,
  explainBack,
  getAnalytics,
  getComparison,
  getQuiz,
  getSimilarPapers,
  submitQuiz,
  getPaper,
  getPaperStatus,
  listPapers,
  retrySection,
  uploadPaper,
} from "./api";
import { DEMO_PAPER, DEMO_PAPER_ID } from "./demoPaper";

function mockFetch(impl: (url: string, init?: RequestInit) => Promise<Response>) {
  const fn = vi.fn(impl);
  vi.stubGlobal("fetch", fn);
  return fn;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

afterEach(() => vi.unstubAllGlobals());

describe("getPaper", () => {
  it("serves the bundled demo paper without hitting the network", async () => {
    const fetchMock = mockFetch(async () => json({}));
    await expect(getPaper(DEMO_PAPER_ID)).resolves.toEqual(DEMO_PAPER);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("requests /paper/{id} for real papers", async () => {
    const fetchMock = mockFetch(async () => json({ paper_id: "abc" }));
    await getPaper("abc");
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/api\/paper\/abc$/);
  });

  it("url-encodes the id", async () => {
    const fetchMock = mockFetch(async () => json({}));
    await getPaper("a/b");
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/paper\/a%2Fb$/);
  });

  it("maps FastAPI string details to ApiError", async () => {
    mockFetch(async () => json({ detail: "Paper 'x' not found." }, 404));
    await expect(getPaper("x")).rejects.toMatchObject({
      name: "ApiError",
      status: 404,
      message: "Paper 'x' not found.",
    });
  });

  it("joins validation error messages", async () => {
    mockFetch(async () => json({ detail: [{ msg: "bad a" }, { msg: "bad b" }] }, 422));
    await expect(getPaper("x")).rejects.toThrow("bad a; bad b");
  });

  it("falls back to a generic message for non-JSON errors", async () => {
    mockFetch(async () => new Response("boom", { status: 500 }));
    await expect(getPaper("x")).rejects.toThrow(/status 500/);
  });

  it("reports an unreachable server", async () => {
    mockFetch(async () => {
      throw new TypeError("failed to fetch");
    });
    const err = await getPaper("x").catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.message).toMatch(/Unable to reach the server/);
  });
});

describe("uploadPaper", () => {
  it("POSTs multipart form data to /paper/upload", async () => {
    const fetchMock = mockFetch(async () => json({ paper_id: "new" }));
    const file = new File(["%PDF-1.4"], "p.pdf", { type: "application/pdf" });

    const paper = await uploadPaper(file);

    expect(paper.paper_id).toBe("new");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/api\/paper\/upload$/);
    expect(init?.method).toBe("POST");
    const body = init?.body as FormData;
    expect((body.get("file") as File).name).toBe("p.pdf");
    // Content-Type must be left to the browser so the boundary is set.
    expect(init?.headers).toBeUndefined();
  });
});

describe("status and retry", () => {
  it("GETs /paper/{id}/status", async () => {
    const fetchMock = mockFetch(async () => json({ paper_id: "abc", status: "processing" }));
    const p = await getPaperStatus("abc");
    expect(p.status).toBe("processing");
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/api\/paper\/abc\/status$/);
  });

  it("POSTs /paper/{id}/sections/{n}/retry", async () => {
    const fetchMock = mockFetch(async () => json({ paper_id: "abc" }, 202));
    await retrySection("abc", 3);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/api\/paper\/abc\/sections\/3\/retry$/);
    expect(init?.method).toBe("POST");
  });

  it("surfaces the 409 while a paper is still processing", async () => {
    mockFetch(async () => json({ detail: "Paper is processing; poll /status." }, 409));
    await expect(getPaper("abc")).rejects.toMatchObject({ status: 409 });
  });
});

describe("demo paper", () => {
  it("satisfies the data contract constraints", () => {
    expect(DEMO_PAPER.sections.length).toBeGreaterThan(0);
    for (const s of DEMO_PAPER.sections) expect(s.page_number).toBeGreaterThanOrEqual(1);
    for (const p of DEMO_PAPER.interactive_config.parameters) {
      expect(p.min).toBeLessThan(p.max);
      expect(p.default).toBeGreaterThanOrEqual(p.min);
      expect(p.default).toBeLessThanOrEqual(p.max);
      expect(p.step).toBeGreaterThan(0);
    }
  });
});

describe("library api", () => {
  it("listPapers GETs /papers", async () => {
    const fetchMock = mockFetch(async () => json([{ paper_id: "a" }]));
    await expect(listPapers()).resolves.toEqual([{ paper_id: "a" }]);
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/api\/papers$/);
  });

  it("deletePaper sends DELETE to the encoded paper url", async () => {
    const fetchMock = mockFetch(async () => new Response(null, { status: 204 }));
    await expect(deletePaper("a/b")).resolves.toBeUndefined();
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/api\/paper\/a%2Fb$/);
    expect(fetchMock.mock.calls[0][1]?.method).toBe("DELETE");
  });

  it("deletePaper maps server errors to ApiError", async () => {
    mockFetch(async () => json({ detail: "Paper 'x' not found." }, 404));
    await expect(deletePaper("x")).rejects.toMatchObject({
      message: "Paper 'x' not found.",
      status: 404,
    });
  });

  it("deletePaper reports an unreachable server", async () => {
    mockFetch(async () => {
      throw new TypeError("fetch failed");
    });
    await expect(deletePaper("x")).rejects.toThrow(/Unable to reach the server/);
  });
});

describe("understanding analytics", () => {
  it("fetches a quiz phase and posts answers as JSON", async () => {
    const fetchMock = mockFetch(async () => json({ ok: true }));
    await getQuiz("abc", "post");
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/api\/paper\/abc\/quiz\?phase=post$/);
    await submitQuiz("abc", "pre", { q1: 2 });
    const [url, init] = fetchMock.mock.calls[1];
    expect(url).toMatch(/\/paper\/abc\/quiz\/pre$/);
    expect(init?.method).toBe("POST");
    expect(JSON.parse(init?.body as string)).toEqual({ answers: { q1: 2 } });
  });

  it("posts explanations and reads analytics; surfaces 409", async () => {
    const fetchMock = mockFetch(async () => json({ ok: true }));
    await explainBack("abc", "e1", "my words");
    expect(JSON.parse(fetchMock.mock.calls[0][1]?.body as string)).toEqual({
      prompt_id: "e1",
      text: "my words",
    });
    await getAnalytics("abc");
    expect(fetchMock.mock.calls[1][0]).toMatch(/\/paper\/abc\/analytics$/);

    mockFetch(async () => json({ detail: "Paper is processing; wait until it is complete." }, 409));
    await expect(getAnalytics("abc")).rejects.toMatchObject({ status: 409 });
  });
});

describe("getComparison", () => {
  it("joins the ids into one query and surfaces errors", async () => {
    const fetchMock = mockFetch(async () => json({ papers: [] }));
    await getComparison(["a", "b c"]);
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/api\/compare\?ids=a,b%20c$/);

    mockFetch(async () => json({ detail: "Select between 2 and 4 papers to compare." }, 422));
    await expect(getComparison(["a"])).rejects.toMatchObject({
      status: 422,
      message: "Select between 2 and 4 papers to compare.",
    });
  });
});

describe("getSimilarPapers", () => {
  it("requests /paper/{id}/similar", async () => {
    const fetchMock = mockFetch(async () => json({ status: "ok", papers: [] }));
    await getSimilarPapers("abc");
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/api\/paper\/abc\/similar$/);
  });
});
