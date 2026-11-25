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
  sora: load('sora-400.woff'),
  soraSemi: load('sora-600.woff'),
  soraBold: load('sora-700.woff'),
  mono: load('jbmono-500.woff'),
  monoBold: load('jbmono-700.woff'),
};

// Palette (matches kevin.barluado.com)
const C = {
  bg: '#05070b',
  ink: '#f4f6fa',
  muted: '#a4adbb',
  dim: '#6b7585',
  accent: '#34d399',
  accentLight: '#a7f3d0',
  sky: '#38bdf8',
  line: 'rgba(255,255,255,0.09)',
};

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

// deterministic random for star field
function rng(seed) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
}

function stars(w, h, n, seed) {
  const r = rng(seed);
  let s = '';
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h;
    const rad = (0.6 + r() * 1.1).toFixed(2);
    const op = (0.12 + r() * 0.4).toFixed(2);
    const tw = r() < 0.18;
    s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${rad}" fill="#cfe9df" opacity="${op}">${
      tw ? `<animate attributeName="opacity" values="${op};0.05;${op}" dur="${(3 + r() * 4).toFixed(1)}s" repeatCount="indefinite"/>` : ''
    }</circle>`;
  }
  return s;
}

// ---------- rotating wireframe icosahedron ----------
function icosahedron(cx, cy, R, frames = 60, dur = 48) {
  const p = (1 + Math.sqrt(5)) / 2;
  const V = [
    [-1, p, 0], [1, p, 0], [-1, -p, 0], [1, -p, 0],
    [0, -1, p], [0, 1, p], [0, -1, -p], [0, 1, -p],
    [p, 0, -1], [p, 0, 1], [-p, 0, -1], [-p, 0, 1],
  ];
  const norm = Math.hypot(1, p);
  const E = [];
  for (let i = 0; i < V.length; i++)
    for (let j = i + 1; j < V.length; j++) {
      const d = Math.hypot(V[i][0] - V[j][0], V[i][1] - V[j][1], V[i][2] - V[j][2]);
      if (Math.abs(d - 2) < 1e-6) E.push([i, j]);
    }
  const tilt = 0.42;
  const proj = [];
  for (let f = 0; f < frames; f++) {
    const a = (f / frames) * Math.PI * 2;
    proj.push(
      V.map(([x, y, z]) => {
        // rotate around Y, then tilt around X
        const x1 = x * Math.cos(a) + z * Math.sin(a);
        const z1 = -x * Math.sin(a) + z * Math.cos(a);
        const y2 = y * Math.cos(tilt) - z1 * Math.sin(tilt);
        const z2 = y * Math.sin(tilt) + z1 * Math.cos(tilt);
        return [cx + (x1 / norm) * R, cy + (y2 / norm) * R, z2 / norm];
      }),
    );
  }
  proj.push(proj[0]); // seamless loop
  const vals = (fn) => proj.map(fn).map((v) => v.toFixed(1)).join(';');
  const anim = (attr, fn) => `<animate attributeName="${attr}" dur="${dur}s" repeatCount="indefinite" values="${vals(fn)}"/>`;
  const depthOp = (z, lo, hi) => lo + ((z + 1) / 2) * (hi - lo);
  let s = '';
  for (const [i, j] of E) {
    const P = proj[0];
    s += `<line x1="${P[i][0].toFixed(1)}" y1="${P[i][1].toFixed(1)}" x2="${P[j][0].toFixed(1)}" y2="${P[j][1].toFixed(1)}" stroke="url(#wire)" stroke-width="1.2">`;
    s += anim('x1', (P) => P[i][0]) + anim('y1', (P) => P[i][1]) + anim('x2', (P) => P[j][0]) + anim('y2', (P) => P[j][1]);
    s += `<animate attributeName="stroke-opacity" dur="${dur}s" repeatCount="indefinite" values="${proj
      .map((P) => depthOp((P[i][2] + P[j][2]) / 2, 0.18, 0.75).toFixed(2))
      .join(';')}"/>`;
    s += `</line>`;
  }
  V.forEach((_, i) => {
    const P = proj[0];
    s += `<circle cx="${P[i][0].toFixed(1)}" cy="${P[i][1].toFixed(1)}" r="2.6" fill="${C.accent}">`;
    s += anim('cx', (P) => P[i][0]) + anim('cy', (P) => P[i][1]);
    s += `<animate attributeName="opacity" dur="${dur}s" repeatCount="indefinite" values="${proj
      .map((P) => depthOp(P[i][2], 0.2, 1).toFixed(2))
      .join(';')}"/>`;
    s += `</circle>`;
  });
  return s;
}

// ---------- hero ----------
function hero() {
  const W = 1280, H = 600;
  const ax = 975, ay = 292; // art centre
  const avatar = fs.readFileSync(path.join(here, 'avatar.webp')).toString('base64');
  const L = 64;
  const maxText = 660;

  const eyebrow = line(
    [{ t: 'FULL-STACK DEV  •  AWS ARCHITECTURE  •  GENAI / LLM', f: F.mono, s: 17, fill: C.accent, tr: 2 }],
    L, 96,
  );
  const hello = line([{ t: "Hello, I'm", f: F.sora, s: 24, fill: C.muted }], L, 152);
  const name1 = line(
    [
      { t: 'Kevin ', f: F.soraBold, s: 94, fill: C.ink, tr: -1.5 },
      { t: 'Jan', f: F.soraBold, s: 94, fill: 'url(#nameGrad)', tr: -1.5 },
    ],
    L, 248,
  );
  const name2 = line([{ t: 'Barluado', f: F.soraBold, s: 94, fill: 'url(#nameGrad2)', tr: -1.5 }], L, 344);
  const sub1 = line(
    [
      { t: 'Senior Full-Stack Engineer', f: F.soraSemi, s: 21, fill: C.ink },
      { t: ' and ', f: F.sora, s: 21, fill: C.muted },
      { t: 'AWS Certified', f: F.soraSemi, s: 21, fill: C.ink },
    ],
    L, 400,
  );
  const sub2 = line(
    [
      { t: 'Solutions Architect', f: F.soraSemi, s: 21, fill: C.ink },
      { t: ' building ', f: F.sora, s: 21, fill: C.muted },
      { t: 'GenAI & LLM-powered', f: F.soraSemi, s: 21, fill: C.ink },
      { t: ' software.', f: F.sora, s: 21, fill: C.muted },
    ],
    L, 432,
  );
  [['eyebrow', eyebrow], ['name1', name1], ['name2', name2], ['sub1', sub1], ['sub2', sub2]].forEach(([k, v]) =>
    check(k, v.width, maxText),
  );

  // stats card
  const stats = [
    ['12+', 'YEARS EXP'],
    ['50+', 'PROJECTS'],
    ['AWS', 'CERTIFIED SA'],
    ['C1', 'ENGLISH'],
  ];
  const cellW = 142, cardY = 470, cardH = 92;
  let statSvg = `<rect x="${L}" y="${cardY}" width="${cellW * stats.length}" height="${cardH}" rx="16" fill="rgba(255,255,255,0.035)" stroke="${C.line}"/>`;
  stats.forEach(([big, small], i) => {
    const x = L + i * cellW;
    if (i) statSvg += `<line x1="${x}" y1="${cardY + 16}" x2="${x}" y2="${cardY + cardH - 16}" stroke="${C.line}"/>`;
    statSvg += line([{ t: big, f: F.soraBold, s: 32, fill: C.ink }], x + 24, cardY + 44).svg;
    statSvg += line([{ t: small, f: F.mono, s: 13, fill: C.muted, tr: 1 }], x + 24, cardY + 70).svg;
  });

  // availability pill
  const pillText = line([{ t: 'Open to remote work', f: F.sora, s: 18, fill: '#e5e7eb' }], 0, 0);
  const pw = pillText.width + 58, ph = 46, px = ax + 10, py = ay + 108;
  const pill =
    `<rect x="${px}" y="${py}" width="${pw}" height="${ph}" rx="23" fill="#0a0e13" stroke="rgba(255,255,255,0.14)"/>` +
    `<circle cx="${px + 24}" cy="${py + ph / 2}" r="9" fill="${C.accent}" opacity="0.25"><animate attributeName="r" values="4;10;4" dur="2.4s" repeatCount="indefinite"/><animate attributeName="opacity" values="0.45;0;0.45" dur="2.4s" repeatCount="indefinite"/></circle>` +
    `<circle cx="${px + 24}" cy="${py + ph / 2}" r="5" fill="${C.accent}"/>` +
    line([{ t: 'Open to remote work', f: F.sora, s: 18, fill: '#e5e7eb' }], px + 42, py + 29.5).svg;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Kevin Jan Barluado, Senior Full-Stack Engineer and AWS Certified Solutions Architect">
<defs>
  <clipPath id="card"><rect width="${W}" height="${H}" rx="24"/></clipPath>
  <clipPath id="face"><circle cx="${ax}" cy="${ay}" r="128"/></clipPath>
  <radialGradient id="glowA" cx="0.12" cy="0.05" r="0.55"><stop offset="0" stop-color="${C.accent}" stop-opacity="0.16"/><stop offset="1" stop-color="${C.accent}" stop-opacity="0"/></radialGradient>
  <radialGradient id="glowB" cx="${ax / W}" cy="${ay / H}" r="0.42"><stop offset="0" stop-color="#14b8a6" stop-opacity="0.14"/><stop offset="1" stop-color="#14b8a6" stop-opacity="0"/></radialGradient>
  <linearGradient id="nameGrad" x1="${L + 300}" y1="0" x2="${L + 480}" y2="0" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${C.accentLight}"/><stop offset="1" stop-color="${C.accent}"/></linearGradient>
  <linearGradient id="nameGrad2" x1="${L}" y1="0" x2="${L + 430}" y2="0" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#ecfdf5"/><stop offset="1" stop-color="${C.accent}"/></linearGradient>
  <linearGradient id="wire" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${C.accent}"/><stop offset="1" stop-color="#2dd4bf"/></linearGradient>
  <linearGradient id="ring" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${C.sky}"/><stop offset="1" stop-color="${C.accent}"/></linearGradient>
</defs>
<g clip-path="url(#card)">
  <rect width="${W}" height="${H}" fill="${C.bg}"/>
  <rect width="${W}" height="${H}" fill="url(#glowA)"/>
  <rect width="${W}" height="${H}" fill="url(#glowB)"/>
  ${stars(W, H, 110, 7)}
  <g>${icosahedron(ax, ay, 248)}</g>
  <circle cx="${ax}" cy="${ay}" r="150" fill="none" stroke="url(#ring)" stroke-width="1" stroke-dasharray="2 7" opacity="0.6">
    <animateTransform attributeName="transform" type="rotate" from="0 ${ax} ${ay}" to="360 ${ax} ${ay}" dur="60s" repeatCount="indefinite"/>
  </circle>
  <circle cx="${ax}" cy="${ay}" r="136" fill="${C.bg}" stroke="url(#ring)" stroke-width="3"/>
  <image href="data:image/webp;base64,${avatar}" x="${ax - 128}" y="${ay - 128}" width="256" height="256" clip-path="url(#face)" preserveAspectRatio="xMidYMid slice"/>
  ${pill}
  ${eyebrow.svg}${hello.svg}${name1.svg}${name2.svg}${sub1.svg}${sub2.svg}
  ${statSvg}
</g>
<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="24" fill="none" stroke="rgba(255,255,255,0.08)"/>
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

function stack() {
  const W = 1280;
  const rows = [
    ['LANGUAGES', ['ts', 'js', 'py', 'php', 'rust']],
    ['FRONTEND', ['react', 'nextjs', 'vue', 'nuxtjs', 'svelte', 'tailwind']],
    ['BACKEND', ['nodejs', 'nestjs', 'express', 'laravel', 'graphql']],
    ['CLOUD & DEVOPS', ['aws', 'gcp', 'docker', 'kubernetes', 'terraform', 'githubactions', 'linux', 'git']],
    ['DATA', ['postgres', 'mysql', 'mongodb', 'firebase']],
    ['GENAI / LLM', null],
  ];
  const chips = ['OpenAI API', 'Claude', 'Gemini', 'RAG', 'LLM agents', 'Claude Code'];
  const top = 160, rowH = 92, icon = 58, gap = 14, iconX = 336, L = 56;
  const H = top + rows.length * rowH + 28;
  let body = '';
  body += line([{ t: 'TECH STACK', f: F.mono, s: 17, fill: C.accent, tr: 2 }], L, 76).svg;
  body += line([{ t: 'What I build with', f: F.soraBold, s: 40, fill: C.ink, tr: -0.5 }], L, 126).svg;
  const hint = line([{ t: '12+ years · production SaaS', f: F.mono, s: 16, fill: C.muted, tr: 0.5 }], W - L, 126, 'end');
  body += hint.svg;
  rows.forEach(([label, icons], r) => {
    const y = top + r * rowH;
    body += `<line x1="${L}" y1="${y}" x2="${W - L}" y2="${y}" stroke="rgba(255,255,255,0.06)"/>`;
    const cy = y + rowH / 2;
    body += line([{ t: label, f: F.mono, s: 16, fill: C.muted, tr: 1.6 }], L, cy + 6).svg;
    if (icons) {
      icons.forEach((n, i) => (body += iconSvg(n, iconX + i * (icon + gap), cy - icon / 2, icon)));
    } else {
      let cx = iconX;
      chips.forEach((c) => {
        const t = line([{ t: c, f: F.soraSemi, s: 19, fill: C.ink }], 0, 0);
        const w = t.width + 36;
        body += `<rect x="${cx}" y="${cy - 24}" width="${w}" height="48" rx="14" fill="rgba(52,211,153,0.1)" stroke="rgba(52,211,153,0.35)"/>`;
        body += line([{ t: c, f: F.soraSemi, s: 19, fill: '#d1fae5' }], cx + 18, cy + 7).svg;
        cx += w + 12;
      });
      check('chips', cx - iconX, W - L - iconX);
    }
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Tech stack: TypeScript, JavaScript, Python, PHP, Rust, React, Next.js, Vue, Nuxt, Svelte, Tailwind, Node.js, NestJS, Express, Laravel, GraphQL, AWS, GCP, Docker, Kubernetes, Terraform, GitHub Actions, Linux, Git, PostgreSQL, MySQL, MongoDB, Firebase, OpenAI, Claude, Gemini, RAG">
<defs>
  <clipPath id="card"><rect width="${W}" height="${H}" rx="24"/></clipPath>
  <radialGradient id="glow" cx="0.95" cy="0" r="0.6"><stop offset="0" stop-color="${C.accent}" stop-opacity="0.12"/><stop offset="1" stop-color="${C.accent}" stop-opacity="0"/></radialGradient>
</defs>
<g clip-path="url(#card)">
  <rect width="${W}" height="${H}" fill="${C.bg}"/>
  <rect width="${W}" height="${H}" fill="url(#glow)"/>
  ${stars(W, H, 50, 21)}
  ${body}
</g>
<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="24" fill="none" stroke="rgba(255,255,255,0.08)"/>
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
  linkedin: (c) =>
    `<rect x="2" y="2" width="18" height="18" rx="4" fill="${c}"/><circle cx="7" cy="7" r="1.5" fill="#0a0e13"/><path d="M7 10v6M11 16v-6M11 12.5c0-1.6 1-2.6 2.4-2.6S16 10.8 16 12.6V16" stroke="#0a0e13" stroke-width="2" stroke-linecap="round" fill="none"/>`,
  github: (c) =>
    `<path fill="${c}" d="M11 1.5a9.5 9.5 0 0 0-3 18.5c.5.1.6-.2.6-.5v-1.7c-2.6.6-3.2-1.2-3.2-1.2-.4-1.1-1-1.4-1-1.4-.9-.6 0-.6 0-.6 1 .1 1.5 1 1.5 1 .9 1.5 2.3 1 2.8.8.1-.6.3-1 .6-1.3-2.1-.2-4.3-1-4.3-4.6 0-1 .4-1.9 1-2.5-.1-.3-.4-1.2.1-2.5 0 0 .8-.3 2.6 1a9 9 0 0 1 4.8 0c1.8-1.3 2.6-1 2.6-1 .5 1.3.2 2.2.1 2.5.6.6 1 1.5 1 2.5 0 3.6-2.2 4.4-4.3 4.6.3.3.6.9.6 1.8v2.6c0 .3.2.6.6.5A9.5 9.5 0 0 0 11 1.5z"/>`,
};

function button(file, label, icon, primary) {
  const H = 46, padX = 20, iconW = 22, gapI = 10;
  const t = line([{ t: label, f: F.soraSemi, s: 15, fill: primary ? C.bg : C.ink }], 0, 0);
  const W = Math.ceil(padX + iconW + gapI + t.width + padX + 2);
  const bg = primary ? C.ink : '#0a0e13';
  const stroke = primary ? 'rgba(5,7,11,0.12)' : 'rgba(255,255,255,0.16)';
  const fg = primary ? C.bg : C.ink;
  const ic = primary ? fg : C.accent;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}">
<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="${(H - 2) / 2}" fill="${bg}" stroke="${stroke}"/>
<g transform="translate(${padX} ${(H - 22) / 2})">${ICONS[icon](ic)}</g>
${line([{ t: label, f: F.soraSemi, s: 15, fill: fg }], padX + iconW + gapI, H / 2 + 5.5).svg}
</svg>`;
  fs.writeFileSync(path.join(out, file), svg);
}

fs.writeFileSync(path.join(out, 'hero.svg'), hero());
fs.writeFileSync(path.join(out, 'stack.svg'), stack());
button('btn-call.svg', 'Book a call', 'calendar', true);
button('btn-site.svg', 'kevin.barluado.com', 'globe', false);
button('btn-linkedin.svg', 'LinkedIn', 'linkedin', false);
button('btn-email.svg', 'kevin@barluado.com', 'mail', false);

for (const f of fs.readdirSync(out)) console.log(f.padEnd(18), (fs.statSync(path.join(out, f)).size / 1024).toFixed(1), 'KB');
