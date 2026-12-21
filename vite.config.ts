import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
const pkg = JSON.parse(readFileSync(path.resolve(__dirname, 'package.json'), 'utf8')) as { version: string };
export default defineConfig({ root: path.resolve(__dirname, 'web'), plugins: [react()], define: { __APP_VERSION__: JSON.stringify(pkg.version) }, server: { port: 4310, host: '127.0.0.1', proxy: { '/api': 'http://127.0.0.1:4310' } }, build: { outDir: path.resolve(__dirname, 'web/dist'), emptyOutDir: true } });
