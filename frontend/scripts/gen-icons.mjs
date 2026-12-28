// Genera los íconos PNG de la PWA desde un SVG de marca.
// Uso: node scripts/gen-icons.mjs
// Usa `sharp` (ya instalado como dependencia de Next.js para next/image).
import sharp from "sharp";
import { writeFileSync } from "node:fs";

const BOLT = "M17.5 7 L10 17.5 h4.2 L13.5 25 L22 13.8 h-4.6 Z";

// "any": círculo con margen transparente. "maskable"/"apple": a sangre, con el
// contenido dentro de la zona segura (80% central).
const defs = `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
<stop offset="0" stop-color="#fb923c"/><stop offset="1" stop-color="#ea580c"/></linearGradient></defs>`;

const any = `<svg viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg">${defs}
<circle cx="16" cy="16" r="15" fill="url(#g)"/>
<path d="${BOLT}" fill="#fff"/>
<circle cx="7" cy="9" r="1.3" fill="#fff" opacity=".7"/>
<circle cx="25" cy="22" r="1.3" fill="#fff" opacity=".7"/>
<circle cx="24.5" cy="8.5" r="1" fill="#fff" opacity=".6"/></svg>`;

// Rayo reducido al 70% y centrado para respetar la zona segura maskable.
const full = `<svg viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg">${defs}
<rect width="32" height="32" fill="url(#g)"/>
<g transform="translate(16 16) scale(.72) translate(-16 -16)">
<path d="${BOLT}" fill="#fff"/>
<circle cx="7" cy="9" r="1.3" fill="#fff" opacity=".7"/>
<circle cx="25" cy="22" r="1.3" fill="#fff" opacity=".7"/>
<circle cx="24.5" cy="8.5" r="1" fill="#fff" opacity=".6"/></g></svg>`;

const out = [
  ["public/icons/icon-192.png", any, 192],
  ["public/icons/icon-512.png", any, 512],
  ["public/icons/maskable-192.png", full, 192],
  ["public/icons/maskable-512.png", full, 512],
  ["public/icons/apple-touch-icon.png", full, 180],
];
for (const [file, svg, size] of out) {
  await sharp(Buffer.from(svg), { density: 600 }).resize(size, size).png().toFile(file);
  console.log("ok", file);
}
writeFileSync("app/icon.svg", any + "\n");
console.log("ok app/icon.svg");
