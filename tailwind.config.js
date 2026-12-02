/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./public/**/*.html', './public/js/**/*.js'],
  theme: {
    extend: {
      colors: {
        maroon: {
          100: '#F6E3E5',
          800: '#4A0E17',
          900: '#2B070B',
          950: '#1A0407',
        },
        saffron: {
          50: '#FFF8EC',
          100: '#FFEDD2',
          200: '#FFDCA8',
          300: '#FFC774',
          400: '#FFB040',
          500: '#FF9800',
          600: '#F57C00',
          700: '#E65100',
          800: '#B53F00',
        },
        gold: {
          400: '#FFE082',
          500: '#D4AF37',
          600: '#B8860B',
        },
        cream: {
          50: '#FFFDF9',
          100: '#FBF6EE',
          200: '#F5EDE0',
          300: '#EBDCC9',
        },
      },
      fontFamily: {
        devanagariHeading: ['"Tiro Devanagari Hindi"', 'Georgia', 'serif'],
        devanagariBody: ['"Mukta"', '"Noto Sans Devanagari"', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
