import chromium from '@sparticuz/chromium';
import { chromium as pw } from 'playwright-core';

const exe = await chromium.executablePath();
console.log('exe:', exe);
const browser = await pw.launch({
  executablePath: exe,
  args: [...chromium.args, '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
  headless: true,
  env: { ...process.env, LD_LIBRARY_PATH: '/tmp/browserlibs' },
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('console', (m) => console.log('PAGE:', m.type(), m.text()));
page.on('pageerror', (e) => console.log('PAGE ERROR:', e.message));
await page.goto(process.argv[2] || 'http://127.0.0.1:5173/', { waitUntil: 'networkidle', timeout: 120000 });
await page.waitForTimeout(4000);
const gl = await page.evaluate(() => {
  const c = document.createElement('canvas');
  const g = c.getContext('webgl2') || c.getContext('webgl');
  return g ? g.getParameter(g.VERSION) + ' | ' + g.getParameter(g.RENDERER) : 'no webgl';
});
console.log('webgl:', gl);
await page.screenshot({ path: 'shots/01-menu.png' });
console.log('shot saved');
await browser.close();
