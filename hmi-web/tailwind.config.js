/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', '"Cascadia Code"', 'Consolas', 'monospace'],
      },
      colors: {
        lumi: {
          emerald: '#00B86B',
          mint: '#10B981',
          amber: '#F59E0B',
          sky: '#38BDF8',
          orange: '#FB923C',
          coral: '#EF4444',
          darkBg: '#0B1117',
          darkSurface: '#111827',
          darkCard: '#1A222D',
          darkCardHover: '#202A37',
        },
      },
      boxShadow: {
        'glow-emerald': '0 0 28px -6px rgba(0, 184, 107, 0.45)',
        'glow-amber': '0 0 32px -6px rgba(245, 158, 11, 0.42), inset 0 1px 0 0 rgba(251, 191, 36, 0.25)',
        'glow-sky': '0 0 32px -6px rgba(56, 189, 248, 0.40), inset 0 1px 0 0 rgba(125, 211, 252, 0.22)',
        'glow-coral': '0 0 26px -6px rgba(239, 68, 68, 0.45)',
        'glow-orange': '0 0 26px -6px rgba(251, 146, 60, 0.45)',
      },
      borderRadius: {
        '2xl': '1.25rem',
      },
    },
  },
  plugins: [],
};
