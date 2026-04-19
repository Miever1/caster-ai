/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          'Inter',
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          'Segoe UI',
          'Roboto',
          'sans-serif',
        ],
      },
      colors: {
        ink: {
          950: '#05060a',
          900: '#0a0b12',
          850: '#0e1018',
          800: '#12141d',
          700: '#1a1d29',
          600: '#262a38',
        },
        brand: {
          400: '#8b9cff',
          500: '#6a7dff',
          600: '#4f63f5',
        },
        accent: {
          400: '#22e3c4',
          500: '#10d4b2',
        },
        hot: {
          400: '#ff7a59',
          500: '#ff5a36',
        },
      },
      boxShadow: {
        glow: '0 0 0 1px rgba(138,156,255,0.15), 0 20px 60px -20px rgba(79,99,245,0.35)',
        card: '0 10px 30px -12px rgba(0,0,0,0.6)',
        peak: '0 0 0 1px rgba(255,122,89,0.35), 0 0 60px rgba(255,122,89,0.35)',
      },
      animation: {
        'pulse-slow': 'pulse 3s ease-in-out infinite',
        shimmer: 'shimmer 2.5s linear infinite',
      },
      keyframes: {
        shimmer: {
          '0%': { backgroundPosition: '-400px 0' },
          '100%': { backgroundPosition: '400px 0' },
        },
      },
    },
  },
  plugins: [],
};
