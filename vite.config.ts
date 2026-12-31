import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
    build: {
      target: 'es2022',
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return;
            if (id.includes('react') || id.includes('react-dom')) return 'vendor-react';
            if (id.includes('pixi.js')) return 'vendor-pixi';
            if (id.includes('fabric')) return 'vendor-fabric';
            if (id.includes('livekit-client')) return 'vendor-livekit';
            if (id.includes('lottie-web')) return 'vendor-lottie';
            if (id.includes('hls.js')) return 'vendor-hls';
            if (id.includes('ably')) return 'vendor-ably';
            if (id.includes('@mediapipe')) return 'vendor-mediapipe';
          },
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
