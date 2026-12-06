/**
 * Generate app and tray icons from SVG sources (run: `npm run icons`).
 * Outputs are committed so CI never needs to regenerate them.
 */
import fs from 'node:fs';
import path from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import pngToIco from 'png-to-ico';

const buildDir = path.join(import.meta.dirname, '..', 'build');
const iconSvg = fs.readFileSync(path.join(buildDir, 'icon.svg'), 'utf8');

// Tray glyph on a 16-unit grid: thick rising line, readable at 16 px.
const trayPoints = '2.5,11.5 6,8 8.5,9.5 13.5,4';
const trayColorSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">
  <rect x="0.5" y="0.5" width="15" height="15" rx="3.5" fill="#16324F"/>
  <polyline points="${trayPoints}" fill="none" stroke="#56B4E9" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;
// macOS template image: black + alpha only; the OS tints it for light/dark menu bars.
const trayTemplateSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">
  <path d="M2 14H14" fill="none" stroke="#000000" stroke-opacity="0.55" stroke-width="1.2" stroke-linecap="round"/>
  <polyline points="${trayPoints}" fill="none" stroke="#000000" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

function render(svg: string, size: number): Buffer {
  return new Resvg(svg, { fitTo: { mode: 'width', value: size }, background: 'rgba(0,0,0,0)' }).render().asPng();
}

function write(name: string, data: Buffer): void {
  fs.writeFileSync(path.join(buildDir, name), data);
  console.log(`wrote build/${name} (${data.length} bytes)`);
}

write('icon.png', render(iconSvg, 1024));
write('icon.ico', await pngToIco([16, 24, 32, 48, 64, 128, 256].map((s) => render(iconSvg, s))));
write('tray.png', render(trayColorSvg, 16));
write('tray@2x.png', render(trayColorSvg, 32));
write('trayTemplate.png', render(trayTemplateSvg, 16));
write('trayTemplate@2x.png', render(trayTemplateSvg, 32));
