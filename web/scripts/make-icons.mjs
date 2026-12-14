// 從 public/icons/icon.svg 產生 PWA 需要的 PNG 圖示（換圖示後執行 npm run icons）。
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

// 需要 Playwright（npm i -D playwright 或全域安裝）
const { chromium } = createRequire(import.meta.url)('playwright');

const svg = readFileSync(new URL('../public/icons/icon.svg', import.meta.url), 'utf8');
const out = (name) => new URL(`../public/icons/${name}`, import.meta.url).pathname;
const sizes = [
  ['icon-192.png', 192, 0],
  ['icon-512.png', 512, 0],
  ['apple-touch-icon.png', 180, 0],
  // maskable：四周留安全邊距，讓 Android 裁成圓形也不會切到圖
  ['icon-maskable-512.png', 512, 0.1],
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, size, pad] of sizes) {
  await page.setViewportSize({ width: size, height: size });
  const inner = Math.round(size * (1 - pad * 2));
  await page.setContent(
    `<body style="margin:0;background:#111318;display:grid;place-items:center;width:${size}px;height:${size}px">` +
      svg.replace('<svg ', `<svg width="${inner}" height="${inner}" `) +
      '</body>',
  );
  await page.screenshot({ path: out(name), omitBackground: false });
  console.log('wrote', name);
}
await browser.close();
