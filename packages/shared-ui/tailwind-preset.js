/**
 * Vertex design tokens (docs/08-ux/UI_CONSOLIDATION.md). Shared by both product apps through `presets` in their
 * tailwind.config.js, so the palette lives in one place. Taken from the separately built Strata and FM UI
 * prototypes, which share one brand. Tailwind's default palette stays available; these names are added to it.
 */
/** @type {import('tailwindcss').Config} */
export default {
  theme: {
    extend: {
      colors: {
        // Screens written before the design system use Tailwind's slate neutrals (slate-900 buttons, slate-200
        // borders, slate-500/600 secondary text). Retinting slate to the brand's blue-grey neutrals puts every screen on
        // the same palette; slate-900 becomes the brand navy. Text shades keep >= 4.5:1 contrast on white.
        slate: {
          50: '#F4F8FC',
          100: '#EAF3F8',
          200: '#E2EAF2',
          300: '#CBD8E5',
          500: '#5E7189',
          600: '#4A5E78',
          700: '#334B68',
          800: '#1C3352',
          900: '#08294A',
        },
        navy: { DEFAULT: '#08294A', 900: '#061E38', 800: '#08294A', 700: '#0C3560', 600: '#0D4775' },
        teal: { DEFAULT: '#00B5A4', primary: '#00B5A4', dark: '#008F87', bright: '#27C6B8', light: '#68E0D6', pale: '#DDF5F4' },
        accent: { DEFAULT: '#1493B8', soft: '#B8E9F2' },
        brand: { DEFAULT: '#008F87', 50: '#DDF5F4', 100: '#B8E9F2', 500: '#00B5A4', 600: '#008F87', 700: '#0D4775' },
        success: { DEFAULT: '#00805C', light: '#E6F7F2', border: '#A3E8D2' },
        warning: { DEFAULT: '#A8650A', light: '#FDF4E7', border: '#F8D8A7' },
        error: { DEFAULT: '#C2382E', light: '#FDEFF0', border: '#F8A29D' },
        info: { DEFAULT: '#0F7594', light: '#EAF6F9', border: '#B8E3ED' },
        surface: { DEFAULT: '#EAF3F8', bg: '#F4F8FC', card: '#FFFFFF', line: '#E2EAF2' },
        heading: '#102747',
        body: '#334B68',
        muted: '#5E7189',
      },
      fontFamily: {
        sans: ['"Inter Variable"', 'Inter', 'system-ui', '-apple-system', '"Segoe UI"', 'Roboto', 'sans-serif'],
      },
      boxShadow: {
        'soft-sm': '0 1px 2px 0 rgba(8, 41, 74, 0.04)',
        soft: '0 1px 3px 0 rgba(8, 41, 74, 0.05), 0 1px 2px -1px rgba(8, 41, 74, 0.03)',
        'soft-md': '0 4px 6px -1px rgba(8, 41, 74, 0.06), 0 2px 4px -2px rgba(8, 41, 74, 0.04)',
        'soft-lg': '0 10px 15px -3px rgba(8, 41, 74, 0.07), 0 4px 6px -4px rgba(8, 41, 74, 0.04)',
      },
      borderRadius: { xl: '12px', '2xl': '16px' },
    },
  },
};
