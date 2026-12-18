import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  // 相对路径便于 Electron 通过 file:// 加载生产构建
  base: './',
  plugins: [react(), tailwindcss()],
  server: {
    watch: {
      ignored: [
        '**/dist/**',
        '**/dist-electron/**',
        '**/release*/**',
        '**/.chronolens-data/**',
      ],
    },
  },
});
