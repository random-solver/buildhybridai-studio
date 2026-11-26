import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const isExtension = mode === 'extension';
  return {
    plugins: [react()],
    base: isExtension ? './' : '/buildhybridai-studio/',
    build: {
      outDir: isExtension ? 'dist-extension' : 'dist',
      emptyOutDir: true,
      sourcemap: false,
    },
  };
});
