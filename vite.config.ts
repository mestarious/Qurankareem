import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// NOTE: Regenerated during recovery (original predated the saved transcripts).
// Matches the deps declared in package.json: Vite 6 + React 19 + Tailwind v4.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: true,
    port: Number(process.env.PORT) || 5173,
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      output: {
        // Split big, rarely-changing dependencies into their own chunks so the
        // first paint doesn't parse them and they cache independently.
        manualChunks: {
          react: ['react', 'react-dom'],
          adhan: ['adhan'],
        },
      },
    },
  },
});
