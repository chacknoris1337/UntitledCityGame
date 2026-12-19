#!/usr/bin/env node
/**
 * Собирает игру в один автономный HTML-файл: HollowCreek.html.
 *
 * Внутри — весь JS-бандл и CSS, вшитые прямо в разметку, поэтому файл
 * открывается двойным кликом (протокол file://) без сервера и без Node.
 *
 *   node scripts/build-single.mjs
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const outDir = join(root, 'dist-single');
const target = join(root, 'HollowCreek.html');

console.log('• vite build → dist-single');
execFileSync(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', 'dist-single', '--emptyOutDir'], {
  cwd: root,
  stdio: 'inherit',
});

let html = readFileSync(join(outDir, 'index.html'), 'utf8');
const assetDir = join(outDir, 'assets');
const files = readdirSync(assetDir);
const jsFile = files.find((f) => f.endsWith('.js'));
const cssFile = files.find((f) => f.endsWith('.css'));
if (!jsFile) throw new Error('не найден JS-бандл в dist-single/assets');

const js = readFileSync(join(assetDir, jsFile), 'utf8').replace(/<\/script/gi, '<\\/script');
const css = cssFile ? readFileSync(join(assetDir, cssFile), 'utf8') : '';

// выкидываем теги, которые тянут файлы с диска
html = html
  .replace(/<script[^>]*src="[^"]*"[^>]*><\/script>/gi, '')
  .replace(/<link[^>]*rel="stylesheet"[^>]*>/gi, '')
  .replace(/<link[^>]*rel="modulepreload"[^>]*>/gi, '');

// NOTE: строки-замены передаём функциями, иначе `$&`, `$'` и ``$` `` внутри бандла
// подставят куски HTML и файл раздувается вдвое
if (css) html = html.replace('</head>', () => `  <style>\n${css}\n  </style>\n  </head>`);
if (!html.includes('</body>')) throw new Error('в index.html нет </body>');
html = html.replace('</body>', () => `  <script type="module">\n${js}\n  </script>\n  </body>`);

writeFileSync(target, html);
rmSync(outDir, { recursive: true, force: true });

const kb = (statSync(target).size / 1024).toFixed(0);
console.log(`✓ HollowCreek.html — ${kb} kB (один файл, без внешних зависимостей)`);
