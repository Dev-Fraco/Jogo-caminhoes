import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { singleFile } from './single-file';

export default defineConfig({ base: './', plugins: [react(), singleFile()] });
