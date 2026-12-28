/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: "class", 
  content: [
    "./src/**/*.{js,jsx,ts,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Cairo Variable", "Segoe UI", "Tahoma", "sans-serif"],
      },
    },
  },
  plugins: [],
}
