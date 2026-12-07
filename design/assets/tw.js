tailwind.config = {
  theme: {
    extend: {
      colors: {
        forest: { 950: '#072319', 900: '#0C3325', 800: '#12452F', 700: '#1B5A40' },
        leaf: { 500: '#4C9A6A', 200: '#D8EADF' },
        gold: { 600: '#A9782C', 500: '#C8943F', 100: '#F3E7CF' },
        cream: '#F7F3EA', paper: '#FFFDF8', sand: '#EDE6D6', ink: '#16231C',
        muted: '#5E6C63', line: '#DCD4C4', danger: '#B4442E', warn: '#B7791F', info: '#2C6E9B'
      },
      fontFamily: {
        display: ['Fraunces', 'Georgia', 'serif'],
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif']
      },
      boxShadow: {
        soft: '0 1px 2px rgba(7,35,25,.05), 0 12px 32px -16px rgba(7,35,25,.18)',
        lift: '0 2px 4px rgba(7,35,25,.06), 0 20px 44px -20px rgba(7,35,25,.28)'
      }
    }
  }
};
