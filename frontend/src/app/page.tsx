"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FlaskConical, Loader2, Sparkles } from "lucide-react";

import FileUpload, { cachePaper } from "@/components/FileUpload";
import type { PaperResponse } from "@/types/paper";

/* -------------------------------------------------------------------------- */
/*  Bundled demo sample                                                       */
/*  Matches the Universal Data Contract in spec.md so evaluators can test     */
/*  the reader + interactive simulation without a backend or a PDF.           */
/* -------------------------------------------------------------------------- */

export const DEMO_PAPER_ID = "demo-gradient-descent";

export const DEMO_PAPER: PaperResponse = {
  paper_id: DEMO_PAPER_ID,
  title: "Learning Rate Dynamics in Gradient Descent for Linear Regression",
  authors: ["A. Researcher", "B. Scientist"],
  abstract:
    "We study how the learning rate and gradient noise jointly determine convergence of batch gradient descent on a least-squares objective. We derive the stability threshold for the step size, characterize the convergence rate as a function of the Hessian spectrum, and show empirically that moderate noise slows but does not prevent convergence when the step size is below the threshold.",
  sections: [
    {
      section_name: "Introduction",
      summary:
        "Motivates why the step size is the most sensitive hyperparameter in gradient-based training of linear models.",
      grounded_text:
        "Gradient descent is the workhorse of modern optimization. Its behavior is governed chiefly by the learning rate α: too small and progress stalls, too large and the iterates diverge.",
      page_number: 1,
    },
    {
      section_name: "Problem Formulation",
      summary:
        "Defines the least-squares objective and the gradient used by each update.",
      grounded_text:
        "Given data (X, y), we minimize L(w) = (1/2n)‖Xw − y‖². The gradient is ∇L(w) = (1/n)Xᵀ(Xw − y), and the Hessian H = (1/n)XᵀX is constant.",
      page_number: 2,
    },
    {
      section_name: "Convergence Analysis",
      summary:
        "Shows convergence iff 0 < α < 2/λ_max(H), with rate governed by the condition number.",
      grounded_text:
        "With update w ← w − α∇L(w), the error contracts by a factor |1 − αλ| along each eigendirection of H. Convergence therefore requires 0 < α < 2/λ_max, and the optimal step is α* = 2/(λ_min + λ_max).",
      page_number: 4,
    },
    {
      section_name: "Experiments",
      summary:
        "Empirically verifies the stability threshold and the effect of additive gradient noise.",
      grounded_text:
        "We sweep α over three orders of magnitude and inject zero-mean Gaussian noise into the gradient. Loss decreases monotonically below the threshold; above it, loss grows geometrically.",
      page_number: 6,
    },
  ],
  methodology: {
    problem_formulation:
      "Minimize the mean-squared-error loss L(w) = (1/2n)‖Xw − y‖² over weights w using fixed-step gradient descent.",
    core_equation_or_rule: "w_{t+1} = w_t − α · ∇L(w_t) + ε_t,  with ε_t ~ N(0, σ²)",
    assumptions: [
      "The loss is convex and quadratic (constant Hessian).",
      "Step size α is fixed across iterations.",
      "Gradient noise is zero-mean, Gaussian, and independent across steps.",
    ],
  },
  interactive_config: {
    simulation_type: "parameter_sweep",
    title: "Learning Rate & Loss Exploration",
    description:
      "Adjust learning rate and noise to observe parameter convergence.",
    parameters: [
      {
        name: "learning_rate",
        label: "Learning Rate (α)",
        min: 0.001,
        max: 1.0,
        default: 0.05,
        step: 0.01,
      },
      {
        name: "noise",
        label: "Gradient Noise (σ)",
        min: 0,
        max: 1.0,
        default: 0.1,
        step: 0.05,
      },
    ],
  },
};

/* -------------------------------------------------------------------------- */
/*  Page                                                                      */
/* -------------------------------------------------------------------------- */

export default function HomePage() {
  const router = useRouter();
  const [loadingDemo, setLoadingDemo] = useState(false);

  const loadDemo = () => {
    if (loadingDemo) return;
    setLoadingDemo(true);
    // Hand the bundled sample to the reader page via the same cache the
    // upload flow uses, then navigate. No backend round-trip required.
    cachePaper(DEMO_PAPER);
    router.push(`/paper/${DEMO_PAPER_ID}`);
  };

  return (
    <main className="relative min-h-screen overflow-hidden bg-slate-950 text-slate-100">
      {/* Decorative scientific grid + glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage:
            "linear-gradient(to right, #94a3b8 1px, transparent 1px), linear-gradient(to bottom, #94a3b8 1px, transparent 1px)",
          backgroundSize: "44px 44px",
          maskImage:
            "radial-gradient(ellipse at center, black 30%, transparent 75%)",
          WebkitMaskImage:
            "radial-gradient(ellipse at center, black 30%, transparent 75%)",
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-[-12rem] h-[28rem] w-[44rem] -translate-x-1/2 rounded-full bg-cyan-500/10 blur-3xl"
      />

      <div className="relative mx-auto flex min-h-screen max-w-3xl flex-col items-center justify-center px-6 py-16 text-center">
        <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-slate-700 bg-slate-900/70 px-3 py-1 text-xs text-slate-400">
          <Sparkles className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
          Evidence-grounded · Interactive · Reproducible
        </div>

        <h1 className="bg-gradient-to-b from-white to-slate-400 bg-clip-text text-4xl font-semibold tracking-tight text-transparent sm:text-6xl">
          Paper2Interactive
        </h1>
        <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-400 sm:text-lg">
          Transform static research PDFs into evidence-grounded interactive
          simulations
        </p>

        <div className="mt-10 flex w-full justify-center">
          <FileUpload />
        </div>

        <div className="mt-2 flex w-full max-w-xl items-center gap-4 text-xs text-slate-600">
          <span className="h-px flex-1 bg-slate-800" />
          <span>or</span>
          <span className="h-px flex-1 bg-slate-800" />
        </div>

        <button
          type="button"
          onClick={loadDemo}
          disabled={loadingDemo}
          className="mt-5 inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900/70 px-4 py-2.5 text-sm font-medium text-slate-200 transition-colors hover:border-cyan-500/50 hover:bg-slate-900 hover:text-cyan-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loadingDemo ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <FlaskConical className="h-4 w-4 text-cyan-400" aria-hidden="true" />
          )}
          Demo Sample
        </button>
        <p className="mt-2 text-xs text-slate-500">
          Explore a pre-processed gradient-descent paper — no PDF needed.
        </p>
      </div>
    </main>
  );
}