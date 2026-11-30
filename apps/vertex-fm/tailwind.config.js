/** @type {import('tailwindcss').Config} */
import vertexPreset from '../../packages/shared-ui/tailwind-preset.js';

export default {
  presets: [vertexPreset],
  content: ['./index.html', './src/**/*.{ts,tsx}', '../../packages/shared-ui/src/**/*.{ts,tsx}', '../../packages/web-platform/src/**/*.{ts,tsx}'],
  theme: { extend: {} },
  plugins: [],
};
