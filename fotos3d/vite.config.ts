import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { singleFile } from '../motor/single-file';

export default defineConfig({ base: './', plugins: [react(), singleFile()], server: { fs: { allow: ['..'] } } });
