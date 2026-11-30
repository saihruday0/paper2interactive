import path from "node:path";
import { expect, test } from "@playwright/test";

const FIXTURES = path.resolve(__dirname, "../../tests/fixtures");

// E2E must never reach Semantic Scholar, even if a dev backend (without S2_ENABLED=0)
// is reused: every reader page gets a stubbed "unavailable" answer unless a test overrides it.
test.beforeEach(async ({ page }) => {
  await page.route("**/api/paper/*/similar", (route) =>
    route.fulfill({
      json: {
        paper_id: "x",
        status: "unavailable",
        message: "Similar papers are unavailable right now. Try again later.",
        papers: [],
      },
    }),
  );
});

test("upload a paper -> reader page loads with sections and simulation", async ({ page }) => {
  await page.goto("/");
  await page
    .getByLabel("Choose a research paper PDF")
    .setInputFiles(path.join(FIXTURES, "long_paper.pdf"));

  await page.waitForURL(/\/paper\/[0-9a-f]{32}$/, { timeout: 30_000 });

  await expect(
    page.getByRole("heading", { level: 1, name: "Learning Rate Dynamics in Gradient Descent" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Page 3" }).first()).toBeVisible();
  await expect(page.getByLabel("Learning Rate (α)")).toBeVisible();

  // Reload: the paper is loaded from the backend database, not client state.
  await page.reload();
  await expect(
    page.getByRole("heading", { level: 1, name: "Learning Rate Dynamics in Gradient Descent" }),
  ).toBeVisible();
});

test("clicking a source chip highlights the cited sentence on its page", async ({ page }) => {
  await page.goto("/");
  await page
    .getByLabel("Choose a research paper PDF")
    .setInputFiles(path.join(FIXTURES, "long_paper.pdf"));
  await page.waitForURL(/\/paper\/[0-9a-f]{32}$/, { timeout: 30_000 });

  // The methodology section's chip points at page 3 of long_paper.pdf.
  const chip = page.getByRole("button", { name: "Locate source (p. 3)" }).first();
  await expect(chip).toBeVisible();
  await chip.click();

  const panel = page.getByTestId("source-text").first();
  await expect(panel).toContainText("page 3");
  await expect(panel.locator("mark")).toBeVisible();
  await expect(panel.locator("mark")).toContainText(/assume|update rule/i);

  await page.getByRole("button", { name: "Clear highlight" }).click();
  await expect(page.getByTestId("source-text")).toHaveCount(0);
});

test("uploaded paper gets its own model: moving a slider changes the fit and a diagram is shown", async ({ page }) => {
  await page.goto("/");
  await page
    .getByLabel("Choose a research paper PDF")
    .setInputFiles(path.join(FIXTURES, "long_paper.pdf"));
  await page.waitForURL(/\/paper\/[0-9a-f]{32}$/, { timeout: 30_000 });

  // long_paper.pdf talks about linear regression, so the mock picks that model.
  await expect(page.getByTestId("data-model-demo")).toBeVisible();
  await expect(page.getByTestId("generic-model-notice")).toHaveCount(0);
  const status = page.getByTestId("model-status");
  await expect(status).toHaveText("Converged");
  const slope = page.getByText(/^Slope w/).locator("xpath=following-sibling::dd");
  const before = await slope.textContent();

  // A far-too-large learning rate makes gradient descent diverge, and the numbers change.
  await page.getByLabel("Learning Rate (α)").fill("1");
  await expect(status).toHaveText("Diverging");
  await expect(slope).not.toHaveText(before!);

  // The regression diagram sits in the methodology section with a text alternative.
  const diagram = page.getByTestId("concept-diagram");
  await expect(diagram).toBeVisible();
  await expect(diagram.getByRole("img")).toHaveAccessibleName(/points around a rising line/i);
});

test("demo paper loads on the reader page and the simulation reacts to sliders", async ({ page }) => {
  await page.goto("/paper/demo-gradient-descent");

  await expect(page.getByText("Learning Rate Dynamics in Gradient Descent for Linear Regression").first()).toBeVisible();
  await expect(page.getByText("Converging", { exact: true })).toBeVisible();

  await page.getByLabel("Learning Rate (α)").fill("0.6");
  await expect(page.getByText("Diverging", { exact: true })).toBeVisible();
});

test("rejects a PDF under 5 pages with a clear message and stays on the upload page", async ({ page }) => {
  await page.goto("/");
  await page
    .getByLabel("Choose a research paper PDF")
    .setInputFiles(path.join(FIXTURES, "short_paper.pdf"));

  await expect(
    page.getByText("This PDF has 2 pages; at least 5 are required."),
  ).toBeVisible({ timeout: 30_000 });
  await expect(page).toHaveURL(/localhost:3000\/$/);
});

test("rejects a non-PDF on the home page", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Choose a research paper PDF").setInputFiles({
    name: "notes.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("hello"),
  });
  await expect(page.getByText(/Only PDF files/)).toBeVisible();
});

test("multi-upload: one bad PDF does not block the other; library lists and deletes", async ({ page }) => {
  await page.goto("/library");
  await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();
  const rows = page.getByTestId("library-row");
  await expect(rows.first().or(page.getByText(/No papers yet/))).toBeVisible();
  const before = await rows.count();

  await page.goto("/");
  await page.getByLabel("Choose a research paper PDF").setInputFiles([
    path.join(FIXTURES, "five_page_paper.pdf"),
    path.join(FIXTURES, "short_paper.pdf"),
  ]);

  await expect(page.getByText("Uploads finished")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("This PDF has 2 pages; at least 5 are required.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Open" })).toHaveCount(1);
  await expect(page).toHaveURL(/localhost:3000\/$/); // no redirect for a batch

  await page.getByRole("link", { name: "View library" }).click();
  await expect(page).toHaveURL(/\/library$/);
  await expect(rows).toHaveCount(before + 1);

  // Cancel keeps it; confirm removes it, and it stays gone after a reload.
  await rows.first().getByRole("button", { name: /^Delete / }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
  await expect(rows).toHaveCount(before + 1);

  await rows.first().getByRole("button", { name: /^Delete / }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(rows).toHaveCount(before);
  await page.reload();
  await expect(rows).toHaveCount(before);
});

test("pre quiz, post quiz and explain-it-back feed the understanding dashboard", async ({ page }) => {
  await page.goto("/");
  await page
    .getByLabel("Choose a research paper PDF")
    .setInputFiles(path.join(FIXTURES, "long_paper.pdf"));
  await page.waitForURL(/\/paper\/[0-9a-f]{32}$/, { timeout: 30_000 });
  const paperUrl = page.url();

  // Pre-reading quiz: answer every question with the first choice.
  await page.getByRole("button", { name: "Take pre-reading quiz" }).click();
  const pre = page.getByRole("region", { name: "Pre-reading quiz" });
  for (const q of await pre.getByRole("group").all()) {
    await q.getByRole("radio").first().check();
  }
  await pre.getByRole("button", { name: "Submit answers" }).click();
  await expect(pre.getByTestId("pre-score")).toContainText("Score:");

  // Post-reading quiz.
  const post = page.getByRole("region", { name: "Post-reading quiz" });
  for (const q of await post.getByRole("group").all()) {
    await q.getByRole("radio").first().check();
  }
  await post.getByRole("button", { name: "Submit answers" }).click();
  await expect(post.getByTestId("post-score")).toContainText("Score:");

  // Explain it back.
  const explain = page.getByRole("region", { name: "Explain it back" });
  await explain
    .getByRole("textbox")
    .first()
    .fill("Gradient descent repeatedly updates the parameters using the gradient and a learning rate.");
  await explain.getByRole("button", { name: "Grade my explanation" }).first().click();
  await expect(explain.getByText(/Score: \d+%/).first()).toBeVisible();

  // Dashboard shows both scores and the per-concept table.
  await page.getByRole("link", { name: "View my understanding dashboard" }).click();
  await page.waitForURL(`${paperUrl}/understanding`);
  await expect(page.getByRole("img", { name: /^Pre score \d+%$/ })).toBeVisible();
  await expect(page.getByRole("img", { name: /^Post score \d+%$/ })).toBeVisible();
  await expect(page.getByTestId("change")).toContainText("percentage points");
  expect(await page.getByRole("row").count()).toBeGreaterThan(1);
});

test("compare: select papers in the library and see aligned facets with sources", async ({ page }) => {
  await page.goto("/");
  const long = path.join(FIXTURES, "long_paper.pdf");
  await page.getByLabel("Choose a research paper PDF").setInputFiles([long, long, long]);
  await expect(page.getByText("Uploads finished")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("link", { name: "View library" }).click();

  const rows = page.getByTestId("library-row");
  const boxes = rows.getByRole("checkbox");
  for (let i = 0; i < 3; i++) await expect(boxes.nth(i)).toBeEnabled({ timeout: 30_000 });

  // One paper is not enough.
  await boxes.nth(0).check();
  await expect(page.getByRole("link", { name: "Compare (1)" })).toHaveAttribute("aria-disabled", "true");

  // Two papers.
  await boxes.nth(1).check();
  await page.getByRole("link", { name: "Compare (2)" }).click();
  await expect(page).toHaveURL(/\/compare\?ids=[0-9a-f]{32},[0-9a-f]{32}$/);
  await expect(page.getByRole("columnheader")).toHaveCount(3);
  for (const label of ["Problem", "Method", "Results", "Limitations"]) {
    await expect(page.getByRole("rowheader", { name: label })).toBeVisible();
  }
  await expect(page.getByTestId("cell-results").first()).toContainText(/Source · p\. \d+/);

  // Three papers.
  await page.goBack();
  await boxes.nth(2).check();
  await page.getByRole("link", { name: "Compare (3)" }).click();
  await expect(page.getByRole("columnheader")).toHaveCount(4);
  await page.getByRole("button", { name: "Show quote" }).first().click();
  await expect(page.locator("blockquote").first()).toBeVisible();
});

test("similar papers: suggestions render, and an outage leaves the reader untouched", async ({ page }) => {
  await page.goto("/");
  await page
    .getByLabel("Choose a research paper PDF")
    .setInputFiles(path.join(FIXTURES, "long_paper.pdf"));
  await page.waitForURL(/\/paper\/[0-9a-f]{32}$/, { timeout: 30_000 });

  // Outage (the default stub): short message, reader fully usable.
  const similar = page.getByRole("region", { name: "Similar papers" });
  await expect(similar.getByText(/unavailable right now/)).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 1, name: "Learning Rate Dynamics in Gradient Descent" }),
  ).toBeVisible();
  await expect(page.getByLabel("Learning Rate (α)")).toBeVisible();

  // Suggestions available.
  await page.route("**/api/paper/*/similar", (route) =>
    route.fulfill({
      json: {
        paper_id: "x",
        status: "ok",
        message: "",
        papers: [
          { title: "Adaptive Step Sizes", authors: ["Ada", "Bo"], year: 2021, url: "https://www.semanticscholar.org/paper/r1" },
        ],
      },
    }),
  );
  await page.reload();
  const link = page.getByRole("region", { name: "Similar papers" }).getByRole("link", { name: "Adaptive Step Sizes" });
  await expect(link).toHaveAttribute("href", "https://www.semanticscholar.org/paper/r1");
  await expect(link).toHaveAttribute("target", "_blank");
});

test("uploaded paper shows the labelled section outline and a node chip opens its source", async ({ page }) => {
  await page.goto("/");
  await page
    .getByLabel("Choose a research paper PDF")
    .setInputFiles(path.join(FIXTURES, "long_paper.pdf"));
  await page.waitForURL(/\/paper\/[0-9a-f]{32}$/, { timeout: 30_000 });

  const visual = page.getByTestId("visual-explanation");
  await expect(visual).toHaveCount(1);
  await expect(visual).toHaveAttribute("data-origin", "outline");
  await expect(visual.getByText("Paper outline (from section headings)")).toBeVisible();
  await expect(visual.getByText(/structure only, not the paper's method/i)).toBeVisible();
  await expect(visual.getByRole("img")).toHaveAccessibleName(/section headings/i);

  // The node list carries one source chip per heading; clicking one highlights its sentence.
  await visual.getByRole("button", { name: /Locate source/ }).first().click();
  await expect(page.getByTestId("source-text").first().locator("mark")).toBeVisible();
});

test("a paper with no diagram shows none, not a placeholder", async ({ page }) => {
  await page.route(/\/api\/paper\/[0-9a-f]{32}$/, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    await route.fulfill({ response, json: { ...body, visuals: [] } });
  });
  await page.goto("/");
  await page
    .getByLabel("Choose a research paper PDF")
    .setInputFiles(path.join(FIXTURES, "long_paper.pdf"));
  await page.waitForURL(/\/paper\/[0-9a-f]{32}$/, { timeout: 30_000 });
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByTestId("visual-explanation")).toHaveCount(0);
});

test("the demo paper shows its sourced pipeline diagram", async ({ page }) => {
  await page.goto("/paper/demo-gradient-descent");
  const visual = page.getByTestId("visual-explanation");
  await expect(visual).toHaveAttribute("data-kind", "pipeline");
  await expect(visual).toHaveAttribute("data-origin", "llm");
  await expect(visual.getByText("One gradient-descent step")).toBeVisible();
});

test("stepping the demo diagram advances the caption and the highlighted node", async ({ page }) => {
  await page.goto("/paper/demo-gradient-descent");
  const visual = page.getByTestId("visual-explanation");
  await expect(page.getByTestId("step-caption")).toContainText(/press play or next/i);

  await visual.getByRole("button", { name: "Next step" }).click();
  await expect(visual.locator('[data-active="true"]')).toHaveAttribute("data-node", "loss");
  await expect(page.getByTestId("step-caption")).toContainText("Least-squares loss");

  await visual.getByRole("button", { name: "Next step" }).click();
  await expect(visual.locator('[data-active="true"]')).toHaveAttribute("data-node", "grad");
  await expect(page.getByTestId("step-caption")).toContainText("Compute gradient");
  await expect(page.getByTestId("flow-dot")).toBeVisible();
  await expect(page.getByTestId("animation-readout").first()).toHaveText("Step 2 of 4");
});

test("training animation: play reaches the final result, a slider resets it", async ({ page }) => {
  await page.goto("/");
  await page
    .getByLabel("Choose a research paper PDF")
    .setInputFiles(path.join(FIXTURES, "long_paper.pdf"));
  await page.waitForURL(/\/paper\/[0-9a-f]{32}$/, { timeout: 30_000 });

  const player = page.getByTestId("training-player");
  await expect(player).toHaveAttribute("data-engaged", "false");
  const finalIter = await player.getAttribute("data-iteration");

  await player.getByRole("button", { name: "Next frame" }).click();
  await expect(player).toHaveAttribute("data-engaged", "true");
  await expect(player).toHaveAttribute("data-iteration", "0");

  await player.getByRole("combobox", { name: /speed/i }).selectOption("2");
  await player.getByRole("button", { name: "Play", exact: true }).click();
  await expect(player).toHaveAttribute("data-iteration", finalIter!, { timeout: 15_000 });

  await player.getByRole("button", { name: "Restart" }).click();
  await expect(player).toHaveAttribute("data-iteration", "0");

  await page.getByLabel("Learning Rate (α)").fill("0.2");
  await expect(player).toHaveAttribute("data-engaged", "false");
});

test("reduced motion: auto-play is off but stepping works", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/paper/demo-gradient-descent");
  const visual = page.getByTestId("visual-explanation");
  await expect(visual.getByRole("button", { name: "Play", exact: true })).toBeDisabled();
  await visual.getByRole("button", { name: "Next step" }).click();
  await expect(visual.locator('[data-active="true"]')).toHaveAttribute("data-node", "loss");
});

test("figures and tables from the PDF appear in their section with captions", async ({ page }) => {
  await page.goto("/");
  await page
    .getByLabel("Choose a research paper PDF")
    .setInputFiles(path.join(FIXTURES, "figures_paper.pdf"));
  await page.waitForURL(/\/paper\/[0-9a-f]{32}$/, { timeout: 30_000 });

  const figures = page.getByTestId("paper-figure");
  await expect(figures).toHaveCount(3);
  const results = page.locator("#section-3");
  const first = results.getByTestId("paper-figure").first();
  await expect(first).toContainText("Figure 1. Loss versus iteration for three step sizes.");
  await expect(first).toContainText("(page 4)");
  await expect(results.locator('[data-kind="table"]')).toContainText("Table 1. Final loss by step size.");

  // The image really loads from the API.
  const img = first.getByRole("img");
  await expect(img).toHaveAccessibleName(/Figure 1: Loss versus iteration/);
  await expect
    .poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0))
    .toBe(true);
});

test("a paper without figures shows none", async ({ page }) => {
  await page.goto("/");
  await page
    .getByLabel("Choose a research paper PDF")
    .setInputFiles(path.join(FIXTURES, "long_paper.pdf"));
  await page.waitForURL(/\/paper\/[0-9a-f]{32}$/, { timeout: 30_000 });
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByTestId("paper-figure")).toHaveCount(0);
});

test("equation explorer: defined symbols cite the paper, undefined ones say so", async ({ page }) => {
  await page.goto("/");
  await page
    .getByLabel("Choose a research paper PDF")
    .setInputFiles(path.join(FIXTURES, "figures_paper.pdf"));
  await page.waitForURL(/\/paper\/[0-9a-f]{32}$/, { timeout: 30_000 });

  const explorer = page.getByTestId("equation-explorer");
  await explorer.locator('[data-symbol-chip="a"]').hover();
  await expect(page.getByTestId("symbol-details")).toContainText("learning rate");
  await expect(page.getByTestId("symbol-details")).toContainText("Source · p. 3");

  await explorer.locator('[data-symbol-chip="g"]').focus();
  await expect(page.getByTestId("symbol-details")).toContainText("Not defined in the paper.");
});

test("hovering a symbol in the typeset demo equation shows its definition", async ({ page }) => {
  await page.goto("/paper/demo-gradient-descent");
  await expect(page.getByTestId("equation-math").locator(".katex")).toBeVisible();
  await page.locator('.katex-html [data-symbol="α"]').first().hover();
  await expect(page.getByTestId("symbol-details")).toContainText("the learning rate");
  await page.locator('.katex-html [data-symbol="σ"]').first().focus();
  await expect(page.getByTestId("symbol-details")).toContainText("Not defined in the paper.");
});

test("ask the paper: answers with a citation that highlights the source, and refuses off-topic questions", async ({ page }) => {
  await page.goto("/");
  await page
    .getByLabel("Choose a research paper PDF")
    .setInputFiles(path.join(FIXTURES, "long_paper.pdf"));
  await page.waitForURL(/\/paper\/[0-9a-f]{32}$/, { timeout: 30_000 });

  await page.getByLabel("Your question").fill("What does the learning rate control?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  const answer = page.getByTestId("ask-answer").first();
  await expect(answer).toContainText(/step size/i);

  await page.getByRole("region", { name: "Ask the paper" }).getByRole("button", { name: /Locate source/ }).first().click();
  await expect(page.getByTestId("source-text").first().locator("mark")).toBeVisible();

  await page.getByLabel("Your question").fill("zebra xylophone quasar");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page.getByTestId("ask-answer").nth(1)).toHaveText("Not in the paper.");
});

test("level switch changes the section summaries and persists; prerequisites are shown", async ({ page }) => {
  await page.goto("/");
  await page
    .getByLabel("Choose a research paper PDF")
    .setInputFiles(path.join(FIXTURES, "long_paper.pdf"));
  await page.waitForURL(/\/paper\/[0-9a-f]{32}$/, { timeout: 30_000 });

  await expect(page.getByTestId("prerequisites")).toContainText("Source · p.");
  const summaries = page.getByTestId("section-summary");
  const student = await summaries.allTextContents();

  await page.getByRole("radio", { name: "Expert" }).click();
  await expect.poll(async () => (await summaries.allTextContents()).join("|")).not.toBe(student.join("|"));
  const expert = (await summaries.allTextContents()).join("|");
  expect(expert.length).toBeGreaterThan(student.join("|").length - 1);

  await page.reload();
  await expect(page.getByRole("radio", { name: "Expert" })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("radio", { name: "Beginner" }).click();
  await expect.poll(async () => (await summaries.allTextContents()).join("|").length).toBeLessThan(expert.length);

  await page.getByRole("radio", { name: "Student" }).click();
  await expect.poll(async () => (await summaries.allTextContents()).join("|")).toBe(student.join("|"));
});

test("demo paper: quizzes and the understanding dashboard work with no upload", async ({ page }) => {
  await page.goto("/paper/demo-gradient-descent");
  await page.getByRole("button", { name: "Take pre-reading quiz" }).click();
  const pre = page.getByRole("region", { name: "Pre-reading quiz" });
  for (const q of await pre.getByRole("group").all()) {
    await q.getByRole("radio").first().check();
  }
  await pre.getByRole("button", { name: "Submit answers" }).click();
  await expect(pre.getByTestId("pre-score")).toContainText("Score:");

  await page.goto("/paper/demo-gradient-descent/understanding");
  await expect(page.getByRole("img", { name: /^Pre score \d+%$/ })).toBeVisible();
  expect(await page.getByRole("row").count()).toBeGreaterThan(1);
});

test("library: select several papers and delete them in one go", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Choose a research paper PDF").setInputFiles([
    path.join(FIXTURES, "five_page_paper.pdf"),
    path.join(FIXTURES, "five_page_paper.pdf"),
    path.join(FIXTURES, "five_page_paper.pdf"),
  ]);
  await expect(page.getByText("Uploads finished")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("link", { name: "View library" }).click();

  const rows = page.getByTestId("library-row");
  await expect(rows.first()).toBeVisible();
  const before = await rows.count();
  expect(before).toBeGreaterThanOrEqual(3);

  // Newest first: select the top two, whatever their processing state.
  await rows.nth(0).getByRole("checkbox").check();
  await rows.nth(1).getByRole("checkbox").check();
  await page.getByRole("button", { name: "Delete selected (2)" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Delete 2 papers?");
  await dialog.getByRole("button", { name: "Delete" }).click();

  await expect(rows).toHaveCount(before - 2);
  await page.reload();
  await expect(rows).toHaveCount(before - 2);
});
