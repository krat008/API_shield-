/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        aluminum: '#E4E5E7',
        matte: '#F2F3F5',
        carbon: '#111111',
        safety: '#FF4D00',
        cobalt: '#0047AB',
        muted: '#6B6B6B',
        neutralLine: '#D1D3D6',
        ok: '#287A4B',
        warn: '#D99000',
      },
      fontFamily: {
        sans: ['"Space Grotesk"', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      borderRadius: {
        none: '0px',
        xs: '2px',
      },
      boxShadow: {
        hard: '2px 2px 0px #111111',
        'hard-sm': '1px 1px 0px #111111',
      },
    },
  },
  plugins: [],
}
