import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
plugins: [react(), tailwindcss()],

  // EXP04_CHUNKS_V1
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'vendor-react',
              test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
              priority: 30,
            },
            {
              name: 'vendor-supabase',
              test: /node_modules[\\/]@supabase[\\/]/,
              priority: 30,
            },
            {
              name: 'vendor-pdf',
              test: /node_modules[\\/]pdfjs-dist[\\/]/,
              priority: 30,
            },
            {
              name: 'vendor-docx',
              test: /node_modules[\\/]mammoth[\\/]/,
              priority: 30,
            },
            {
              name: 'vendor-ocr',
              test: /node_modules[\\/]tesseract\.js[\\/]/,
              priority: 30,
            },
            {
              name: 'vendor-markdown',
              test: /node_modules[\\/](react-markdown|remark-[^\\/]+|rehype-[^\\/]+|micromark[^\\/]*|mdast-[^\\/]+|hast-[^\\/]+|unified)[\\/]/,
              priority: 20,
            },
          ],
        },
      },
    },
  },
});
