import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string;
};

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        // The word catalog changes rarely and is large, so it is a file of its own
        manualChunks(id) {
          if (/[\\/]src[\\/]data[\\/](cefrWords|quizletWords|catalogUpdates|wordScenes|wordExtras)\.json/.test(id)) return 'catalog';
          if (/[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/.test(id)) return 'react';
        },
      },
    },
  },
  define: {
    __APP_VERSION__: JSON.stringify(process.env.VITE_APP_VERSION || pkg.version),
    __APP_BUILD__: JSON.stringify(process.env.VITE_APP_BUILD || 'local'),
  },
  server: {
    proxy: {
      '/api': 'http://localhost:8080',
    },
  },
});
