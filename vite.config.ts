import { svelte } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative base so assets resolve under a GitHub Pages project subpath
  // (https://<user>.github.io/<repo>/) as well as a user/custom-domain root.
  // Safe here: single-entry SPA with no client-side routing.
  base: './',
  plugins: [svelte(), tailwindcss()],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    passWithNoTests: true,
  },
});
