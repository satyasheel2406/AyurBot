import type { Config } from "tailwindcss";
export default { content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"], theme: { extend: { colors: { brand: { 50: "#f0f7f1", 600: "#2f7d46", 700: "#256338" } } } }, plugins: [] } satisfies Config;
