import type { Config } from "tailwindcss";
export default {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: { ink: "#1D2340", sub: "#4B5268", brand: "#F2542D", good: "#0E9F6E", bad: "#D7263D", warn: "#F4A259", lav: "#EEF0FA" },
      fontFamily: { sans: ["Inter", "ui-sans-serif", "system-ui", "Segoe UI", "Roboto", "Arial"] },
    },
  },
  plugins: [],
} satisfies Config;
