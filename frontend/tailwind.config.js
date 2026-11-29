/** @type {import('tailwindcss').Config} */

const navy = {
  50: "#eef4fc",
  100: "#dce8fb",
  200: "#bfd4f4",
  300: "#93b5eb",
  400: "#5f8ede",
  500: "#3769c4",
  600: "#244f9e",
  700: "#1c3e7e",
  800: "#16325b",
  900: "#102542",
  950: "#0b1a33",
};

export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"IBM Plex Sans"', "ui-sans-serif", "system-ui", "-apple-system", '"Segoe UI"', "Roboto", "sans-serif"],
        serif: ['"Source Serif 4"', "Georgia", "Cambria", '"Times New Roman"', "serif"],
        mono: ['"IBM Plex Mono"', "ui-monospace", "SFMono-Regular", "Consolas", "monospace"],
      },
      colors: {
        blue: navy,
        indigo: navy,
        navy,
        primary: navy,
        gold: {
          300: "#f1d27a",
          400: "#e3b94a",
          500: "#c99a2e",
          600: "#a87d1f",
        },
      },
      boxShadow: {
        card: "0 1px 3px 0 rgb(15 23 42 / 0.05), 0 1px 2px -1px rgb(15 23 42 / 0.04)",
      },
    },
  },
  plugins: [],
};
