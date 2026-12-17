/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: 'var(--color-ink)',
        surface: 'var(--color-surface)',
        line: 'var(--color-line)',
        bone: 'var(--color-bone)',
        muted: 'var(--color-muted)',
        amber: 'var(--color-amber)',
        teal: 'var(--color-teal)',
        violet: 'var(--color-violet)',
        coral: 'var(--color-coral)',
      },
      fontFamily: {
        display: ['"Fraunces"', 'Georgia', 'serif'],
        sans: ['"Inter"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
    },
  },
  plugins: [],
};
