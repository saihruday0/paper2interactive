"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, FlaskConical, Loader2, Microscope, Sparkles } from "lucide-react";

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
    cachePaper(DEMO_PAPER);
    router.push(`/paper/${DEMO_PAPER_ID}`);
  };

  return (
    <main className="relative min-h-screen overflow-x-clip bg-[#fcfcfd] text-neutral-900"
      style={{ backgroundImage: "radial-gradient(ellipse 68% 410px at 1% 0%, rgba(251,146,60,0.25), transparent 76%), radial-gradient(ellipse 65% 420px at 100% 0%, rgba(56,189,248,0.25), transparent 76%), linear-gradient(180deg, transparent 0%, #fcfcfd 570px)" }}>
      <div className="relative z-10 mx-auto max-w-[1440px] px-4 pb-8 sm:px-7 lg:px-10">
        <header className="sticky top-3 z-50 mx-auto mt-3 flex h-[52px] items-center justify-between rounded-full border-b border-neutral-200/60 bg-white/70 px-4 backdrop-blur-md sm:px-6">
          <a href="/" className="flex shrink-0 items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-neutral-900 text-white">
              <Microscope size={15} strokeWidth={1.8} />
            </span>
            <span className="text-[14px] font-semibold tracking-[-0.055em]">
              paper<span className="text-neutral-400">/</span>interactive
            </span>
          </a>

          <nav className="hidden items-center gap-7 text-[11px] text-neutral-700 md:flex">
            <a href="#workspace" className="transition-colors hover:text-black">Workspace</a>
            <a href="#examples" className="transition-colors hover:text-black">Examples</a>
            <a href="#workflow" className="transition-colors hover:text-black">How it works</a>
          </nav>

          <a href="#workspace" className="transition-all duration-150 active:translate-y-px inline-flex h-[32px] shrink-0 items-center gap-2 rounded-full border border-neutral-900/15 bg-white/80 px-4 text-[10px] font-medium text-neutral-900 hover:border-neutral-900/40 hover:bg-white">
            Get started <ArrowRight size={12} />
          </a>
        </header>

        <section className="mx-auto flex max-w-[850px] flex-col items-center pt-28 text-center sm:pt-32">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/80 bg-white/60 px-3 py-1.5 text-[10px] text-neutral-600 shadow-sm backdrop-blur-sm">
            <Sparkles size={12} className="text-neutral-800" aria-hidden="true" />
            Research papers, reimagined
          </div>

          <h1 className="max-w-[720px] font-serif text-[43px] font-bold leading-[1.04] tracking-[-0.055em] text-neutral-900 sm:text-[60px] lg:text-[68px]">
            Papers were never meant to stay static.
          </h1>
          <p className="mt-5 max-w-[480px] text-[13px] leading-6 text-neutral-600 sm:text-[14px]">
            Turn research papers into interactive explanations, visual breakdowns, and simulations. Go beyond reading and explore how the ideas actually work.
          </p>
        </section>

        <section id="workspace" className="mx-auto mt-9 w-full max-w-[700px] scroll-mt-32 sm:mt-12">
          <div className="mb-3 flex items-center justify-between px-1">
            <span className="text-[10px] font-medium text-neutral-700">Your workspace</span>
            <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-neutral-500">PDF · Research studio</span>
          </div>
          <FileUpload />
          <div className="mt-5 flex w-full items-center gap-4 text-[10px] text-neutral-400">
            <span className="h-px flex-1 bg-neutral-200" />
            <span>or explore a sample</span>
            <span className="h-px flex-1 bg-neutral-200" />
          </div>
          <div className="mt-4 flex justify-center">
            <button type="button" onClick={loadDemo} disabled={loadingDemo} className="transition-all duration-150 active:translate-y-px inline-flex items-center gap-2 rounded-full border border-neutral-200 bg-white/80 px-4 py-2.5 text-[11px] font-medium text-neutral-700 shadow-sm hover:border-neutral-400 hover:bg-white hover:text-neutral-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:cursor-not-allowed disabled:opacity-60">
              {loadingDemo ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <FlaskConical className="h-4 w-4" aria-hidden="true" />}
              Try the gradient descent paper
              {!loadingDemo && <ArrowRight size={12} />}
            </button>
          </div>
          <p className="mt-2 text-center text-[10px] text-neutral-500">Explore a pre-processed example — no PDF needed.</p>
        </section>

        <section id="examples" className="mx-auto mt-[88px] max-w-[1000px] scroll-mt-32 sm:mt-[110px]">
          <div className="mb-5 flex items-end justify-between gap-4">
            <div>
              <p className="mb-2 font-mono text-[9px] uppercase tracking-[0.16em] text-neutral-500">Explore the possibilities</p>
              <h2 className="font-serif text-[27px] font-bold tracking-[-0.045em] text-neutral-900 sm:text-[32px]">Research, made tangible.</h2>
            </div>
            <span className="hidden pb-1 text-[10px] text-neutral-500 sm:block">A different way to understand complex ideas</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              { number: '01', category: 'OPTIMIZATION', title: 'Gradient descent', description: 'Explore learning rates and convergence.', icon: <FlaskConical size={13} /> },
              { number: '02', category: 'METHODOLOGY', title: 'Research breakdown', description: 'Navigate the structure of a research paper.', icon: <Microscope size={13} /> },
              { number: '03', category: 'SIMULATION', title: 'Parameter exploration', description: 'Investigate how model parameters affect outcomes.', icon: <Sparkles size={13} /> },
            ].map((example) => (
              <button key={example.number} type="button" onClick={loadDemo} disabled={loadingDemo} className="transition-all duration-150 active:translate-y-px group min-w-0 rounded-2xl border border-white/80 bg-white/65 p-4 text-left shadow-[0_2px_12px_rgba(0,0,0,0.025)] backdrop-blur-md hover:border-neutral-300 hover:bg-white disabled:opacity-50 sm:p-5">
                <div className="mb-6 flex items-center justify-between">
                  <span className="font-mono text-[9px] tracking-[0.12em] text-neutral-500">{example.category}</span>
                  <span className="flex h-7 w-7 items-center justify-center rounded-full border border-neutral-200 bg-white/80 text-neutral-500 group-hover:border-neutral-400 group-hover:text-neutral-900">{example.icon}</span>
                </div>
                <h3 className="text-[14px] font-semibold tracking-[-0.025em] text-neutral-800">{example.title}</h3>
                <p className="mt-2 min-h-[36px] text-[11px] leading-[1.7] text-neutral-500">{example.description}</p>
                <div className="mt-4 flex items-center justify-between border-t border-neutral-200/80 pt-3">
                  <span className="font-mono text-[9px] text-neutral-400">{example.number} / 03</span>
                  <span className="flex items-center gap-1.5 text-[10px] font-medium text-neutral-600 group-hover:text-black">Explore <ArrowRight size={11} /></span>
                </div>
              </button>
            ))}
          </div>
        </section>

        <section id="workflow" className="mx-auto mt-20 max-w-[1000px] scroll-mt-32 border-t border-neutral-900/10 py-9 sm:mt-24 sm:py-12">
          <div className="grid gap-8 sm:grid-cols-[0.8fr_1.2fr] sm:gap-12">
            <div>
              <p className="mb-3 font-mono text-[9px] uppercase tracking-[0.16em] text-neutral-500">A simpler workflow</p>
              <h2 className="max-w-[310px] font-serif text-[29px] font-bold leading-tight tracking-[-0.045em]">From paper to understanding.</h2>
              <p className="mt-3 max-w-[310px] text-[12px] leading-6 text-neutral-500">Keep the research at the center. Use visual exploration to complement the original source.</p>
            </div>
            <div className="divide-y divide-neutral-900/10 border-y border-neutral-900/10">
              {[
                { number: '01', title: 'Upload your PDF', description: 'Start with a research paper you want to understand.' },
                { number: '02', title: 'Navigate the concepts', description: "Explore the paper's sections, methodology, and equations." },
                { number: '03', title: 'Explore interactively', description: 'Use supported visualizations and simulations to investigate the ideas.' },
              ].map((step) => (
                <div key={step.number} className="grid grid-cols-[36px_1fr] gap-3 py-5 sm:grid-cols-[48px_1fr] sm:gap-4">
                  <span className="pt-0.5 font-mono text-[10px] text-neutral-400">{step.number}</span>
                  <div><h3 className="text-[12px] font-semibold text-neutral-800">{step.title}</h3><p className="mt-1.5 text-[11px] leading-5 text-neutral-500">{step.description}</p></div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <footer className="mt-3 flex flex-col justify-between gap-3 border-t border-neutral-900/10 py-5 text-[10px] text-neutral-500 sm:flex-row sm:items-center">
          <a href="/" className="font-semibold tracking-[-0.035em] text-neutral-800">paper/interactive</a>
          <span>Made for curious minds and research-driven work.</span>
          <a href="#workspace" className="transition-colors hover:text-neutral-900">Back to workspace ↑</a>
        </footer>
      </div>
    </main>
  );
}
