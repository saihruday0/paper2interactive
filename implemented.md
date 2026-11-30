# What was implemented, and how it differs from the plan

This compares what was built against the original feature list in `ROADMAP.md`. For each feature it says what you can now do, and where the result differs from, adds to, or narrows what was asked. Features are in build order. Features 1 to 12 are done; features 13 to 16 have not been started.

**Test status at the end of feature 9:** all backend, frontend and end-to-end tests pass (152, 141 and 10). Lint still reports two errors on the home page that predate this work.

---

## 1. Minimum 5-page check: done

**What you get.** A PDF with fewer than 5 pages is refused right at upload, before any reading or AI work, with a message like "This PDF has 2 pages; at least 5 are required." The upload screen shows that message and stays where it is. A PDF with exactly 5 pages is accepted.

**How it differs from the plan.** It matches the plan. The only things beyond it are small: the message uses the singular for a one-page PDF, and an invalid setting for the minimum quietly falls back to 5 instead of breaking uploads. The old 2-page sample paper became a "should be rejected" example, and a 4-page and an exactly-5-page sample were added, as the plan asked.

---

## 2. Chunked processing with saved progress: done

**What you get.** A paper is processed one section at a time, and each section's result is saved the moment it finishes. If something fails or the server restarts, processing picks up at the first unfinished section and never re-sends finished ones to the AI. Papers now survive a restart, which also fixed the old problem of a paper vanishing after a refresh. While a paper processes, the page shows each section's status (waiting, processing, done, failed) with a Retry button on failed sections.

**How it differs from the plan.**
- **Upload no longer returns the finished paper.** The plan said the upload response should stay compatible with the finished paper. In practice, upload now answers immediately with "accepted, here is the progress", and the finished paper is fetched afterwards (it answers "not ready yet" until processing completes). This was necessary to show live progress, and the reader page handles it for you.
- **Failures are stricter when an AI key is set.** With a key configured, a provider error marks that section as failed so you can retry it, rather than silently substituting placeholder text. With no key, the offline placeholder summaries are used, as before. The final overview step (title, abstract, method, interactive settings) still falls back to the offline version if the AI fails.
- **Interrupted work resumes by itself** when the server starts up. The plan only asked that re-running resumes.

---

## 3. Multiple paper upload and library: done

**What you get.** You can drop several PDFs at once. Each is checked and processed on its own, with its own progress and its own error, so one bad file never blocks the others. A library page lists every stored paper (title, authors, page count, status, date) with links to read it, and papers can be deleted after a confirmation. Everything persists across restarts.

**How it differs from the plan.**
- A single file still goes straight to the reader, as before. Two or more files form a batch: they stay on the upload page, show per-file results, and offer a link to the library.
- At most 3 uploads run at the same time, so a large batch doesn't overwhelm the server (not in the plan).
- The library keeps refreshing on its own while any paper is still processing, and deleting a paper that is mid-processing stops its work cleanly instead of bringing it back.

---

## 4. Source traceability: done

**What you get.** Claims in the summaries, the methodology (problem, equation, each assumption) and the interactive controls now carry a source: a page number and the exact sentence from the PDF. Clicking a source badge scrolls to that section and highlights the sentence. The wording and page shown always come from the PDF text, never from the AI, so a source can't be invented.

**How it differs from the plan.**
- The plan said sources that can't be matched should be "dropped or flagged". They are **flagged**: the claim stays, with a non-clickable "Unverified source" label, rather than disappearing.
- The AI only suggests a candidate sentence; the system finds it in the PDF and replaces it with the PDF's own wording. Matching tolerates the usual PDF noise (line-break hyphens, ligatures, curly quotes, extra spaces).
- Invented defaults (for example, a made-up "typical assumption" or a default slider) get **no** source at all, rather than a fake one.
- The data format was extended to carry sources, and the demo paper's quotes are checked to really appear in its text.

---

## 5. Pictorial and interactive models: done

**What you get.** The interactive panel now runs the paper's own kind of method on small made-up data, live as you move sliders, deterministically for a given random seed. Three kinds of model are supported: the original gradient-descent stand-in, a line-fitting (linear regression) model, and a classification (logistic) model with a decision boundary. Key concepts also get pictorial diagrams placed inside the matching section, each with a text description. The demo still states its assumptions and limitations and links the equation to its source.

**How it differs from the plan.**
- The model description coming from the AI is treated as **data only**. It is validated, and anything unsupported or invalid falls back to the original stand-in with a visible "Generic model" notice. Nothing the AI returns is ever executed, and a test checks that the model code never uses dynamic code evaluation.
- Sliders are tied to model inputs by an explicit "role" the AI assigns (learning rate, iterations, noise, and so on). The older name-guessing is kept only for papers stored before this existed.
- The plan said "at least two model types beyond the quadratic". Exactly two were added (line-fitting and classification). Adding more means extending a short, well-defined list.
- Diagrams are fixed kinds (loss landscape, fitted line, decision boundary) chosen and placed by the AI's description, rather than free-form drawings.

---

## 6. Understanding analytics: done

**What you get.** Before reading, an optional quiz tests what you already know. After reading, a second quiz and "explain it back" prompts check what you took in. The explain prompts accept free text and return a score plus feedback that points to a sentence in the paper. A dashboard shows your before-and-after scores and, per concept, whether you understood it or are still weak. Every attempt is saved, per paper.

**How it differs from the plan.**
- **One question bank, split in two.** The plan said about 5 questions before and about 5 after. A bank of up to 10 questions is made once per paper and split into two non-overlapping halves of about 5, with each concept's questions spread across both. That way the "after" quiz is not just the same questions repeated, and the two scores are comparable by concept.
- **Questions are created the first time you ask for the quiz**, not while the paper is processing, so processing is unchanged.
- **Every question is tied to a concept and to a source in the paper.** When the AI writes questions, any whose supporting sentence can't be found in the PDF are thrown away. With no AI key, fill-in-the-blank questions are built from the paper's own sentences.
- **The pre-reading quiz is skippable**, so it can never block reading (your call when we agreed the plan).
- **"Understood" means a score of at least 70%**, averaging the after-quiz and the explain-it-back result for that concept. A concept with neither is "untested". Only your latest attempt counts, and earlier attempts stay stored.
- **The offline grader is simple and predictable**: it looks at how many of the section's key terms your answer covers, and it tells you which ones you missed. It is not a real judge of understanding; the AI grader (when a key is set) is.
- **Dashboard design.** Mostly a table, as asked, plus one small before/after bar, which is the single comparison where a picture clearly helps.
- **The bundled demo paper has no quiz**, because it exists only in the browser and has nothing stored on the server.

---

## 7. Compare papers: done

**What you get.** In the library you tick two or more ready papers and open a comparison page. It shows the papers side by side with rows for problem, method, results and limitations. Each statement has a source badge and a "show quote" toggle. If a paper doesn't say something, the cell says "Not stated in paper" instead of guessing. The comparison works offline with the placeholder AI.

**How it differs from the plan.**
- **Capped at 4 papers.** The plan said "2 or more". Four keeps the columns readable.
- **Caching is per paper, not per comparison.** Each paper's four facts are worked out once and saved, so any combination of papers reuses them and a paper is never re-analysed.
- **Problem and method reuse what the reader already shows**, and are only included when they have a real source. The invented placeholder text some papers get is shown as "not stated" here.
- **Results and limitations are new.** With an AI key, the AI proposes them and the system verifies the supporting sentence in the PDF, dropping anything it can't find. With no key, they are picked by looking for typical wording ("however", "limitation", "future work", and similar). A paper with no such wording shows "Not stated in paper", which is the intended behaviour rather than a gap.
- The comparison link is shareable (the chosen papers are in the address).

---

## 8. Similar paper suggestions: done

**What you get.** Under the reader, a "Similar papers" list shows title, authors, year and a link, taken from Semantic Scholar's free recommendation service. If the service is down, rate-limited, or the paper can't be matched, the section shows one short sentence and the rest of the page is unaffected. No account or key is needed.

**How it differs from the plan.**
- **Strict matching.** The service is asked for the paper by title, and the result is only accepted if its title is nearly the same as yours (about 80% of the words match). Otherwise the paper counts as "not matched" and no recommendations are shown, so you never get suggestions for the wrong paper.
- **Only the paper's title ever leaves your machine**, not any of the PDF's content. Links open in a new tab.
- **Saved results.** Found and not-found results are kept for 7 days. Failures are kept for only 10 minutes, so a temporary outage recovers quickly without hammering the service on every page view.
- **An off switch was added** (not in the plan): setting one option turns the lookup off entirely, which is also used to keep automated tests offline.
- **No new software dependency**: it uses Python's built-in networking.
- The optional API key is supported, as asked, and is never shown or logged. The bundled demo paper shows no similar-papers section.
- Every test uses fake responses, and the test setup actively blocks real internet calls so a mistake would fail loudly.

---

## 9. Test report: done

**What you get.** A test report at the top level of the project that says what is tested in each layer (backend, frontend, end-to-end), how to run each suite or a single test, which sample PDFs are used and why, what is known to be untested, and the latest results with date and counts. The counts come from an actual run made while writing it, and the project's other guides link to it rather than repeating the numbers.

**How it differs from the plan.**
- **Writing it uncovered a real bug.** A clean end-to-end run showed that the production build of the app had been failing since feature 6 (the understanding page needed a small wrapper for the production build). Earlier runs hadn't noticed because they reused a development server that hides that kind of error. It was fixed as part of this feature, and the report notes this.
- **Only the latest run is recorded**, not a history of earlier counts; the project history already has that.
- **The report states honestly what is not covered**: no automatic checks on every change, real AI providers are never called in tests (by design), the Semantic Scholar service is only tested against fake responses, and only one browser is used. It also records that the code-style check still fails with 2 errors on the home page. That was reported rather than fixed, since it's unrelated to the report.
- The end-to-end notes warn that the test tool reuses any server already running on the usual ports, which is what hid the build bug.

---

## 10. Universal visual explanations: done

**What you get.** Each processed paper can carry diagrams that work for any subject: a pipeline, architecture block diagram, concept map, timeline or before/after comparison. The AI only describes them as plain data (boxes, arrows, labels, a supporting quote per box); the app checks the data and draws it. Every box has a source chip, and a quote that can't be found word for word in the PDF is shown as "Unverified source". If nothing fits, or the data fails the checks, the reader shows no diagram at all.

**How it differs from the plan.**
- **Without an API key** the only diagram is a pipeline of the paper's own section headings, titled "Paper outline (from section headings)" with a note that it is structure, not the paper's method. It appears only when real headings were found (at least three, not page chunks), and each box cites its section. No method steps are invented.
- **Papers uploaded before this feature get no diagram**; re-upload to get one. (Generating on first view was considered and not chosen.)
- **Clicking the boxes in the picture itself does nothing**; the source chips sit in a list under each diagram, which also works with a keyboard and screen reader.
- The demo paper has one hand-written sourced pipeline so it still works without a backend.
- Real AI output is tested only through a fake provider call; it has not been tried against a live key yet (the quality pass, feature 15, covers that).

---

## 11. Step-by-step animations: done

**What you get.** Pipeline and architecture diagrams can be walked one step at a time with Play, Pause, Previous, Next, Restart and a speed choice (0.5x, 1x, 2x). The current box and arrow are highlighted, a dot marks the arrow the data just travelled, and a caption names the step and shows the paper's own sentence with its source chip. Steps without a verified source say so. Each interactive model also has a "Watch it train" player: the fitted line, decision boundary or parameter curve moves iteration by iteration with a marker on the loss curve. The last frame is exactly the normal final result, and moving any slider returns to the final view.

**How it differs from the plan.**
- **Only pipelines and architectures animate.** Concept maps, timelines and before/after diagrams have no flow, so they stay static. The headings-only paper outline is deliberately not animated, so it can't look like a method pipeline.
- **Diagrams and models start static** and show the final state until you use a control, so nothing moves on its own.
- **Long runs are shown as at most 100 frames** (for example every second iteration of 200); the first and last iterations are always included.
- **Reduced motion:** with that system setting, Play and speed are disabled and there are no transitions; Previous and Next still work.
- Frontend only: the backend and the stored papers are unchanged.

---

## 12. The paper's own figures, tables and equations: done

**What you get.** Figures and tables from the PDF now appear in the reader, inside the section where they sit, as images with the paper's own caption and page number. The core equation is typeset with KaTeX. Under it is an equation explorer: hover, focus or click a symbol (in the equation or in the symbol list) to see what it means and a source chip to the sentence where the paper defines it. A symbol the paper does not define says "Not defined in the paper."

**How it differs from the plan.**
- **Figures need a caption.** A figure or table is only shown when a "Figure N." or "Table N:" caption sits right beside it, so page decoration and stray lines aren't mistaken for figures. The one exception is a large embedded image with no caption, which is shown without a label. Tables are shown as pictures of the table, not as editable data.
- **Papers uploaded before this feature have no figures or symbols**; re-upload to get them.
- **Symbols need real definitions.** Meanings come only from a sentence found word for word in the PDF (patterns like "a is the learning rate"). Without an API key that is the only source, so many symbols will read "not defined". The explorer only appears when the equation itself has a verified source in the paper.
- **Prose is not typeset as math.** If the extracted "equation" is really a sentence (common without an API key), it is shown as plain text, since typesetting a sentence as math would run the words together. Invalid LaTeX also falls back to plain text, and links or macros in LaTeX are rejected.
- Equation LaTeX from the AI is optional; without it, only formula-looking text is typeset.
- The new dependency is `katex` (plus its type definitions) in the frontend.

---

## 13. Ask the paper: done

**What you get.** A chat box under the reader. Ask a question and get a short answer plus source chips; clicking a chip highlights the exact sentence in the reader. If the paper does not answer, it says "Not in the paper." rather than guessing.

**How it differs from the plan.**
- Only the top 6 matching sentences are shown to the AI, so a question about something the keyword search cannot find is refused even if the paper covers it in other words.
- Without an API key the answer is simply the best 1-2 matching sentences, quoted.
- Questions are limited to 500 characters and the last 6 answered turns are sent as history. Not available on the demo paper (it has no backend).

---

## 14. Prerequisites and level switch: done

**What you get.** A Beginner / Student / Expert switch above the reader (remembered in the browser) that changes only the section summaries, and a "Before you read" concept map. Concepts the paper explains carry a source chip; anything else is labelled "General background" and never gets a source.

**How it differs from the plan.**
- Student is the existing summary, so old papers need nothing regenerated. Beginner and Expert are made on first use and cached.
- Without a key, Beginner is the first sentence of the section and Expert up to four sentences. The prerequisite map then only contains terms the paper itself defines ("X is ..."), and can be empty, in which case nothing is shown.
- Not available on the demo paper.

---

## 15. Quality pass: done except the evaluation report

**What you get.** Lint is clean. A GitHub Actions workflow runs all test suites. The demo paper now has a working quiz, explain-it-back and dashboard with no backend. `scripts/evaluate_papers.py` runs the real pipeline on PDFs you supply and writes `EVALUATION.md`.

**How it differs from the plan.**
- The workflow passed on GitHub on its first run (2026-11-30).
- **`EVALUATION.md` does not exist yet**: it needs a real API key and 3 PDFs of your choice. The script refuses to run on the mock.
- The demo quiz is graded in the browser with the same keyword method as the offline backend grader; its results last for the browser tab.

---

## 16. Bulk select and delete in the library: done

**What you get.** In the library you can tick any papers (or Select all) and press "Delete selected (N)"; one confirmation shows the count, then they are removed together.

**How it differs from before.**
- Selection is no longer limited to 4 ready papers. That limit now applies only to the Compare button, which still needs 2 to 4 ready papers.
- If the request fails, nothing is removed and your selection is kept so you can retry.
- At most 100 papers per request.

---

## 17. Local model mode: not implemented

Nothing has been started. The plan (a locally run Ollama model split into small single-purpose agents for sections, visuals, verification and quizzes, within an 8 GB graphics-card budget) is unchanged, and it remains last in the build order. Several earlier features were built with it in mind: every AI call goes through a small number of replaceable steps, each with an offline fallback and source checking, which should make adding a local provider mostly a matter of plugging in.
