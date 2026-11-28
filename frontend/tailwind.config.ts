import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        // Light theme (intentional): near-white canvas, neutral ink, soft borders.
        background: "#fcfcfd",
        surface: {
          DEFAULT: "#ffffff",
          raised: "#f8fafc",
          hover: "#f4f4f5",
        },
        border: {
          DEFAULT: "#e5e5e5",
          strong: "#a3a3a3",
        },
        foreground: {
          DEFAULT: "#242424",
          muted: "#525252",
          subtle: "#737373",
        },
        accent: {
          DEFAULT: "#0e7490",
          muted: "rgba(14,116,144,0.08)",
        },
      },
      fontFamily: {
        sans: [
          "var(--font-inter)",
          "Inter",
          "ui-sans-serif",
          "system-ui",
          "sans-serif",
        ],
        mono: [
          "var(--font-mono)",
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "monospace",
        ],
      },
      letterSpacing: {
        editorial: "-0.045em",
      },
      boxShadow: {
        panel: "0 1px 2px rgba(30,41,59,0.06)",
      },
      keyframes: {
        "fade-in": {
          from: { opacity: "0", transform: "translateY(5px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
      },
      animation: {
        "fade-in": "fade-in 240ms ease-out both",
      },
    },
  },
  plugins: [],
};

export default config;