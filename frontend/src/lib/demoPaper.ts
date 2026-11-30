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
      source: {
        page_number: 1,
        quote:
          "Its behavior is governed chiefly by the learning rate α: too small and progress stalls, too large and the iterates diverge.",
        section_index: 0,
        verified: true,
      },
    },
    {
      section_name: "Problem Formulation",
      summary:
        "Defines the least-squares objective and the gradient used by each update.",
      grounded_text:
        "Given data (X, y), we minimize L(w) = (1/2n)‖Xw − y‖². The gradient is ∇L(w) = (1/n)Xᵀ(Xw − y), and the Hessian H = (1/n)XᵀX is constant.",
      page_number: 2,
      source: {
        page_number: 2,
        quote: "Given data (X, y), we minimize L(w) = (1/2n)‖Xw − y‖².",
        section_index: 1,
        verified: true,
      },
    },
    {
      section_name: "Convergence Analysis",
      summary:
        "Shows convergence iff 0 < α < 2/λ_max(H), with rate governed by the condition number.",
      grounded_text:
        "With update w ← w − α∇L(w), the error contracts by a factor |1 − αλ| along each eigendirection of H. Convergence therefore requires 0 < α < 2/λ_max, and the optimal step is α* = 2/(λ_min + λ_max).",
      page_number: 4,
      source: {
        page_number: 4,
        quote: "Convergence therefore requires 0 < α < 2/λ_max",
        section_index: 2,
        verified: true,
      },
    },
    {
      section_name: "Experiments",
      summary:
        "Empirically verifies the stability threshold and the effect of additive gradient noise.",
      grounded_text:
        "We sweep α over three orders of magnitude and inject zero-mean Gaussian noise into the gradient. Loss decreases monotonically below the threshold; above it, loss grows geometrically.",
      page_number: 6,
      source: {
        page_number: 6,
        quote:
          "Loss decreases monotonically below the threshold; above it, loss grows geometrically.",
        section_index: 3,
        verified: true,
      },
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
    problem_source: {
      page_number: 2,
      quote: "Given data (X, y), we minimize L(w) = (1/2n)‖Xw − y‖².",
      section_index: 1,
      verified: true,
    },
    equation_source: {
      page_number: 4,
      quote: "With update w ← w − α∇L(w), the error contracts by a factor |1 − αλ|",
      section_index: 2,
      verified: true,
    },
    equation_latex: String.raw`w_{t+1} = w_t - \alpha \, \nabla L(w_t) + \varepsilon_t, \quad \varepsilon_t \sim \mathcal{N}(0, \sigma^2)`,
    // Only alpha is defined by a sentence in the demo text; the rest are shown as undefined.
    symbols: [
      {
        symbol: "w",
      },
      {
        symbol: "α",
        meaning: "the learning rate",
        source: {
          page_number: 1,
          quote:
            "Its behavior is governed chiefly by the learning rate α: too small and progress stalls, too large and the iterates diverge.",
          section_index: 0,
          verified: true,
        },
      },
      { symbol: "ε" },
      { symbol: "σ" },
    ],
    assumption_sources: [
      {
        page_number: 2,
        quote: "the Hessian H = (1/n)XᵀX is constant",
        section_index: 1,
        verified: true,
      },
      null,
      {
        page_number: 6,
        quote: "inject zero-mean Gaussian noise into the gradient",
        section_index: 3,
        verified: true,
      },
    ],
  },
  visuals: [
    {
      kind: "pipeline",
      title: "One gradient-descent step",
      caption: "The update loop the paper analyses, one step at a time.",
      alt_text:
        "Flow from the least-squares objective, to its gradient, to the weight update, to the loss check.",
      section_index: 2,
      origin: "llm",
      nodes: [
        {
          id: "loss",
          label: "Least-squares loss",
          source: {
            page_number: 2,
            quote: "Given data (X, y), we minimize L(w) = (1/2n)‖Xw − y‖².",
            section_index: 1,
            verified: true,
          },
        },
        {
          id: "grad",
          label: "Compute gradient",
          source: {
            page_number: 2,
            quote: "The gradient is ∇L(w) = (1/n)Xᵀ(Xw − y)",
            section_index: 1,
            verified: true,
          },
        },
        {
          id: "update",
          label: "Update weights",
          source: {
            page_number: 4,
            quote: "With update w ← w − α∇L(w)",
            section_index: 2,
            verified: true,
          },
        },
        {
          id: "check",
          label: "Loss shrinks if α is small enough",
          source: {
            page_number: 6,
            quote: "Loss decreases monotonically below the threshold",
            section_index: 3,
            verified: true,
          },
        },
      ],
      edges: [
        { from_id: "loss", to_id: "grad" },
        { from_id: "grad", to_id: "update" },
        { from_id: "update", to_id: "check" },
      ],
    },
  ],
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
        role: "learning_rate",
        source: {
          page_number: 4,
          quote: "Convergence therefore requires 0 < α < 2/λ_max",
          section_index: 2,
          verified: true,
        },
      },
      {
        name: "noise",
        label: "Gradient Noise (σ)",
        min: 0,
        max: 1.0,
        default: 0.1,
        step: 0.05,
        role: "noise",
        source: {
          page_number: 6,
          quote: "inject zero-mean Gaussian noise into the gradient",
          section_index: 3,
          verified: false,
        },
      },
    ],
    model_spec: {
      model_type: "quadratic_gd",
      equation_text: "w_{t+1} = w_t − α · ∇L(w_t) + ε_t,  with ε_t ~ N(0, σ²)",
      data: {
        n_points: 60,
        noise: 0.5,
        seed: 42,
        true_slope: 2,
        true_intercept: 1,
        separation: 2,
      },
      assumptions: [],
      limitations: [],
      source: {
        page_number: 4,
        quote: "With update w ← w − α∇L(w), the error contracts by a factor |1 − αλ|",
        section_index: 2,
        verified: true,
      },
      diagrams: [
        {
          kind: "loss_landscape",
          section_index: 2,
          caption:
            "Gradient descent on a one-dimensional loss: each step moves downhill, and a step that is too large overshoots the minimum.",
          alt_text:
            "A bowl-shaped loss curve with arrows stepping toward the minimum at the bottom.",
        },
      ],
    },
  },
};
