module.exports = {
  content: { relative: true, files: ['./index.html', './src/**/*.{js,jsx}'] },
  theme: {
    extend: {
      colors: {
        canvas: '#0b0e14', panel: '#121823', raised: '#192131', line: '#293448',
        ink: '#eef2f7', muted: '#a2aec2', accent: '#8ab7ff',
      },
    },
  },
};
