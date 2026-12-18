/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: {
          DEFAULT: '#121317',
          secondary: '#45474D',
          muted: '#686B73',
        },
        surface: {
          DEFAULT: '#FFFFFF',
          subtle: '#F8F9FA',
          muted: '#F1F3F5',
        },
        line: '#E5E7EB',
        accent: {
          DEFAULT: '#0D7490',
          soft: '#ECF7F9',
          border: '#BCE3EA',
        },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', '"Google Sans Flex"', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', '"Google Sans Code"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      letterSpacing: {
        display: '-0.028em',
        heading: '-0.02em',
      },
    },
  },
  plugins: [],
};
