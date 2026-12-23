// PROTOTYPE, throwaway. The CV page as one HTML string: variant A|B|C, length short|normal|long, rings bleed|inside|none.
import { readFileSync } from 'node:fs';

const data = (file, type) => `data:${type};base64,${readFileSync(new URL(file, import.meta.url)).toString('base64')}`;
const faces = [[400, 'normal'], [400, 'italic'], [500, 'normal'], [600, 'normal'], [700, 'normal']]
  .map(([w, s]) => `@font-face{font-family:Hanken;font-weight:${w};font-style:${s};src:url(${data(`fonts/hanken-grotesk-latin-${w}-${s}.woff2`, 'font/woff2')})}`).join('');
const photo = data('photo-square.jpg', 'image/jpeg');

export const VARIANTS = { A: 'Career first', B: 'Skills first', C: 'Now, then before' };

// stress the layout without touching the content files
function resize(c, length) {
  const x = structuredClone(c);
  if (length === 'short') x.experience.forEach((j, i) => { j.bullets = i ? [] : j.bullets.slice(0, 2); });
  if (length === 'long') {
    const more = (n) => Array.from({ length: n }, (_, i) => `Added line ${i + 1} to see how the page behaves when this role grows over the years.`);
    x.experience.forEach((j) => { j.bullets = [...j.bullets, ...more(Math.max(0, 6 - j.bullets.length))]; });
    x.experience.splice(3, 0, { role: 'Added role', org: 'Added company', from: '2019', to: '2020', line: 'An extra role.', bullets: more(5) });
  }
  return x;
}

const dates = (j) => `<span class="yr">${j.from} to ${j.to}</span>`;
const list = (l) => (l.length ? `<ul>${l.map((b) => `<li>${b}</li>`).join('')}</ul>` : '');
const item = (title, j, inner = '', cls = '') => `<div class="job ${cls}"><h3>${title} ${dates(j)}</h3>${inner}</div>`;
const section = (title, inner) => `<section><h2>${title}</h2>${inner}</section>`;
const timeline = (jobs, render) => `<div class="tl">${jobs.map(render).join('')}</div>`;
const full = (j) => item(`${j.role}, ${j.org}`, j, list(j.bullets), j.to === 'now' ? 'now' : '');
const experience = (c) => section('Experience', timeline(c.experience, full));
const education = (c) => section('Education', timeline(c.education, (e) => item(`${e.title}, ${e.school}`, e)) + `<p class="lang">Languages: ${c.languages}</p>`);

function rings(mode, size, gap) {
  if (mode === 'none') return '';
  return [1, 2, 3, 4, 5].map((n) => {
    const r = mode === 'bleed' ? n * (size * 0.08 + n * size * 0.011) : n * gap;
    // solid tints in place of opacity, so no printer has to blend
    return `<i style="inset:-${r.toFixed(2)}mm;border-color:color-mix(in srgb,#2c5a48 ${80 - n * 13}%,#fff)"></i>`;
  }).join('');
}
const link = (x) => `<a href="${x.includes('@') ? 'mailto:' : 'https://'}${x}">${x}</a>`;
// two to a line, so no separator is left dangling at a line end
const contact = (c) => `<p class="contact">${[c.contact.slice(0, 2), c.contact.slice(2)].map((l) => l.map(link).join(' · ')).join('<br>')}</p>`;
const portrait = (mode, size, gap) => `<div class="rings">${rings(mode, size, gap)}<img src="${photo}" alt="Portrait of Vic van Cooten"></div>`;

const big = (c, r) => `<header class="hd big"><h1>${c.name[0]}<br>${c.name[1]}</h1><p class="role">${c.headline}</p>${contact(c)}${portrait(r, 40, 2.3)}</header>`;
const small = (c, r) => `<header class="hd small"><h1>${c.name.join(' ')}</h1><p class="role">${c.headline}</p>${contact(c)}${portrait(r, 20, 1.5)}</header>`;

const body = {
  A: (c, r) => big(c, r) + `<main><p class="lead">${c.summary}</p>${experience(c)}${section('Skills', `<p>${c.skills}</p>`)}${education(c)}</main>`,
  B: (c, r) => big(c, r) + `<main><p class="lead">${c.summary}</p>${section('Skills', c.skillGroups.map(([k, v]) => `<p class="group"><b>${k}:</b> ${v}</p>`).join(''))}${experience(c)}${education(c)}</main>`,
  C: (c, r) => {
    const [now, ...before] = c.experience;
    return small(c, r) + `<main class="tight"><p class="lead">${c.summary}</p>
      ${section('Now', timeline([now], full))}
      ${section('Before', timeline(before, (j) => item(`${j.role}, ${j.org}`, j, j.line ? `<p>${j.line}</p>` : '')))}
      ${section('Skills', `<p>${c.skills}</p>`)}${education(c)}</main>`;
  },
};

export function html(content, { variant, length, ringMode }) {
  const c = resize(content, length);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>CV ${c.name.join(' ')}</title><style>${faces}
@page{size:A4;margin:15mm 0 15mm}
@page :first{margin-top:0}
:root{--pine:#2c5a48;--ink:#161616;--soft:#5c5c5c}
*{box-sizing:border-box;margin:0;padding:0}
body{width:210mm;font:400 10.2pt/1.48 Hanken,sans-serif;color:var(--ink);background:#fff}
a{color:inherit;text-decoration:none}
/* Chromium paints positioned boxes last and writes the file in paint order: position everything, so it stays in reading order */
:where(header,main,section,div,h1,h2,h3,p,ul){position:relative}
h1{font-weight:600;letter-spacing:-.04em;line-height:.94;color:color-mix(in srgb,var(--pine),#000 45%)}
h2{font-weight:600;font-size:15pt;letter-spacing:-.025em;line-height:1.1;color:var(--pine);margin:7.5mm 0 3.5mm;break-after:avoid}
h3{font-weight:600;font-size:11pt;line-height:1.35}
.yr{font-weight:400;font-size:9.6pt;color:var(--soft);white-space:nowrap;margin-left:1.5mm}
/* the header spans the paper and clips, so rings that run off the edge never shrink the page */
.hd{position:relative;overflow:hidden;padding-left:20mm}
.hd.big{height:84mm;padding-top:19mm}
.hd.big h1{font-size:47pt;margin-left:-.045em}
.hd.big .role{margin-top:6mm}
.hd.small{height:55mm;padding-top:17mm}
.hd.small h1{font-size:30pt}
.hd.small .role{margin-top:3mm}
.role{font-size:11.5pt;font-weight:500}
.contact{color:var(--soft);max-width:112mm;margin-top:1mm}
.rings{position:absolute;right:22mm;top:17mm;width:40mm;height:40mm}
.small .rings{right:24mm;top:13mm;width:28mm;height:28mm}
.rings i{position:absolute;border-radius:50%;border:.28mm solid}
.rings img{position:absolute;inset:0;width:100%;height:100%;border-radius:50%;object-fit:cover}
main{padding:0 22mm 0 20mm}
.lead{font-size:11.6pt;line-height:1.45;max-width:160mm}
.tl{position:relative}
.job{position:relative;padding:0 0 4mm 7.5mm;break-inside:avoid}
.job:last-child{padding-bottom:0}
.job::before{content:"";position:absolute;left:1.33mm;top:2.6mm;bottom:-2.2mm;width:.34mm;background:var(--pine)}
.job:last-child::before{display:none}
.job::after{content:"";position:absolute;left:0;top:1mm;width:3mm;height:3mm;border-radius:50%;background:#fff;border:.5mm solid var(--pine)}
.job.now::after{background:var(--pine)}
ul{list-style:none}
li{position:relative;padding-left:3.6mm;margin-top:.6mm;break-inside:avoid}
li::before{content:"";position:absolute;left:0;top:.7em;width:1.8mm;height:.25mm;background:var(--ink)}
.tight h2{margin:5.5mm 0 3mm}.tight .job{padding-bottom:3mm}.tight .job:last-child{padding-bottom:0}.tight .lang{margin-top:3mm}
.group{margin-top:.8mm}.group b{font-weight:600}
.lang{margin-top:4mm}
section:last-child{break-inside:avoid}
</style></head><body>${body[variant](c, ringMode)}</body></html>`;
}
