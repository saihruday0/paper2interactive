import os from "node:os";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

// Backend runs with provider keys blanked, so uploads always use the mock LLM.
const isWin = process.platform === "win32";
const python = process.env.BACKEND_PYTHON ?? (isWin ? "venv\\Scripts\\python" : "venv/bin/python");

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  fullyParallel: false,
  retries: 0,
  reporter: [["list"]],
  use: {
    // Backend CORS only allows http://localhost:3000.
    baseURL: "http://localhost:3000",
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: `${python} -m uvicorn app.main:app --port 8000`,
      cwd: "../backend",
      url: "http://127.0.0.1:8000/api/health",
      reuseExistingServer: !process.env.CI,
      env: {
        GEMINI_API_KEY: "",
        OPENAI_API_KEY: "",
        LLM_PROVIDER: "",
        // Never call Semantic Scholar from e2e runs.
        S2_ENABLED: "0",
        // Throwaway database so e2e runs never touch real data.
        DATABASE_PATH: path.join(os.tmpdir(), `p2i-e2e-${process.pid}.db`),
      },
      timeout: 60_000,
    },
    {
      // Production build: deterministic readiness (`next dev` can open the port,
      // then exit once to print an upgrade reminder, which races the tests).
      command: "(npm run build || npm run build) && npm run start",
      url: "http://localhost:3000",
      reuseExistingServer: !process.env.CI,
      timeout: 300_000,
    },
  ],
});
