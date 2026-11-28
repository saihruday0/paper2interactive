import path from "node:path";
import { expect, test } from "@playwright/test";

const FIXTURES = path.resolve(__dirname, "../../tests/fixtures");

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
