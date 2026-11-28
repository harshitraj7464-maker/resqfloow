/** @type {import("tailwindcss").Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Re-centred on the new logo blue (#1570ef) so every existing blue-* class matches the brand
        blue: {
          50: "#eff6ff", 100: "#dbeafe", 200: "#bfdcff", 300: "#8fc3ff", 400: "#5aa8ff",
          500: "#2b87f5", 600: "#1570ef", 700: "#0f5bd0", 800: "#1248a3", 900: "#133c7e", 950: "#0b2550",
        },
      },
      fontFamily: { sans: ["Inter", "system-ui", "Segoe UI", "sans-serif"] },
    },
  },
  plugins: [],
};
