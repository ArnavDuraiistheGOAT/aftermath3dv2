import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        void: "#060913",
        panel: "#0B0F19",
        cyan: { DEFAULT: "#06B6D4", glow: "#22D3EE" },
        amber: { DEFAULT: "#F59E0B" },
        crimson: { DEFAULT: "#EF4444" },
      },
      boxShadow: {
        cyanGlow: "0 0 50px rgba(6,182,212,0.2)",
        crimsonGlow: "0 0 50px rgba(239,68,68,0.25)",
      },
      fontFamily: { mono: ["ui-monospace", "SFMono-Regular", "Menlo", "monospace"] },
      keyframes: {
        ticker: { "0%": { transform: "translateX(0)" }, "100%": { transform: "translateX(-50%)" } },
        pulseDot: { "0%,100%": { opacity: "1" }, "50%": { opacity: "0.3" } },
      },
      animation: { ticker: "ticker 40s linear infinite", pulseDot: "pulseDot 1.4s ease-in-out infinite" },
    },
  },
  plugins: [],
};
export default config;
