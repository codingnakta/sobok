// Builds a single self-contained test page (HTML with inlined JS/CSS/fonts) plus the sprite files,
// so the prototype can be opened from a link without running a server.
//   node tools/web-preview/build.ts   ->  dist-preview/
import { build } from 'esbuild';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const OUT = 'dist-preview';
rmSync(OUT, { recursive: true, force: true });
mkdirSync(`${OUT}/bundle`, { recursive: true });

await build({
  entryPoints: ['tools/web-preview/main.tsx'],
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['es2020', 'safari15'],
  outdir: `${OUT}/bundle`,
  jsx: 'automatic',
  tsconfig: 'tsconfig.json',
  alias: { 'next/dynamic': './tools/web-preview/next-dynamic.tsx' },
  loader: { '.woff2': 'dataurl' },
  define: {
    'process.env.NODE_ENV': '"production"',
    'process.env.NEXT_PUBLIC_TEST_PANEL': '"1"',
    'process.env.NEXT_PUBLIC_SPRITE_BASE': '"assets/sprites/"',
    'process.env.NEXT_PUBLIC_PREVIEW': '"1"',
  },
  banner: { js: 'window.process=window.process||{env:{}};' },
  logLevel: 'warning',
});

const js = readFileSync(`${OUT}/bundle/main.js`, 'utf8').replace(/<\/script/gi, '<\\/script');
const css = readFileSync(`${OUT}/bundle/main.css`, 'utf8').replace(/<\/style/gi, '<\\/style');
const html = `<title>소복소복 마을</title>
<meta name="theme-color" content="#101839">
<style>${css}</style>
<div id="root"></div>
<script>${js}</script>
`;
writeFileSync(`${OUT}/index.html`, html);
cpSync('public/assets/sprites', `${OUT}/assets/sprites`, { recursive: true });
rmSync(`${OUT}/bundle`, { recursive: true, force: true });
console.log(`preview: ${OUT}/index.html (${(html.length / 1024).toFixed(0)} KB)`);
