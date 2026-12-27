import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import * as simpleIcons from 'simple-icons';
import subsetFont from 'subset-font';
import { FONT_5X7 } from './pixel-font.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const cardsDir = path.join(__dirname, 'cards');
const config = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8'));
const fontBuffer = fs.readFileSync(path.join(rootDir, config.font));

// Clean stale cards so only current cards exist
if (fs.existsSync(cardsDir)) {
  for (const f of fs.readdirSync(cardsDir)) {
    if (f.endsWith('.svg')) fs.unlinkSync(path.join(cardsDir, f));
  }
} else {
  fs.mkdirSync(cardsDir, { recursive: true });
}

// Lookup Simple Icons safely by slug (fallback to clean line icon)
const iconBySlug = new Map();
for (const val of Object.values(simpleIcons)) {
  if (val && typeof val === 'object' && val.slug && val.path) {
    iconBySlug.set(val.slug, val.path);
  }
}

const FALLBACK_ICON_PATHS = {
  amazonaws: 'M4 17l4-10 4 10M5.5 13.5h5M13 7l2 10 2-7 2 7 2-10',
  linkedin: 'M4 4h16v16H4zM8 10v6M8 7v.5M12 16v-6m0 2c0-1.5 1-2.5 2.5-2.5S17 10.5 17 12v4',
  git: 'M6 5v14M18 8a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM6 12h6v-1',
};

function renderIcon(slug, x, y, size, color) {
  const siPath = iconBySlug.get(slug);
  const scale = (size / 24).toFixed(4);
  if (siPath) {
    return `<g transform="translate(${x} ${y}) scale(${scale})"><path d="${siPath}" fill="${color}"/></g>`;
  }
  const fb = FALLBACK_ICON_PATHS[slug] || 'M4 4h16v16H4zM8 8h8v8H8z';
  return `<g transform="translate(${x} ${y}) scale(${scale})"><path d="${fb}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></g>`;
}

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

function wrapText(str, maxLen = 58) {
  const words = String(str).split(/\s+/);
  const lines = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length <= maxLen) {
      cur = (cur + ' ' + w).trim();
    } else {
      if (cur) lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 2);
}

function hashStr(str) {
  return crypto.createHash('sha1').update(String(str)).digest('hex');
}
function seedRand(seed) {
  let h = parseInt(hashStr(seed).slice(0, 8), 16) >>> 0;
  return () => {
    h = (h * 1664525 + 1013904223) >>> 0;
    return h / 4294967296;
  };
}

const subsetCache = new Map();
async function fontFaceCss(text) {
  const uniq = [...new Set(String(text) + ' 0123456789.-:/()[]+%,·')].sort().join('');
  if (!subsetCache.has(uniq)) {
    const sub = await subsetFont(fontBuffer, uniq, { targetFormat: 'woff2' });
    subsetCache.set(uniq, sub.toString('base64'));
  }
  return `@font-face{font-family:'JBMono';font-style:normal;font-weight:400 700;src:url(data:font/woff2;base64,${subsetCache.get(uniq)}) format('woff2');}`;
}

async function buildSvg({ w, h, title, textForFont, css, body, theme }) {
  const t = config.colors[theme];
  const fontCss = await fontFaceCss(textForFont);
  const fullCss = `
    ${fontCss}
    text { font-family: 'JBMono', monospace; }
    .bg { fill: ${t.card}; stroke: ${t.border}; stroke-width: 1.5; }
    .muted { fill: ${t.secondary}; }
    .fg { fill: ${t.text}; }
    .acc { fill: ${t.accent}; }
    .badge-bg { fill: ${t.accentSoft}; stroke: ${t.accentBorder}; stroke-width: 1; }
    .surf { fill: ${t.surface}; stroke: ${t.border}; stroke-width: 1; }
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after { animation: none !important; }
    }
    ${css}
  `.replace(/\s+/g, ' ').trim();

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(title)}">
  <title>${esc(title)}</title>
  <style>${fullCss}</style>
  <rect class="bg" x="1" y="1" width="${w - 2}" height="${h - 2}" rx="12" ry="12"/>
  ${body}
</svg>
`;
}

function loadData() {
  const dataPath = path.join(__dirname, 'data', 'github.json');
  if (fs.existsSync(dataPath)) {
    return JSON.parse(fs.readFileSync(dataPath, 'utf8'));
  }
  const rand = seedRand(config.username + '-pro-2026');
  const weeks = [];
  const start = new Date('2025-12-28T00:00:00Z');
  let total = 0;
  for (let w = 0; w < 52; w++) {
    const days = [];
    for (let d = 0; d < 7; d++) {
      const dt = new Date(start.getTime() + (w * 7 + d) * 86400000);
      const iso = dt.toISOString().slice(0, 10);
      const inStreak = w >= 24 && w <= 26 && !(w === 26 && d > 3);
      let count = 0;
      if (inStreak) count = 3 + Math.floor(rand() * 8);
      else if (rand() > 0.42) count = Math.floor(rand() * 9);
      total += count;
      const level = count === 0 ? 'NONE' : count < 2 ? 'FIRST_QUARTILE' : count < 4 ? 'SECOND_QUARTILE' : count < 7 ? 'THIRD_QUARTILE' : 'FOURTH_QUARTILE';
      days.push({ date: iso, contributionCount: count, contributionLevel: level });
    }
    weeks.push({ contributionDays: days });
  }
  return {
    isSample: true,
    stats: { commits: 428, prs: 24, issues: 15, stars: 1, repos: 10, followers: 0 },
    languages: [
      { name: 'Python', pct: 34, color: '#3572A5' },
      { name: 'TypeScript', pct: 28, color: '#3178C6' },
      { name: 'JavaScript', pct: 20, color: '#F1E05A' },
      { name: 'HTML/CSS', pct: 11, color: '#E34C26' },
      { name: 'Java', pct: 7, color: '#B07219' },
    ],
    calendar: { totalContributions: total, weeks },
  };
}

async function loadPortraitGrid() {
  const photoPath = path.join(rootDir, config.photo);
  const { data, info } = await sharp(photoPath)
    .resize(40, 40, { fit: 'cover', position: 'attention' })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });

  let borderSum = 0;
  let borderCount = 0;
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      if (x < 3 || x >= info.width - 3 || y < 3 || y >= info.height - 3) {
        borderSum += data[y * info.width + x];
        borderCount++;
      }
    }
  }
  const bgLum = borderSum / (borderCount || 1);
  const grid = [];
  for (let y = 0; y < 40; y++) {
    const row = [];
    for (let x = 0; x < 40; x++) {
      const lum = data[y * 40 + x];
      const distFromEdge = Math.min(x, y, 39 - x, 39 - y);
      const isBg = distFromEdge < 10 && Math.abs(lum - bgLum) < 22;
      if (isBg) row.push(0);
      else row.push(Math.max(1, Math.min(6, Math.round(((255 - lum) / 255) * 6))));
    }
    grid.push(row);
  }
  return grid;
}

const sampleBadge = (x, y, isSample, t) => isSample
  ? `<g><rect class="badge-bg" x="${x}" y="${y}" width="84" height="20" rx="5"/><text x="${x + 42}" y="${y + 13.5}" font-size="9.5" text-anchor="middle" fill="${t.accent}">Sample data</text></g>`
  : '';

// 1. HEADER (1280x420)
async function renderHeader(theme, portrait) {
  const t = config.colors[theme];
  const name = config.shortName.toUpperCase().slice(0, 8);
  const cell = 8, gap = 1, pStartX = 48, pStartY = 30;
  const rects = [];

  for (let y = 0; y < 40; y++) {
    for (let x = 0; x < 40; x++) {
      const s = portrait[y][x];
      const delay = ((x + y) * 0.016).toFixed(3);
      rects.push(`<rect x="${pStartX + x * (cell + gap)}" y="${pStartY + y * (cell + gap)}" width="${cell}" height="${cell}" rx="2" fill="${t.portraitRamp[s]}" class="sq" style="animation-delay:${delay}s"/>`);
    }
  }

  const gStartX = 456, gStartY = 64, gCell = 15, gGap = 3, glyphW = 5, charGap = 1;
  const totalCols = Math.max(42, name.length * (glyphW + charGap) - charGap + 4);
  const totalRows = 11;
  const offsetCol = Math.floor((totalCols - (name.length * (glyphW + charGap) - charGap)) / 2);
  const offsetRow = 2;

  const litSet = new Set();
  for (let i = 0; i < name.length; i++) {
    const ch = FONT_5X7[name[i]] || FONT_5X7[' '];
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 5; c++) {
        if (ch[r][c] === '1') litSet.add(`${offsetCol + i * (glyphW + charGap) + c},${offsetRow + r}`);
      }
    }
  }

  const rand = seedRand('header-pro-' + config.username);
  const gridRects = [];
  for (let r = 0; r < totalRows; r++) {
    for (let c = 0; c < totalCols; c++) {
      const x = gStartX + c * (gCell + gGap);
      const y = gStartY + r * (gCell + gGap);
      if (litSet.has(`${c},${r}`)) {
        const d = (0.35 + c * 0.042).toFixed(3);
        gridRects.push(`<rect x="${x}" y="${y}" width="${gCell}" height="${gCell}" rx="3" fill="${t.ramp[4]}" class="nm" style="animation-delay:${d}s"/>`);
      } else {
        gridRects.push(`<rect x="${x}" y="${y}" width="${gCell}" height="${gCell}" rx="3" fill="${t.ramp[Math.floor(rand() * 2)]}" opacity="0.55"/>`);
      }
    }
  }

  const gridPixelW = totalCols * (gCell + gGap);
  const css = `
    .sq { opacity: 1; animation: popSq 12s ease-in-out infinite; }
    .nm { opacity: 1; animation: litName 12s ease-in-out infinite; }
    .sweep { animation: sweepBar 12s linear infinite; }
    @keyframes popSq { 0% { opacity: 0.18; } 14%, 86% { opacity: 1; } 95% { opacity: 0.18; } 100% { opacity: 1; } }
    @keyframes litName { 0%, 8% { fill: ${t.ramp[1]}; opacity: 0.55; } 20%, 84% { fill: ${t.ramp[4]}; opacity: 1; } 94% { fill: ${t.ramp[1]}; opacity: 0.55; } 100% { fill: ${t.ramp[4]}; opacity: 1; } }
    @keyframes sweepBar { 0%, 28% { transform: translateX(-140px); opacity: 0; } 32% { opacity: 0.25; } 48% { transform: translateX(${gridPixelW + 80}px); opacity: 0.25; } 52%, 100% { transform: translateX(${gridPixelW + 80}px); opacity: 0; } }
  `;

  const body = `
    <defs>
      <clipPath id="gridClip"><rect x="${gStartX}" y="${gStartY}" width="${gridPixelW}" height="${totalRows * (gCell + gGap)}" rx="6"/></clipPath>
      <linearGradient id="shine" x1="0" x2="1" y1="0" y2="0">
        <stop offset="0%" stop-color="${t.card}" stop-opacity="0"/>
        <stop offset="50%" stop-color="#FFFFFF" stop-opacity="0.72"/>
        <stop offset="100%" stop-color="${t.card}" stop-opacity="0"/>
      </linearGradient>
    </defs>
    <rect x="${pStartX - 10}" y="${pStartY - 10}" width="${40 * (cell + gap) + 19}" height="${40 * (cell + gap) + 19}" rx="12" fill="none" stroke="${t.border}" stroke-width="1.5"/>
    ${rects.join('')}
    ${gridRects.join('')}
    <g clip-path="url(#gridClip)">
      <rect class="sweep" x="${gStartX}" y="${gStartY}" width="110" height="${totalRows * (gCell + gGap)}" fill="url(#shine)"/>
    </g>
    <text x="${gStartX}" y="302" font-size="21" font-weight="700" class="fg">${esc(config.role)}</text>
    <text x="${gStartX}" y="336" font-size="14.5" class="muted">${esc(config.location)}  ·  @${esc(config.username)}  ·  ${esc(config.subline)}</text>
    <rect class="badge-bg" x="${gStartX}" y="354" width="318" height="28" rx="6"/>
    <circle cx="${gStartX + 16}" cy="368" r="4.5" fill="${t.accent}"/>
    <text x="${gStartX + 30}" y="372.5" font-size="12" font-weight="700" class="acc">AVAILABLE FOR HIRE · JAN 2027</text>
  `;

  return buildSvg({
    w: 1280,
    h: 420,
    title: `${config.fullName} — ${config.role}`,
    textForFont: `${config.role}${config.location}@${config.username}${config.subline}AVAILABLE FOR HIRE JAN 2027`,
    css,
    body,
    theme,
  });
}

// 2. IMPACT METRICS STRIP (1280x112)
async function renderImpact(theme) {
  const t = config.colors[theme];
  const cardW = 286, gap = 20, startX = 38;
  const items = config.impact.map((m, i) => {
    const x = startX + i * (cardW + gap);
    const d = (0.1 + i * 0.12).toFixed(2);
    return `
      <g class="imp" style="animation-delay:${d}s">
        <rect class="surf" x="${x}" y="20" width="${cardW}" height="72" rx="10"/>
        <rect x="${x}" y="20" width="5" height="72" rx="2" fill="${t.ramp[Math.min(4, 2 + (i % 3))]}"/>
        <text x="${x + 22}" y="56" font-size="26" font-weight="700" class="fg">${esc(m.value)}</text>
        <text x="${x + 22}" y="77" font-size="12" class="muted">${esc(m.label.toUpperCase())}</text>
      </g>
    `;
  });
  const css = `
    .imp { opacity: 1; animation: slideImp 12s ease-out infinite; }
    @keyframes slideImp { 0% { opacity: 0; transform: translateY(10px); } 12%, 86% { opacity: 1; transform: translateY(0); } 95% { opacity: 0; transform: translateY(10px); } 100% { opacity: 1; transform: translateY(0); } }
  `;
  return buildSvg({
    w: 1280,
    h: 112,
    title: 'Key Production Impact',
    textForFont: config.impact.map(m => m.value + m.label.toUpperCase()).join(''),
    css,
    body: items.join(''),
    theme,
  });
}

// 3. ABOUT / EXPERIENCE LOG (1280x294)
async function renderAbout(theme) {
  const t = config.colors[theme];
  const entries = config.about;
  const lineTop = 76, stepY = 43;
  const rows = entries.map((e, i) => {
    const hash = hashStr(e.message + e.date).slice(0, 7);
    const y = lineTop + i * stepY;
    const d = (0.2 + i * 0.28).toFixed(2);
    const headTag = i === 0 ? `  <tspan fill="${t.accent}" font-weight="700">(HEAD -&gt; main)</tspan>` : '';
    return `
      <g class="commit" style="animation-delay:${d}s">
        <rect x="44" y="${y - 10}" width="12" height="12" rx="3" fill="${i === 0 ? t.ramp[4] : t.ramp[3]}"/>
        <text x="74" y="${y}" font-size="13.5" font-weight="700" class="acc">${esc(hash)}</text>
        <text x="152" y="${y}" font-size="14.5" class="fg">${esc(e.message)}${headTag}</text>
        <text x="1236" y="${y}" font-size="13" text-anchor="end" class="muted">${esc(e.date)}</text>
      </g>
    `;
  });
  const branchLen = stepY * (entries.length - 1);
  const css = `
    .branch { stroke-dasharray: ${branchLen}; stroke-dashoffset: 0; animation: drawLine 12s ease-in-out infinite; }
    .commit { opacity: 1; animation: showCommit 12s ease-in-out infinite; }
    @keyframes drawLine { 0% { stroke-dashoffset: ${branchLen}; } 18%, 85% { stroke-dashoffset: 0; } 95% { stroke-dashoffset: ${branchLen}; } 100% { stroke-dashoffset: 0; } }
    @keyframes showCommit { 0% { opacity: 0; } 10%, 86% { opacity: 1; } 95% { opacity: 0; } 100% { opacity: 1; } }
  `;
  const body = `
    <text x="38" y="38" font-size="13.5" font-weight="700" class="muted">$ git log --graph --oneline  //  EXPERIENCE, EDUCATION &amp; CREDENTIALS</text>
    <line class="branch" x1="50" y1="${lineTop - 4}" x2="50" y2="${lineTop + branchLen - 4}" stroke="${t.ramp[2]}" stroke-width="3" stroke-linecap="round"/>
    ${rows.join('')}
  `;
  return buildSvg({
    w: 1280,
    h: 294,
    title: 'Experience & Credentials Timeline',
    textForFont: `$ git log --graph --oneline // EXPERIENCE, EDUCATION & CREDENTIALS (HEAD -> main)${entries.map(e => e.message + e.date + hashStr(e.message + e.date).slice(0, 7)).join('')}`,
    css,
    body,
    theme,
  });
}

// 4. STACK (8 square tiles x 2 rows = 16 tools)
async function renderStack(theme) {
  const t = config.colors[theme];
  const cols = 8, tileW = 140, tileH = 110, gapX = 12, gapY = 14, startX = 38, startY = 62;
  const tiles = config.stack.slice(0, 16).map((item, i) => {
    const x = startX + (i % cols) * (tileW + gapX);
    const y = startY + Math.floor(i / cols) * (tileH + gapY);
    const d = (i * 0.07).toFixed(2);
    return `
      <g class="tile" style="animation-delay:${d}s;transform-origin:${x + tileW / 2}px ${y + tileH / 2}px">
        <rect class="surf" x="${x}" y="${y}" width="${tileW}" height="${tileH}" rx="10"/>
        ${renderIcon(item.slug, x + tileW / 2 - 20, y + 20, 40, t.accent)}
        <text x="${x + tileW / 2}" y="${y + 88}" font-size="13" font-weight="600" text-anchor="middle" class="fg">${esc(item.name)}</text>
      </g>
    `;
  });
  const css = `
    .tile { opacity: 1; animation: flipIn 12s ease-in-out infinite; }
    @keyframes flipIn { 0% { opacity: 0; transform: scale(0.78); } 10%, 86% { opacity: 1; transform: scale(1); } 95% { opacity: 0; transform: scale(0.78); } 100% { opacity: 1; transform: scale(1); } }
  `;
  return buildSvg({
    w: 1280,
    h: 316,
    title: 'Core Technical Stack',
    textForFont: `CORE ENGINEERING STACK // 16 TECHNOLOGIES${config.stack.map(s => s.name).join('')}`,
    css,
    body: `<text x="38" y="38" font-size="13.5" font-weight="700" class="muted">CORE ENGINEERING STACK // 16 TECHNOLOGIES</text>${tiles.join('')}`,
    theme,
  });
}

// 5. STATS (630x310)
async function renderStats(theme, data) {
  const t = config.colors[theme];
  const s = data.stats;
  const metrics = [
    { label: 'Commits', value: s.commits },
    { label: 'PRs', value: s.prs },
    { label: 'Issues', value: s.issues },
    { label: 'Stars', value: s.stars },
    { label: 'Repos', value: s.repos },
  ];
  const maxLog = Math.max(...metrics.map(m => Math.log10(m.value + 1)), 1);
  const maxBlocks = 10, bW = 68, bH = 14, bGap = 4, baseY = 250, startX = 64, stepX = 108;
  const towers = metrics.map((m, i) => {
    const count = m.value === 0 ? 1 : Math.max(1, Math.round((Math.log10(m.value + 1) / maxLog) * maxBlocks));
    const x = startX + i * stepX;
    const blocks = [];
    for (let b = 0; b < count; b++) {
      const y = baseY - (b + 1) * (bH + bGap);
      const colorIdx = Math.min(4, Math.max(1, Math.ceil(((b + 1) / maxBlocks) * 4)));
      const d = (i * 0.12 + b * 0.05).toFixed(2);
      blocks.push(`<rect class="blk" x="${x}" y="${y}" width="${bW}" height="${bH}" rx="3" fill="${t.ramp[colorIdx]}" style="animation-delay:${d}s"/>`);
    }
    return `
      ${blocks.join('')}
      <text x="${x + bW / 2}" y="${baseY - count * (bH + bGap) - 8}" font-size="14" font-weight="700" text-anchor="middle" class="fg">${esc(m.value)}</text>
      <text x="${x + bW / 2}" y="276" font-size="12.5" text-anchor="middle" class="muted">${esc(m.label)}</text>
    `;
  });
  const css = `.blk { opacity: 1; animation: dropBlk 12s ease-out infinite; } @keyframes dropBlk { 0% { opacity: 0; transform: translateY(-24px); } 10%, 86% { opacity: 1; transform: translateY(0); } 95% { opacity: 0; transform: translateY(8px); } 100% { opacity: 1; transform: translateY(0); } }`;
  return buildSvg({
    w: 630,
    h: 310,
    title: 'GitHub Stats',
    textForFont: `GITHUB STATS // LOG SCALE Sample data${metrics.map(m => m.label + m.value).join('')}`,
    css,
    body: `<text x="32" y="38" font-size="13.5" font-weight="700" class="muted">GITHUB STATS // LOG SCALE</text>${sampleBadge(514, 21, data.isSample, t)}${towers.join('')}`,
    theme,
  });
}

// 6. LANGUAGES (630x310)
async function renderLanguages(theme, data) {
  const t = config.colors[theme];
  const langs = data.languages.slice(0, 5);
  const sumPct = langs.reduce((s, l) => s + l.pct, 0) || 1;
  const cells = [];
  langs.forEach((l, li) => {
    const n = Math.round((l.pct / sumPct) * 100);
    for (let k = 0; k < n && cells.length < 100; k++) cells.push({ color: t.ramp[Math.min(4, 4 - (li % 4))] });
  });
  while (cells.length < 100) cells.push({ color: t.ramp[0] });
  const cSize = 18, cGap = 3, gx = 34, gy = 64;
  const grid = cells.map((c, idx) => `<rect class="lsq" x="${gx + (idx % 10) * (cSize + cGap)}" y="${gy + Math.floor(idx / 10) * (cSize + cGap)}" width="${cSize}" height="${cSize}" rx="3" fill="${c.color}" style="animation-delay:${(idx * 0.014).toFixed(3)}s"/>`);
  const legend = langs.map((l, i) => {
    const y = 84 + i * 36;
    return `<rect x="282" y="${y - 12}" width="14" height="14" rx="3" fill="${t.ramp[Math.min(4, 4 - (i % 4))]}"/><text x="306" y="${y}" font-size="14" font-weight="600" class="fg">${esc(l.name)}</text><text x="594" y="${y}" font-size="13.5" text-anchor="end" class="muted">${esc(l.pct)}%</text>`;
  });
  const css = `.lsq { opacity: 1; animation: fillSq 12s ease-in-out infinite; } @keyframes fillSq { 0% { opacity: 0.16; } 14%, 86% { opacity: 1; } 95% { opacity: 0.16; } 100% { opacity: 1; } }`;
  return buildSvg({
    w: 630,
    h: 310,
    title: 'Languages',
    textForFont: `LANGUAGES // 10×10 GRID Sample data%${langs.map(l => l.name + l.pct).join('')}`,
    css,
    body: `<text x="32" y="38" font-size="13.5" font-weight="700" class="muted">LANGUAGES // 10×10 GRID</text>${sampleBadge(514, 21, data.isSample, t)}${grid.join('')}${legend.join('')}`,
    theme,
  });
}

function computeStreaks(calendar) {
  const days = calendar.weeks.flatMap(w => w.contributionDays).sort((a, b) => a.date.localeCompare(b.date));
  let longest = 0, longStart = '', longEnd = '', cur = 0, curStart = '';
  for (const d of days) {
    if (d.contributionCount > 0) {
      if (cur === 0) curStart = d.date;
      cur++;
      if (cur > longest) { longest = cur; longStart = curStart; longEnd = d.date; }
    } else cur = 0;
  }
  let active = 0;
  for (let i = days.length - 1; i >= 0; i--) {
    if (days[i].contributionCount > 0) active++;
    else if (i < days.length - 1) break;
  }
  return { longest, longStart, longEnd, active };
}

// 7. STREAK (1280x264)
async function renderStreak(theme, data) {
  const t = config.colors[theme];
  const { longest, longStart, longEnd, active } = computeStreaks(data.calendar);
  const lvlMap = { NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4 };
  const cell = 13, gap = 3, gx = 36, gy = 72;
  const squares = [];
  let sIdx = 0;
  data.calendar.weeks.slice(-52).forEach((w, wi) => {
    w.contributionDays.forEach((d, di) => {
      const x = gx + wi * (cell + gap), y = gy + di * (cell + gap);
      if (longest > 0 && d.date >= longStart && d.date <= longEnd) {
        squares.push(`<rect class="stk" x="${x}" y="${y}" width="${cell}" height="${cell}" rx="2.5" fill="${t.ramp[4]}" style="animation-delay:${(0.25 + (sIdx++) * 0.05).toFixed(2)}s"/>`);
      } else {
        squares.push(`<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="2.5" fill="${t.ramp[lvlMap[d.contributionLevel] ?? 0]}"/>`);
      }
    });
  });
  const px = 900;
  const css = `.stk { opacity: 1; animation: glowStk 12s ease-in-out infinite; } @keyframes glowStk { 0%, 10% { fill: ${t.ramp[1]}; } 24%, 84% { fill: ${t.ramp[4]}; } 95% { fill: ${t.ramp[1]}; } 100% { fill: ${t.ramp[4]}; } }`;
  const body = `
    <text x="36" y="38" font-size="13.5" font-weight="700" class="muted">CONTRIBUTION CALENDAR // FULL YEAR</text>
    ${sampleBadge(1160, 20, data.isSample, t)}
    ${squares.join('')}
    <line x1="876" y1="62" x2="876" y2="224" stroke="${t.border}" stroke-width="1.5"/>
    <text x="${px}" y="92" font-size="12" class="muted">TOTAL CONTRIBUTIONS</text>
    <text x="${px}" y="122" font-size="26" font-weight="700" class="fg">${esc(data.calendar.totalContributions)}</text>
    <text x="${px}" y="158" font-size="12" class="muted">CURRENT STREAK</text>
    <text x="${px}" y="182" font-size="18" font-weight="700" class="acc">${esc(active)} days</text>
    <text x="${px}" y="208" font-size="12" class="muted">LONGEST STREAK</text>
    <text x="${px}" y="232" font-size="15.5" font-weight="700" class="fg">${esc(longest)} days <tspan font-size="11" class="muted">(${esc(longStart)} → ${esc(longEnd)})</tspan></text>
  `;
  return buildSvg({
    w: 1280,
    h: 264,
    title: 'Contribution Streak',
    textForFont: `CONTRIBUTION CALENDAR // FULL YEAR Sample data TOTAL CONTRIBUTIONS CURRENT LONGEST days →${data.calendar.totalContributions}${active}${longest}${longStart}${longEnd}`,
    css,
    body,
    theme,
  });
}

// 8. PROJECTS HEADING & 8 PROFESSIONAL PROJECT CARDS (630x216)
async function renderProjectsHeading(theme) {
  const t = config.colors[theme];
  const body = `
    <rect x="34" y="29" width="12" height="12" rx="3" fill="${t.ramp[4]}"/>
    <text x="58" y="41" font-size="15" font-weight="700" class="fg">FEATURED BUILDS &amp; PUBLIC REPOSITORIES</text>
    <text x="1244" y="41" font-size="13" text-anchor="end" class="muted">${config.projects.length} selected projects</text>
  `;
  return buildSvg({ w: 1280, h: 70, title: 'Projects Heading', textForFont: `FEATURED BUILDS & PUBLIC REPOSITORIES ${config.projects.length} selected projects`, css: '', body, theme });
}

async function renderProjectCard(theme, p, idx) {
  const t = config.colors[theme];
  const isFeat = p.badge === 'FEATURED BUILD';
  const badgeW = isFeat ? 124 : 106;
  const lines = wrapText(p.description, 56);
  const tagNodes = [];
  let tx = 30;
  for (const tag of p.tags.slice(0, 3)) {
    const tw = Math.max(54, tag.length * 7.8 + 18);
    tagNodes.push(`<rect class="surf" x="${tx}" y="166" width="${tw}" height="24" rx="5"/><text x="${tx + tw / 2}" y="182" font-size="11" text-anchor="middle" class="muted">${esc(tag)}</text>`);
    tx += tw + 8;
  }
  const barSq = [0, 1, 2, 3].map(i => `<rect class="psq" x="${532 + i * 18}" y="26" width="12" height="12" rx="2.5" fill="${t.ramp[i + 1]}" style="animation-delay:${(idx * 0.08 + i * 0.07).toFixed(2)}s"/>`).join('');
  const css = `.psq { opacity: 1; animation: pulseSq 12s ease-in-out infinite; } @keyframes pulseSq { 0% { opacity: 0.2; } 14%, 86% { opacity: 1; } 95% { opacity: 0.2; } 100% { opacity: 1; } }`;

  const body = `
    <rect class="${isFeat ? 'badge-bg' : 'surf'}" x="30" y="21" width="${badgeW}" height="21" rx="5"/>
    <text x="${30 + badgeW / 2}" y="35" font-size="9.5" font-weight="700" text-anchor="middle" fill="${isFeat ? t.accent : t.secondary}">${esc(p.badge)}</text>
    ${barSq}
    <text x="30" y="72" font-size="18.5" font-weight="700" class="fg">${esc(p.name)}</text>
    <text x="30" y="98" font-size="12.5" class="muted">${esc(lines[0] || '')}</text>
    ${lines[1] ? `<text x="30" y="116" font-size="12.5" class="muted">${esc(lines[1])}</text>` : ''}
    <circle cx="37" cy="144" r="5.5" fill="${p.languageColor}"/>
    <text x="50" y="148.5" font-size="12.5" font-weight="600" class="fg">${esc(p.language)}</text>
    <text x="598" y="148.5" font-size="11.5" font-weight="600" text-anchor="end" class="acc">${esc(p.metric || '')}</text>
    ${tagNodes.join('')}
  `;

  return buildSvg({
    w: 630,
    h: 214,
    title: `Project: ${p.name}`,
    textForFont: `${p.badge}${p.name}${p.description}${p.language}${p.metric || ''}${p.tags.join('')}`,
    css,
    body,
    theme,
  });
}

// 9. LINK CARD (300x84)
async function renderLinkCard(theme, link) {
  const t = config.colors[theme];
  const body = `
    <rect class="badge-bg" x="20" y="20" width="44" height="44" rx="10"/>
    ${renderIcon(link.slug, 30, 30, 24, t.accent)}
    <text x="78" y="38" font-size="15.5" font-weight="700" class="fg">${esc(link.label)}</text>
    <text x="78" y="57" font-size="11.5" class="muted">${esc(link.handle)}</text>
  `;
  return buildSvg({ w: 300, h: 84, title: `${link.label} — ${link.handle}`, textForFont: `${link.label}${link.handle}`, css: '', body, theme });
}

// 10. FOOTER (1280x94)
async function renderFooter(theme) {
  const t = config.colors[theme];
  const totalSq = 28;
  const bar = [];
  for (let i = 0; i < totalSq; i++) {
    const shade = t.ramp[Math.min(4, 1 + Math.floor((i / totalSq) * 4))];
    bar.push(`<rect class="fsq" x="${340 + i * 22}" y="40" width="16" height="16" rx="3" fill="${shade}" style="animation-delay:${(0.15 + i * 0.055).toFixed(2)}s"/>`);
  }
  const css = `.fsq { opacity: 1; animation: fFill 12s ease-in-out infinite; } @keyframes fFill { 0% { opacity: 0.14; } 18%, 85% { opacity: 1; } 95% { opacity: 0.14; } 100% { opacity: 1; } }`;
  return buildSvg({
    w: 1280,
    h: 94,
    title: 'Footer — Everything up-to-date',
    textForFont: '$ git push origin main Everything up-to-date',
    css,
    body: `<text x="38" y="53" font-size="15" font-weight="700" class="fg">$ git push origin main</text>${bar.join('')}<text x="1242" y="53" font-size="14" font-weight="700" text-anchor="end" class="acc">Everything up-to-date</text>`,
    theme,
  });
}

function pic(base, alt, width) {
  return `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${base}-dark.svg"><img alt="${esc(alt)}" src="profile/cards/${base}-light.svg" width="${width}"></picture>`;
}

async function main() {
  const data = loadData();
  const portrait = await loadPortraitGrid();
  const written = [];
  const save = (name, svg) => {
    fs.writeFileSync(path.join(cardsDir, `${name}.svg`), svg, 'utf8');
    written.push(`${name}.svg`);
  };

  for (const theme of ['light', 'dark']) {
    save(`header-${theme}`, await renderHeader(theme, portrait));
    save(`impact-${theme}`, await renderImpact(theme));
    save(`about-${theme}`, await renderAbout(theme));
    save(`stack-${theme}`, await renderStack(theme));
    save(`stats-${theme}`, await renderStats(theme, data));
    save(`languages-${theme}`, await renderLanguages(theme, data));
    save(`streak-${theme}`, await renderStreak(theme, data));
    save(`projects-heading-${theme}`, await renderProjectsHeading(theme));
    for (let i = 0; i < config.projects.length; i++) {
      save(`project-${i + 1}-${theme}`, await renderProjectCard(theme, config.projects[i], i));
    }
    for (let i = 0; i < config.links.length; i++) {
      save(`link-${i + 1}-${theme}`, await renderLinkCard(theme, config.links[i]));
    }
    save(`footer-${theme}`, await renderFooter(theme));
  }

  const projectRows = [];
  for (let i = 0; i < config.projects.length; i += 2) {
    const a = config.projects[i];
    const b = config.projects[i + 1];
    const row = [`<a href="${a.url}">${pic(`project-${i + 1}`, a.name, '49%')}</a>`];
    if (b) row.push(`<a href="${b.url}">${pic(`project-${i + 2}`, b.name, '49%')}</a>`);
    projectRows.push(row.join(' '));
  }

  const readme = `<div align="center">

${pic('header', `${config.fullName} — ${config.role}`, '100%')}

${pic('impact', 'Key production impact metrics', '100%')}

${pic('about', 'Experience, education and credentials timeline', '100%')}

${pic('stack', 'Core technical stack', '100%')}

${pic('stats', 'GitHub stats', '49%')} ${pic('languages', 'Top languages', '49%')}

${pic('streak', 'Contribution calendar and streak', '100%')}

${pic('projects-heading', 'Featured builds and public repositories', '100%')}

${projectRows.join('\n\n')}

<a href="${config.links[0].url}">${pic('link-1', config.links[0].label, '23%')}</a> <a href="${config.links[1].url}">${pic('link-2', config.links[1].label, '23%')}</a> <a href="${config.links[2].url}">${pic('link-3', config.links[2].label, '23%')}</a> <a href="${config.links[3].url}">${pic('link-4', config.links[3].label, '23%')}</a>

${pic('footer', 'git push origin main — Everything up-to-date', '100%')}

</div>
`;
  fs.writeFileSync(path.join(rootDir, 'README.md'), readme, 'utf8');

  const renderBlock = (theme) => {
    const pPairs = [];
    for (let i = 0; i < config.projects.length; i += 2) {
      pPairs.push(`<div class="pair"><img src="../profile/cards/project-${i + 1}-${theme}.svg" alt="project ${i + 1}" />${config.projects[i + 1] ? `<img src="../profile/cards/project-${i + 2}-${theme}.svg" alt="project ${i + 2}" />` : ''}</div>`);
    }
    return `
    <div class="col ${theme}">
      <h2>${theme.toUpperCase()} MODE</h2>
      <img src="../profile/cards/header-${theme}.svg" class="full" alt="header" />
      <img src="../profile/cards/impact-${theme}.svg" class="full" alt="impact" />
      <img src="../profile/cards/about-${theme}.svg" class="full" alt="about" />
      <img src="../profile/cards/stack-${theme}.svg" class="full" alt="stack" />
      <div class="pair">
        <img src="../profile/cards/stats-${theme}.svg" alt="stats" />
        <img src="../profile/cards/languages-${theme}.svg" alt="languages" />
      </div>
      <img src="../profile/cards/streak-${theme}.svg" class="full" alt="streak" />
      <img src="../profile/cards/projects-heading-${theme}.svg" class="full" alt="projects heading" />
      ${pPairs.join('\n      ')}
      <div class="quad">
        <img src="../profile/cards/link-1-${theme}.svg" alt="link 1" />
        <img src="../profile/cards/link-2-${theme}.svg" alt="link 2" />
        <img src="../profile/cards/link-3-${theme}.svg" alt="link 3" />
        <img src="../profile/cards/link-4-${theme}.svg" alt="link 4" />
      </div>
      <img src="../profile/cards/footer-${theme}.svg" class="full" alt="footer" />
    </div>`;
  };

  const previewHtml = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>${esc(config.username)} — Pro Profile Preview</title>
<style>
  body { margin: 0; font-family: system-ui, sans-serif; background: #e5e7eb; padding: 20px; }
  h1 { text-align: center; font-size: 18px; margin: 0 0 16px; color: #0f172a; }
  .wrap { display: flex; flex-wrap: wrap; gap: 24px; justify-content: center; }
  .col { width: 896px; padding: 20px; border-radius: 14px; display: flex; flex-direction: column; gap: 10px; box-sizing: border-box; }
  .col.light { background: #ffffff; border: 1px solid #d0d7de; color: #0f172a; }
  .col.dark { background: #010409; border: 1px solid #30363d; color: #f0f6fc; }
  h2 { margin: 0 0 4px; font-size: 12px; letter-spacing: 0.1em; opacity: 0.7; }
  img.full { width: 100%; display: block; }
  .pair { display: flex; justify-content: space-between; gap: 2%; }
  .pair img { width: 49%; display: block; }
  .quad { display: flex; justify-content: space-between; gap: 2%; }
  .quad img { width: 23.5%; display: block; }
</style>
</head>
<body>
  <h1>GitHub Profile README Preview — @${esc(config.username)} (Executive Slate &amp; Emerald Edition)</h1>
  <div class="wrap">${renderBlock('light')}${renderBlock('dark')}</div>
</body>
</html>`;
  fs.writeFileSync(path.join(rootDir, 'preview', 'index.html'), previewHtml, 'utf8');
  console.log(`Rendered ${written.length} SVGs, README.md, and preview/index.html (projects=${config.projects.length}, isSample=${data.isSample}).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
