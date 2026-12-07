/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/**/*.{js,jsx,ts,tsx}",
    "!./src/**/*-old.tsx",
    "!./src/**/*.test.{js,ts,tsx}",
    "!./src/examples/**",
  ],
  theme: {
    extend: {
      colors: {
        slate: { 50: 'var(--portal-slate-50)', 100: 'var(--portal-slate-100)', 200: 'var(--portal-slate-200)', 400: '#657182', 500: 'var(--portal-slate-500)', 900: 'var(--portal-slate-950)', 950: 'var(--portal-slate-950)' },
      },
      borderRadius: { DEFAULT: 'var(--portal-radius-control)', sm: 'var(--portal-radius-control)' },
      animation: {
        'slide-in-right': 'slide-in-right 0.3s ease-out',
      },
      keyframes: {
        'slide-in-right': {
          'from': {
            transform: 'translateX(100%)',
            opacity: '0',
          },
          'to': {
            transform: 'translateX(0)',
            opacity: '1',
          },
        },
      },
    },
  },
  plugins: [],
}
