import { defineConfig } from 'vite';

// GitHub Pages alt yolunda (kullanici.github.io/repo/) çalışması için göreli yollar.
export default defineConfig({
  base: './',
  build: { target: 'es2022' },
});
