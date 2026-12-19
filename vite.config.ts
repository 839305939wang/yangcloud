import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
export default defineConfig({ root: path.resolve(__dirname, 'web'), plugins: [react()], server: { port: 4310, host: '127.0.0.1', proxy: { '/api': 'http://127.0.0.1:4310' } }, build: { outDir: path.resolve(__dirname, 'web/dist'), emptyOutDir: true } });
