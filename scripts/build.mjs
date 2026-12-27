// Builds the SVG assets used by README.md.
//   cd scripts && npm install && npm run build
// Text is converted to vector paths so it renders identically everywhere
// (GitHub can't load web fonts inside README images).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import opentype from 'opentype.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, '..', 'assets');
fs.mkdirSync(out, { recursive: true });

const load = (f) => {
  const buf = fs.readFileSync(path.join(here, 'fonts', f));
  return opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
};
const F = {
  serif: load('roboto-serif-700.ttf'),
  sans: load('libre-franklin-400.ttf'),
  sansSemi: load('libre-franklin-600.ttf'),
};

// The light and dark colours of kevin.barluado.com (src/site.css).
const THEMES = {
  light: { page: '#f3f8fa', text: '#360a15', soft: '#6b4350', rule: '#c5d6de', tint: '#ddecf3', ground: '#8ec3dc', onGround: '#360a15', paper: '#f3f8fa', onPaper: '#360a15', paperSoft: '#6b4350' },
  dark: { page: '#25060e', text: '#eaf5fa', soft: '#d0adb8', rule: '#5a2634', tint: '#360a15', ground: '#5c0f22', onGround: '#eaf5fa', paper: '#a3d2e6', onPaper: '#25060e', paperSoft: '#4b1a28' },
};
const STRONG = '#4b0d1d';
const ICE = '#f3f8fa';

// ---------- text helpers ----------
function measure(font, str, size, tracking = 0) {
  const scale = size / font.unitsPerEm;
  const glyphs = font.stringToGlyphs(str);
  let w = 0;
  glyphs.forEach((g, i) => {
    w += g.advanceWidth * scale;
    if (i < glyphs.length - 1) w += font.getKerningValue(g, glyphs[i + 1]) * scale + tracking;
  });
  return w;
}

function textD(font, str, x, y, size, tracking = 0) {
  if (!tracking) return font.getPath(str, x, y, size, { kerning: true }).toPathData(2);
  const scale = size / font.unitsPerEm;
  const glyphs = font.stringToGlyphs(str);
  let cx = x;
  let d = '';
  glyphs.forEach((g, i) => {
    d += g.getPath(cx, y, size).toPathData(2);
    cx += g.advanceWidth * scale + tracking;
    if (i < glyphs.length - 1) cx += font.getKerningValue(g, glyphs[i + 1]) * scale;
  });
  return d;
}

// segs: [{ t, f, s, fill, tr }] laid out left to right
function line(segs, x, y, anchor = 'start') {
  const total = segs.reduce((a, s) => a + measure(s.f, s.t, s.s, s.tr || 0), 0);
  let cx = anchor === 'middle' ? x - total / 2 : anchor === 'end' ? x - total : x;
  let svg = '';
  for (const s of segs) {
    svg += `<path d="${textD(s.f, s.t, cx, y, s.s, s.tr || 0)}" fill="${s.fill}"${s.op ? ` opacity="${s.op}"` : ''}/>`;
    cx += measure(s.f, s.t, s.s, s.tr || 0);
  }
  return { svg, width: total };
}

function check(label, width, max) {
  if (width > max) console.warn(`! ${label} is ${width.toFixed(0)}px, over ${max}px`);
}

// ---------- hero ----------
function hero(C) {
  const W = 1280, H = 520, L = 64;
  const band = 104; // the strip of facts at the bottom
  const ground = H - band;
  const portrait = fs.readFileSync(path.join(here, 'head.webp')).toString('base64');
  const headH = 392, headW = (headH * 700) / 775;

  const size = 56, step = 64;
  const title = ["I’m Kevin Jan Barluado,", 'an AI engineer and', 'senior full-stack engineer.'];
  const first = (ground - step * (title.length - 1)) / 2 + size * 0.35;
  const titleSvg = title
    .map((t, i) => {
      const row = line([{ t, f: F.serif, s: size, fill: C.onGround, tr: -1.2 }], L, first + i * step);
      check(t, row.width, W - L * 2 - headW);
      return row.svg;
    })
    .join('');

  const facts = [
    ['Now', 'Senior Software Engineer, PURE HomeRiver', L],
    ['Certified', 'AWS Solutions Architect – Associate', 500],
    ['Based in', 'Davao City, Philippines (UTC+8)', 884],
  ];
  const factSvg = facts
    .map(([label, value, x], i) => {
      const row = line([{ t: value, f: F.sansSemi, s: 19, fill: C.onPaper }], x, ground + 70);
      check(value, row.width, (facts[i + 1]?.[2] ?? W - L + 24) - x - 24);
      return line([{ t: label, f: F.sans, s: 17, fill: C.paperSoft }], x, ground + 42).svg + row.svg;
    })
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="I’m Kevin Jan Barluado, an AI engineer and senior full-stack engineer.">
<defs><clipPath id="card"><rect width="${W}" height="${H}" rx="16"/></clipPath></defs>
<g clip-path="url(#card)">
  <rect width="${W}" height="${H}" fill="${C.ground}"/>
  <image href="data:image/webp;base64,${portrait}" x="${W - L - headW - 16}" y="${ground - headH}" width="${headW}" height="${headH}"/>
  <rect y="${ground}" width="${W}" height="${band}" fill="${C.paper}"/>
  <rect y="${ground}" width="${W}" height="3" fill="${C.onPaper}"/>
  ${titleSvg}${factSvg}
</g>
</svg>`;
}

// ---------- tech stack card ----------
function iconSvg(name, x, y, size) {
  let src = fs.readFileSync(path.join(here, 'icons', `${name}.svg`), 'utf8');
  src = src.replace(/<\?xml[^>]*>/, '');
  const inner = src.match(/<svg[^>]*>([\s\S]*)<\/svg>\s*$/)[1];
  const p = `ic-${name}-`;
  const body = inner
    .replace(/id="([^"]+)"/g, `id="${p}$1"`)
    .replace(/url\(#([^)]+)\)/g, `url(#${p}$1)`)
    .replace(/href="#([^"]+)"/g, `href="#${p}$1"`);
  return `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 256 256">${body}</svg>`;
}

function stack(C) {
  const W = 1280, L = 56;
  const rows = [
    ['AI', ['OpenAI API', 'Claude', 'Gemini', 'RAG', 'AI agents', 'Prompt engineering'], true],
    ['AI coding tools', ['Claude Code', 'Cursor', 'GitHub Copilot'], true],
    ['Languages', ['ts', 'js', 'py', 'php', 'rust']],
    ['Front end', ['react', 'nextjs', 'vue', 'nuxtjs', 'svelte', 'tailwind']],
    ['Back end', ['nodejs', 'nestjs', 'express', 'laravel', 'graphql']],
    ['Data', ['postgres', 'mysql', 'mongodb', 'firebase']],
    ['Cloud and delivery', ['aws', 'gcp', 'docker', 'kubernetes', 'terraform', 'githubactions', 'linux', 'git']],
  ];
  const top = 122, rowH = 86, icon = 54, gap = 14, startX = 320;
  const H = top + rows.length * rowH + 20;
  let body = line([{ t: 'What I build with', f: F.serif, s: 38, fill: C.text, tr: -0.8 }], L, 78).svg;
  rows.forEach(([label, items, words], r) => {
    const y = top + r * rowH, cy = y + rowH / 2;
    body += `<line x1="${L}" y1="${y}" x2="${W - L}" y2="${y}" stroke="${C.rule}" stroke-width="1.5"/>`;
    body += line([{ t: label, f: F.sansSemi, s: 21, fill: C.text }], L, cy + 7).svg;
    let x = startX;
    for (const item of items) {
      if (!words) {
        body += iconSvg(item, x, cy - icon / 2, icon);
        x += icon + gap;
        continue;
      }
      const w = measure(F.sansSemi, item, 19) + 32;
      body += `<rect x="${x}" y="${cy - 23}" width="${w}" height="46" rx="5" fill="${C.tint}" stroke="${C.rule}" stroke-width="1.5"/>`;
      body += line([{ t: item, f: F.sansSemi, s: 19, fill: C.text }], x + 16, cy + 6.5).svg;
      x += w + 10;
    }
    check(label, x - startX, W - L - startX);
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="What I build with">
<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="16" fill="${C.page}" stroke="${C.rule}" stroke-width="1.5"/>
${body}
</svg>`;
}

// ---------- buttons ----------
const ICONS = {
  calendar: (c) =>
    `<rect x="3" y="4.5" width="16" height="15" rx="3" fill="none" stroke="${c}" stroke-width="1.8"/><path d="M3 9.5h16M7.5 2.5v4M14.5 2.5v4" stroke="${c}" stroke-width="1.8" stroke-linecap="round"/>`,
  globe: (c) =>
    `<circle cx="11" cy="11" r="8.5" fill="none" stroke="${c}" stroke-width="1.8"/><ellipse cx="11" cy="11" rx="3.8" ry="8.5" fill="none" stroke="${c}" stroke-width="1.6"/><path d="M2.5 11h17" stroke="${c}" stroke-width="1.6"/>`,
  mail: (c) =>
    `<rect x="2" y="4.5" width="18" height="13" rx="3" fill="none" stroke="${c}" stroke-width="1.8"/><path d="M3 6.5l8 6 8-6" fill="none" stroke="${c}" stroke-width="1.8" stroke-linejoin="round"/>`,
  linkedin: (c, bg) =>
    `<rect x="2" y="2" width="18" height="18" rx="4" fill="${c}"/><circle cx="7" cy="7" r="1.5" fill="${bg}"/><path d="M7 10v6M11 16v-6M11 12.5c0-1.6 1-2.6 2.4-2.6S16 10.8 16 12.6V16" stroke="${bg}" stroke-width="2" stroke-linecap="round" fill="none"/>`,
};

// One version of each: the filled shapes read well on both GitHub themes.
function button(file, label, icon, primary) {
  const H = 46, padX = 18, iconW = 22, gapI = 9;
  const [bg, fg] = primary ? [STRONG, ICE] : [ICE, STRONG];
  const W = Math.ceil(padX * 2 + iconW + gapI + measure(F.sansSemi, label, 16));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}">
<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="5" fill="${bg}" stroke="${primary ? '#8ec3dc' : STRONG}" stroke-opacity="${primary ? 0.35 : 1}" stroke-width="2"/>
<g transform="translate(${padX} ${(H - 22) / 2})">${ICONS[icon](fg, bg)}</g>
${line([{ t: label, f: F.sansSemi, s: 16, fill: fg }], padX + iconW + gapI, H / 2 + 5.5).svg}
</svg>`;
  fs.writeFileSync(path.join(out, file), svg);
}

for (const [name, colours] of Object.entries(THEMES)) {
  const suffix = name === 'dark' ? '-dark' : '';
  fs.writeFileSync(path.join(out, `hero${suffix}.svg`), hero(colours));
  fs.writeFileSync(path.join(out, `stack${suffix}.svg`), stack(colours));
}
button('btn-call.svg', 'Book a call', 'calendar', true);
button('btn-site.svg', 'kevin.barluado.com', 'globe', false);
button('btn-linkedin.svg', 'LinkedIn', 'linkedin', false);
button('btn-email.svg', 'kevin@barluado.com', 'mail', false);

for (const f of fs.readdirSync(out)) console.log(f.padEnd(18), (fs.statSync(path.join(out, f)).size / 1024).toFixed(1), 'KB');
