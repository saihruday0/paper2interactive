import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        // Surfaces
        background: "#09090b",
        surface: {
          DEFAULT: "#18181b",
          raised: "#1f1f23",
          hover: "#232328",
        },
        // Borders
        border: {
          DEFAULT: "#27272a",
          strong: "#3f3f46",
        },
        // Text
        foreground: {
          DEFAULT: "#fafafa",
          muted: "#a1a1aa",
          subtle: "#71717a",
        },
        // Accents
        accent: {
          cyan: {
            DEFAULT: "#06b6d4",
            light: "#22d3ee",
            dark: "#0891b2",
            muted: "rgba(6, 182, 212, 0.12)",
          },
          indigo: {
            DEFAULT: "#6366f1",
            light: "#818cf8",
            dark: "#4f46e5",
            muted: "rgba(99, 102, 241, 0.12)",
          },
        },
      },
      fontFamily: {
        sans: [
          "var(--font-inter)",
          "ui-sans-serif",
          "system-ui",
          "-apple-system",
          "Segoe UI",
          "Roboto",
          "Helvetica Neue",
          "Arial",
          "sans-serif",
        ],
        mono: [
          "var(--font-mono)",
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "Consolas",
          "monospace",
        ],
      },
      boxShadow: {
        "glow-cyan": "0 0 0 1px rgba(6, 182, 212, 0.35), 0 0 24px rgba(6, 182, 212, 0.12)",
        "glow-indigo": "0 0 0 1px rgba(99, 102, 241, 0.35), 0 0 24px rgba(99, 102, 241, 0.12)",
      },
      backgroundImage: {
        "accent-gradient": "linear-gradient(135deg, #06b6d4 0%, #6366f1 100%)",
      },
      keyframes: {
        "fade-in": {
          "0%": { opacity: "0", transform: "translateY(4px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
      },
      animation: {
        "fade-in": "fade-in 0.25s ease-out both",
      },
    },
  },
  plugins: [],
};

export default config;