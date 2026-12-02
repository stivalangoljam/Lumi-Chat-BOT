/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        display: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        sans: ['"DM Sans"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      colors: {
        canvas: '#F4F5F7',
        ink: '#18181B',
        violetAccent: '#8B5CF6',
        pinkAccent: '#EC4899',
        coralAccent: '#F97316',
      },
      boxShadow: {
        card: '0 4px 16px rgba(15, 23, 42, 0.04)',
        cardHover: '0 8px 24px rgba(15, 23, 42, 0.08)',
        composer: '0 10px 30px rgba(15, 23, 42, 0.08)',
      },
      borderRadius: {
        card: '24px',
        bubble: '18px',
      },
    },
  },
  plugins: [],
};