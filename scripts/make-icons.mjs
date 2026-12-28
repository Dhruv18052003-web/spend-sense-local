// Renders public/icon.svg into the PNG icons the installable app needs.
//   node scripts/make-icons.mjs
import { readFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const svg = readFileSync(new URL("../public/icon.svg", import.meta.url), "utf8");
const maskableSvg = svg
  // Maskable icons are cropped by the OS: full-bleed background, artwork inside the central 80%.
  .replace('rx="112"', 'rx="0"')
  .replace("<rect x=\"96\"", "<g transform=\"translate(256 256) scale(0.8) translate(-256 -256)\"><rect x=\"96\"")
  .replace("</svg>", "</g></svg>");

const jobs = [
  ["icon-192.png", 192, svg],
  ["icon-512.png", 512, svg],
  ["icon-maskable-512.png", 512, maskableSvg],
];

const browser = await chromium.launch();
for (const [file, size, source] of jobs) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${source}`);
  await page.screenshot({ path: new URL(`../public/${file}`, import.meta.url).pathname, omitBackground: true });
  await page.close();
  console.log("wrote public/" + file);
}
await browser.close();
