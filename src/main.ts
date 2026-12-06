import '@fontsource/vt323';
import '@fontsource/monoton';
import '@fontsource/press-start-2p';
import '@fontsource-variable/orbitron';
import '@fontsource/mr-dafoe';
import '@fontsource/chakra-petch/400.css';
import '@fontsource/chakra-petch/600.css';
import '@fontsource/dela-gothic-one/latin-400.css';

import { RetroScene } from './scene';
import { Synthwave, TRACKS } from './audio';
import { NeonDriftGame } from './game';
import { CyberFighterGame } from './fighter-game';
import { ArcadeRoomScene } from './arcade-room';
import { CABINETS, isPlayableGameId, type CabinetId, type PlayableGameId } from './arcade-catalog';
import {
  escapeHtml,
  fetchAllLeaderboards,
  getStoredNick,
  submitLeaderboardReplay,
  type AllLeaderboards,
  type LeaderboardSnapshot,
  type RunReplayPayload,
} from './leaderboard';
import { profile, stack, projects, categories, contactIcons, type Icon, type Project } from './data';
import { i18n, type Lang } from './i18n';

const $ = <T extends HTMLElement = HTMLElement>(s: string, el: ParentNode = document) => el.querySelector<T>(s)!;
const $$ = <T extends HTMLElement = HTMLElement>(s: string, el: ParentNode = document) => [...el.querySelectorAll<T>(s)];
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const svg = (i: Icon, cls = 'ico') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${i.path}"/></svg>`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* ================= LANGUAGE STATE ================= */
let lang: Lang = localStorage.getItem('lang') === 'en' ? 'en' : 'pt';
const T = () => i18n[lang];

/* ================= SCENE + AUDIO ================= */
let scene: RetroScene | null = null;
try {
  scene = new RetroScene($<HTMLCanvasElement>('#bg'));
  if (reduced) scene.frozen = true;
} catch (e) {
  console.warn('WebGL indisponível', e);
  document.body.classList.add('no-webgl');
}
const synth = new Synthwave();
synth.onTrackChange = () => syncSoundUI();

/* ================= TOAST ================= */
let toastT = 0;
function toast(msg: string) {
  const t = $('#toast');
  t.innerHTML = msg;
  t.classList.add('show');
  clearTimeout(toastT);
  toastT = window.setTimeout(() => t.classList.remove('show'), 2800);
}

/* ================= SOUND + WALKMAN MUSIC DECK ================= */
const soundBtn = $<HTMLButtonElement>('#btn-sound');
const deckBtn = $<HTMLButtonElement>('#btn-deck');
const gameSoundBtn = $<HTMLButtonElement>('#g-sound');
const deckEl = $('#music-deck');
const deckPlayBtn = $<HTMLButtonElement>('#deck-play');
const deckVolInput = $<HTMLInputElement>('#deck-vol');
const deckVolVal = $('#deck-vol-val');
const deckVizBars = $$('#deck-viz i');

function syncSoundUI() {
  const on = synth.playing;
  const tr = synth.getTrack();
  const c = T();
  soundBtn.setAttribute('aria-pressed', String(on));
  gameSoundBtn.setAttribute('aria-pressed', String(on));
  $('.tool-label', soundBtn).textContent = on ? c.tools.soundOn : c.tools.soundOff;
  gameSoundBtn.textContent = on ? `♪ ${c.tools.soundOn}` : `♪ ${c.tools.soundOff}`;
  document.body.classList.toggle('music', on);

  deckEl.classList.toggle('playing', on);
  deckEl.style.setProperty('--deck-accent', tr.accent);
  deckEl.style.setProperty('--reel-dur', `${(180 / tr.bpm).toFixed(2)}s`);
  $('#deck-status').textContent = on ? c.deck.playing : c.deck.stopped;
  $('#deck-now').textContent = tr.title;
  $('#deck-genre').textContent = `${tr.artist} · ${tr.genre}`;
  $('#deck-bpm').textContent = `${tr.bpm} BPM`;
  deckPlayBtn.textContent = on ? c.deck.pause : c.deck.play;
  $$<HTMLButtonElement>('.deck-track', deckEl).forEach((b, idx) => {
    const active = idx === synth.getTrackIndex();
    b.classList.toggle('active', active);
    b.setAttribute('aria-current', active ? 'true' : 'false');
  });
}

async function setSound(on: boolean) {
  if (on) await synth.start();
  else synth.stop();
  syncSoundUI();
}

function setDeckOpen(open: boolean) {
  deckEl.hidden = !open;
  deckBtn.setAttribute('aria-expanded', String(open));
  deckBtn.setAttribute('aria-pressed', String(open));
  if (open) syncSoundUI();
}

function renderDeckList() {
  $('#deck-title').textContent = T().deck.title;
  $('#deck-vol-label').textContent = T().deck.vol;
  $('#deck-list-head').textContent = T().deck.playlist;
  $('#deck-list').innerHTML = TRACKS.map((tr, i) => `
    <li>
      <button type="button" class="deck-track" data-track="${i}" style="--ta:${tr.accent}">
        <span class="dt-num mono">${String(i + 1).padStart(2, '0')}</span>
        <span class="dt-name">${tr.title}</span>
        <span class="dt-genre pixel">${tr.genre}</span>
        <span class="dt-bpm mono">${tr.bpm}</span>
        <span class="dt-eq" aria-hidden="true"><i></i><i></i><i></i></span>
      </button>
    </li>`).join('');
  $$<HTMLButtonElement>('.deck-track', deckEl).forEach((b) => {
    b.addEventListener('click', async () => {
      await synth.setTrack(Number(b.dataset.track), true);
      syncSoundUI();
      scene?.kick(0.9);
    });
  });
  syncSoundUI();
}

function syncVolumeSlider() {
  const v = Number(deckVolInput.value);
  deckVolInput.style.setProperty('--attr-min', deckVolInput.min || '0');
  deckVolInput.style.setProperty('--attr-max', deckVolInput.max || '100');
  deckVolInput.style.setProperty('--control-value', String(v));
  deckVolInput.setAttribute('aria-valuetext', `${v}%`);
  deckVolVal.textContent = `${v}%`;
  synth.setVolume(v / 100);
}
deckVolInput.addEventListener('input', syncVolumeSlider);
syncVolumeSlider();

soundBtn.addEventListener('click', () => setSound(!synth.playing));
gameSoundBtn.addEventListener('click', () => {
  if (document.body.classList.contains('in-game') && game.getActiveGame() === 'guitar') {
    const nextMuted = !game.isGuitarMuted();
    game.setGuitarMuted(nextMuted);
    const c = T();
    gameSoundBtn.setAttribute('aria-pressed', String(!nextMuted));
    gameSoundBtn.textContent = !nextMuted ? `♪ ${c.tools.soundOn}` : `♪ ${c.tools.soundOff}`;
    return;
  }
  void setSound(!synth.playing);
});
deckBtn.addEventListener('click', () => { synth.sfx('click'); setDeckOpen(Boolean(deckEl.hidden)); });
$('#deck-close').addEventListener('click', () => setDeckOpen(false));
deckPlayBtn.addEventListener('click', () => setSound(!synth.playing));
$('#deck-prev').addEventListener('click', async () => { await synth.prevTrack(); syncSoundUI(); scene?.kick(0.7); });
$('#deck-next').addEventListener('click', async () => { await synth.nextTrack(); syncSoundUI(); scene?.kick(0.7); });

document.addEventListener('pointerdown', (e) => {
  if (deckEl.hidden) return;
  const target = e.target as Node;
  if (!deckEl.contains(target) && !deckBtn.contains(target) && !soundBtn.contains(target)) {
    setDeckOpen(false);
  }
});
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !deckEl.hidden) setDeckOpen(false);
});

/* ================= HERO: role typer + clock ================= */
let roleGen = 0;
async function startRoles() {
  const gen = ++roleGen;
  const el = $('#role');
  let i = 0;
  if (reduced) { el.textContent = T().about.roles[0]; return; }
  while (gen === roleGen) {
    const roles = T().about.roles;
    const word = roles[i++ % roles.length];
    for (let c = 1; c <= word.length; c++) {
      if (gen !== roleGen) return;
      el.textContent = word.slice(0, c);
      await sleep(42 + Math.random() * 35);
    }
    await sleep(1750);
    for (let c = word.length; c >= 0; c--) {
      if (gen !== roleGen) return;
      el.textContent = word.slice(0, c);
      await sleep(20);
    }
    await sleep(240);
  }
}

const startTime = Date.now();
setInterval(() => {
  const s = Math.floor((Date.now() - startTime) / 1000);
  $('#clock').textContent = `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  if (scene) $('#hud-speed').textContent = `${T().hero.speedPrefix} ${String(Math.round(scene.getSpeed() * 12.6)).padStart(3, '0')} KM/H`;
  if (!deckEl.hidden) {
    const fmt = (sec: number) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(Math.floor(sec) % 60).padStart(2, '0')}`;
    const elap = synth.getElapsedSec();
    const dur = synth.getDurationSec();
    $('#deck-time').textContent = dur > 0 ? `${fmt(elap)} / ${fmt(dur)}` : fmt(elap);
  }
}, 250);

/* ================= REVEAL OBSERVER ================= */
const io = new IntersectionObserver((entries) => entries.forEach((en) => {
  if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
}), { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });

function observeReveals(root: ParentNode = document, immediate = false) {
  $$('.reveal', root).forEach((el) => {
    if (immediate) el.classList.add('in');
    else io.observe(el);
  });
}

/* ================= ABOUT ================= */
function renderAbout(immediate = false) {
  const a = T().about;
  const initials = profile.first[0] + profile.last[0];
  const avatar = profile.photo
    ? `<img src="${profile.photo}" alt="${profile.first} ${profile.last}" />`
    : `<div class="avatar-gen" aria-hidden="true"><span>${initials}</span></div>`;
  $('#about').innerHTML = `
    <article class="win player reveal" data-drag>
      <div class="win-bar"><span class="win-title">player_01.sav</span><span class="win-btns"><button type="button" data-win="min" aria-label="Minimize">_</button><button type="button" data-win="reset" aria-label="Reset">□</button><button type="button" data-win="close" aria-label="Close">×</button></span></div>
      <div class="win-body player-body">
        <div class="avatar">${avatar}<div class="avatar-scan"></div></div>
        <div class="player-name">
          <span class="pixel">P1</span>
          <strong>${profile.first} ${profile.last}</strong>
          <span class="jp">${profile.jp}</span>
        </div>
        <ul class="stats">
          ${a.stats.map(([k, v]) => `<li><span>${k}</span><b style="--v:${v}%"><i></i></b><em>${v}</em></li>`).join('')}
        </ul>
        <p class="lvl mono">LV.${profile.level} ▸ XP ████████░░ ▸ ${a.nextPrefix} <em>${a.nextValue}</em></p>
      </div>
    </article>
    <article class="win notepad reveal" data-drag>
      <div class="win-bar"><span class="win-title">${a.notepadTitle}</span><span class="win-btns"><button type="button" data-win="min" aria-label="Minimize">_</button><button type="button" data-win="reset" aria-label="Reset">□</button><button type="button" data-win="close" aria-label="Close">×</button></span></div>
      <div class="win-body">
        <div class="win-menu">${a.menu.map((m) => `<span>${m}</span>`).join('')}</div>
        <div class="notepad-body">
          ${a.bio.map((p) => `<p>${p}</p>`).join('')}
          <dl class="facts">
            ${a.facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}
          </dl>
        </div>
      </div>
    </article>
    <div class="about-sticker reveal" aria-hidden="true"><span>リラックス</span><b>♥ LOVE OPEN SOURCE</b></div>
  `;
  enableWindows();
  observeReveals($('#about'), immediate);
}

function enableWindows() {
  const coarse = matchMedia('(pointer: coarse)').matches;
  $$('[data-drag]', $('#about')).forEach((win) => {
    const bar = $('.win-bar', win);
    let sx = 0, sy = 0, ox = 0, oy = 0, drag = false;

    $$<HTMLButtonElement>('[data-win]', win).forEach((btn) => {
      btn.addEventListener('click', () => {
        synth.sfx('click');
        const act = btn.dataset.win;
        if (act === 'min') win.classList.toggle('shaded');
        else if (act === 'reset') { ox = oy = 0; win.style.transform = ''; win.classList.remove('shaded'); }
        else if (act === 'close') {
          const title = $('.win-title', win).textContent?.split(' ')[0] ?? 'window';
          toast(T().about.winCloseErr(title));
        }
      });
    });

    if (coarse) return;
    bar.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('.win-btns')) return;
      drag = true; sx = e.clientX; sy = e.clientY;
      bar.setPointerCapture(e.pointerId); win.classList.add('dragging');
      $$('[data-drag]').forEach((w) => (w.style.zIndex = '1')); win.style.zIndex = '3';
    });
    bar.addEventListener('pointermove', (e) => {
      if (!drag) return;
      win.style.transform = `translate(${ox + e.clientX - sx}px, ${oy + e.clientY - sy}px)`;
    });
    const end = (e: PointerEvent) => {
      if (!drag) return;
      drag = false; ox += e.clientX - sx; oy += e.clientY - sy; win.classList.remove('dragging');
    };
    bar.addEventListener('pointerup', end);
    bar.addEventListener('pointercancel', end);
    bar.addEventListener('dblclick', () => { ox = oy = 0; win.style.transform = ''; });
  });
}

/* ================= STACK: cassette tapes ================= */
function renderStack(immediate = false) {
  const st = T().stack;
  $('#tapes').innerHTML = stack.map((g, gi) => {
    const label = st.groups[g.id] ?? g.title;
    return `
    <article class="tape-card reveal" style="--c1:${g.colors[0]};--c2:${g.colors[1]};--d:${gi * 80}ms">
      <div class="cassette" aria-hidden="true">
        <div class="cas-label">
          <span class="cas-side">${g.side}</span>
          <span class="cas-title">${label}</span>
          <span class="cas-jp">${g.jp}</span>
          <span class="cas-min">C-${60 + gi * 15}</span>
        </div>
        <div class="cas-window">
          <span class="reel"><i></i></span>
          <span class="tape-band"></span>
          <span class="reel"><i></i></span>
        </div>
        <div class="cas-bottom"><i></i><i></i><i></i><i></i></div>
      </div>
      <h3 class="tape-h"><span>${label}</span><small>${g.items.length} ${st.tracksUnit}</small></h3>
      <ol class="tracks">
        ${g.items.map((s, i) => `
          <li style="--ic:#${s.icon?.hex ?? 'ffffff'}">
            <span class="trk">${String(i + 1).padStart(2, '0')}</span>
            ${s.icon ? svg(s.icon) : '<span class="ico"></span>'}
            <span class="nm">${s.name}</span>
            <span class="leds" title="${st.tiers[s.tier]}"><i class="${s.tier >= 1 ? 'on' : ''}"></i><i class="${s.tier >= 2 ? 'on' : ''}"></i><i class="${s.tier >= 3 ? 'on' : ''}"></i></span>
          </li>`).join('')}
      </ol>
    </article>`;
  }).join('');

  if (!$('#marquee').children.length) {
    const seen = new Set<string>();
    const all = stack.flatMap((g) => g.items).filter((s) => s.icon && !seen.has(s.icon.title) && seen.add(s.icon.title));
    const row = all.map((s) => `<span class="mq-item" style="--ic:#${s.icon!.hex}">${svg(s.icon!)}${s.icon!.title}</span><span class="mq-sep">✦</span>`).join('');
    $('#marquee').innerHTML = row + row;
  }
  observeReveals($('#tapes'), immediate);
}

/* ================= PROJECTS: VHS shelf ================= */
const orderedProjects = [...projects].sort((a, b) => Number(!!b.featured) - Number(!!a.featured));
let activeFilter = 'all';

const catLabel = (id: string) => T().projects.categories[id] ?? id;
const projCopy = (p: Project) => T().projects.items[p.id] ?? { tagline: p.tagline, desc: p.desc, highlights: p.highlights };

function projectLogo(p: Project, cls = 'vhs-logo') {
  return `<div class="${cls} logo-${p.logoStyle}"><img src="${p.logo}" alt="${p.title}" loading="lazy" decoding="async" /></div>`;
}

function vhsCover(p: Project) {
  const pc = projCopy(p);
  return `
    <div class="vhs-cover" style="--c1:${p.colors[0]};--c2:${p.colors[1]}">
      <div class="vhs-top"><span class="vhs-brand">GJ VIDEO</span><span class="vhs-rating">${p.rating}</span></div>
      <div class="vhs-art" aria-hidden="true"><div class="vhs-sun"></div><div class="vhs-grid"></div>${projectLogo(p)}${p.jp ? `<span class="vhs-jp">${p.jp}</span>` : ''}</div>
      <h3 class="vhs-title">${p.title}</h3>
      <p class="vhs-tag">${pc.tagline}</p>
      <div class="vhs-foot"><span>${catLabel(p.category)}</span><span>${p.year}</span><span class="hifi">HI-FI STEREO</span></div>
      ${p.featured ? `<span class="sticker">${T().projects.featured}</span>` : ''}
    </div>`;
}

function renderShelf(immediate = false) {
  $('#filters').innerHTML = categories.map((c) => `
    <button role="tab" aria-selected="${activeFilter === c.id}" data-filter="${c.id}">
      ${catLabel(c.id)}<sup>${c.id === 'all' ? projects.length : projects.filter((p) => p.category === c.id).length}</sup>
    </button>`).join('');

  $('#shelf').innerHTML = orderedProjects.map((p, i) => `
    <button class="vhs reveal${p.featured ? ' featured' : ''}${activeFilter !== 'all' && p.category !== activeFilter ? ' hidden' : ''}" data-id="${p.id}" data-cat="${p.category}" style="--d:${(i % 5) * 60}ms" aria-label="${T().projects.openAria(p.title)}">
      <div class="vhs-tilt">${vhsCover(p)}<div class="vhs-shine"></div></div>
    </button>`).join('');

  $$('#filters button').forEach((b) => b.addEventListener('click', () => {
    synth.sfx('click');
    activeFilter = b.dataset.filter!;
    $$('#filters button').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
    $$('.vhs').forEach((v) => v.classList.toggle('hidden', activeFilter !== 'all' && v.dataset.cat !== activeFilter));
    scene?.kick(0.6);
  }));

  $$<HTMLButtonElement>('.vhs').forEach((v) => {
    const tilt = $('.vhs-tilt', v);
    v.addEventListener('pointermove', (e) => {
      if (reduced || e.pointerType !== 'mouse') return;
      const r = v.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      tilt.style.transform = `rotateY(${x * 18}deg) rotateX(${-y * 14}deg) translateZ(10px)`;
      tilt.style.setProperty('--mx', `${(x + 0.5) * 100}%`);
      tilt.style.setProperty('--my', `${(y + 0.5) * 100}%`);
    });
    v.addEventListener('pointerleave', () => (tilt.style.transform = ''));
    v.addEventListener('click', () => openTV(orderedProjects.find((p) => p.id === v.dataset.id)!));
  });
  observeReveals($('#shelf'), immediate);
}

/* ================= TV modal ================= */
const tv = $<HTMLDialogElement>('#tv');
let tvTimer = 0;
let currentProjectIdx = 0;

function renderTVBody(p: Project) {
  const pc = projCopy(p);
  const tp = T().projects;
  $('#tv-prev').title = tp.tvPrev;
  $('#tv-next').title = tp.tvNext;
  $('#tv-content').innerHTML = `
    <div class="tv-banner" style="--c1:${p.colors[0]};--c2:${p.colors[1]}" aria-hidden="true">
      <div class="tv-banner-sun"></div>
      <div class="tv-banner-grid"></div>
      ${projectLogo(p, 'tv-logo')}
      <span class="tv-banner-badge pixel">${p.rating} · ${p.year}</span>
    </div>
    <div class="tv-grid" style="--c1:${p.colors[0]};--c2:${p.colors[1]}">
      <div class="tv-left">
        <p class="pixel tv-cat">${catLabel(p.category)} · ${p.year}</p>
        <h3 class="tv-title chrome-sm">${p.title}</h3>
        ${p.jp ? `<p class="tv-jp">${p.jp}</p>` : ''}
        <p class="tv-tagline">${pc.tagline}</p>
        <p class="tv-desc">${pc.desc}</p>
        <div class="tv-actions">
          ${p.repo ? `<a class="btn btn-neon" href="${p.repo}" target="_blank" rel="noopener">${svg(contactIcons.github)} ${tp.tvCode}</a>` : `<span class="btn btn-ghost disabled">${tp.tvPrivate}</span>`}
          ${p.demo ? `<a class="btn btn-ghost" href="${p.demo}" target="_blank" rel="noopener">${tp.tvDemo}</a>` : ''}
        </div>
      </div>
      <div class="tv-right">
        <h4 class="pixel">${tp.tvHighlights}</h4>
        <ul class="tv-hl">${pc.highlights.map((h) => `<li>${h}</li>`).join('')}</ul>
        <h4 class="pixel">${tp.tvStack}</h4>
        <ul class="chips">${p.tech.map((t) => `<li>${t}</li>`).join('')}</ul>
      </div>
    </div>`;
}

function openTV(p: Project) {
  currentProjectIdx = Math.max(0, orderedProjects.findIndex((x) => x.id === p.id));
  const ch = String(currentProjectIdx + 1).padStart(2, '0');
  $('#tv-ch').textContent = `▶ PLAY · CH ${ch}`;
  renderTVBody(p);
  synth.sfx('tape');
  if (!tv.open) tv.showModal();
  tv.classList.remove('on', 'closing');
  void tv.offsetWidth;
  tv.classList.add('on');
  let s = 0;
  clearInterval(tvTimer);
  tvTimer = window.setInterval(() => { s++; $('#tv-counter').textContent = `0:${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }, 1000);
  $('#tv-counter').textContent = '0:00:00';
}

function stepTV(delta: number) {
  openTV(orderedProjects[(currentProjectIdx + delta + orderedProjects.length) % orderedProjects.length]);
}

function closeTV() {
  if (!tv.open || tv.classList.contains('closing')) return;
  synth.sfx('eject');
  tv.classList.add('closing');
  setTimeout(() => { tv.close(); tv.classList.remove('closing', 'on'); clearInterval(tvTimer); }, reduced ? 0 : 360);
}
$('#tv-close').addEventListener('click', closeTV);
$('#tv-prev').addEventListener('click', () => stepTV(-1));
$('#tv-next').addEventListener('click', () => stepTV(1));
tv.addEventListener('cancel', (e) => { e.preventDefault(); closeTV(); });
tv.addEventListener('close', () => { tv.classList.remove('closing', 'on'); clearInterval(tvTimer); });
tv.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft') { e.preventDefault(); stepTV(-1); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); stepTV(1); }
});
if (!('closedBy' in HTMLDialogElement.prototype)) {
  tv.addEventListener('click', (event) => {
    if (event.target !== tv) return;
    const rect = tv.getBoundingClientRect();
    const inside = rect.top <= event.clientY && event.clientY <= rect.top + rect.height && rect.left <= event.clientX && event.clientX <= rect.left + rect.width;
    if (!inside) closeTV();
  });
}

/* ================= CONTACT + GITHUB TELEMETRY ================= */
type ContribDay = { date: string; count: number; level: 0 | 1 | 2 | 3 | 4 };
type GhCache = { total: number; best: number; cur: number; repos: number; weeks: ContribDay[][] } | 'error' | null;
let ghCache: GhCache = null;

function calcStreaks(days: ContribDay[]) {
  let best = 0, run = 0;
  for (const d of days) { if (d.count > 0) { run++; if (run > best) best = run; } else run = 0; }
  let cur = 0;
  for (let i = days.length - 1; i >= 0; i--) {
    if (days[i].count > 0) cur++;
    else if (i === days.length - 1) continue;
    else break;
  }
  return { best, cur };
}

function animateNum(el: HTMLElement, target: number, suffix = '') {
  if (reduced) { el.textContent = `${target}${suffix}`; return; }
  const startT = performance.now(), dur = 850;
  const tick = (now: number) => {
    const p = Math.min(1, (now - startT) / dur);
    el.textContent = `${Math.round(target * (1 - Math.pow(1 - p, 3)))}${suffix}`;
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function paintGithubStats(animate = false) {
  const box = $('#gh-stats');
  if (!box) return;
  const c = T().contact;
  if (ghCache === null) {
    box.innerHTML = `<div class="gh-head"><span class="pixel">GITHUB TELEMETRY</span><span class="mono dim">${c.ghLoading}</span></div>`;
    return;
  }
  if (ghCache === 'error') {
    box.innerHTML = `<div class="gh-head"><span class="pixel">GITHUB TELEMETRY</span><span class="mono dim">OFFLINE</span></div><p class="mono dim" style="margin:0.4rem 0 0">${c.ghOffline(profile.handle, profile.github)}</p>`;
    return;
  }
  const { total, best, cur, repos, weeks } = ghCache;
  box.innerHTML = `
    <div class="gh-head">
      <span class="pixel">GITHUB TELEMETRY</span>
      <span class="gh-live mono">● LIVE</span>
    </div>
    <div class="gh-kpis">
      <div class="gh-kpi"><b data-count="${total}">${animate ? '0' : total}</b><span class="pixel">${c.ghCommits}</span></div>
      <div class="gh-kpi"><b data-count="${cur || best}" data-suf="d">${animate ? '0d' : `${cur || best}d`}</b><span class="pixel">${cur > 0 ? c.ghStreakCur : c.ghStreakBest}</span></div>
      <div class="gh-kpi"><b data-count="${repos}">${animate ? '0' : repos}</b><span class="pixel">${c.ghRepos}</span></div>
    </div>
    <div class="gh-graph" role="img" aria-label="${total} GitHub contributions">
      ${weeks.map((w) => `<div class="gh-col">${w.map((d) => `<i class="gh-cell l${d.level}" data-info="${c.ghDay(d.date, d.count)}" title="${d.date}: ${d.count}"></i>`).join('')}</div>`).join('')}
    </div>
    <div class="gh-foot mono">
      <span id="gh-readout">${c.ghBestLine(best)}</span>
      <span class="gh-legend" aria-hidden="true"><span>−</span><i class="gh-cell l0"></i><i class="gh-cell l1"></i><i class="gh-cell l2"></i><i class="gh-cell l3"></i><i class="gh-cell l4"></i><span>+</span></span>
    </div>`;
  if (animate) $$('[data-count]', box).forEach((el) => animateNum(el, Number(el.dataset.count), el.dataset.suf ?? ''));
  const readout = $('#gh-readout', box);
  const defText = readout.textContent ?? '';
  box.addEventListener('pointerover', (e) => {
    const cell = (e.target as HTMLElement).closest<HTMLElement>('.gh-cell[data-info]');
    if (cell) readout.textContent = cell.dataset.info!;
  });
  box.addEventListener('pointerleave', () => { readout.textContent = defText; });
}

async function fetchGithubStats() {
  try {
    const [contribRes, userRes] = await Promise.all([
      fetch(`https://github-contributions-api.jogruber.de/v4/${profile.handle}?y=last`),
      fetch(`https://api.github.com/users/${profile.handle}`),
    ]);
    if (!contribRes.ok) throw new Error('contrib api');
    const contribData = (await contribRes.json()) as { total: { lastYear?: number }; contributions: ContribDay[] };
    const userData = userRes.ok ? ((await userRes.json()) as { public_repos?: number }) : null;
    const allDays = contribData.contributions ?? [];
    const total = contribData.total?.lastYear ?? allDays.reduce((s, d) => s + d.count, 0);
    const { best, cur } = calcStreaks(allDays);
    const slice = allDays.slice(-168);
    const weeks: ContribDay[][] = [];
    for (let i = 0; i < slice.length; i += 7) weeks.push(slice.slice(i, i + 7));
    ghCache = { total, best, cur, repos: userData?.public_repos ?? 0, weeks };
    paintGithubStats(true);
  } catch {
    ghCache = 'error';
    paintGithubStats(false);
  }
}

function renderContact() {
  const c = T().contact;
  const links = [
    { k: 'EMAIL', v: profile.email, href: `mailto:${profile.email}`, icon: contactIcons.mail, copy: profile.email },
    { k: 'GITHUB', v: '@' + profile.handle, href: profile.github, icon: contactIcons.github },
    ...(profile.linkedin ? [{ k: 'LINKEDIN', v: c.liVal, href: profile.linkedin, icon: null }] : []),
    ...(profile.cv ? [{ k: c.cvLabel, v: c.cvVal, href: lang === 'en' ? profile.cvEn : profile.cv, icon: null, external: true }] : []),
  ];
  $('#contact-links').innerHTML = `
    <p class="contact-lead">${c.lead}</p>
    ${links.map((l) => `
      <a class="contact-card" href="${l.href}" ${l.href.startsWith('http') || ('external' in l && l.external) ? 'target="_blank" rel="noopener"' : ''} ${l.copy ? `data-copy="${l.copy}"` : ''}>
        ${l.icon ? svg(l.icon) : '<span class="ico">◆</span>'}
        <span><small>${l.k}</small><b>${l.v}</b></span>
        <i>→</i>
      </a>`).join('')}
    <div class="gh-stats" id="gh-stats"></div>
    <p class="mono dim">${c.termHint}</p>`;
  $$('[data-copy]').forEach((a) => a.addEventListener('click', () => {
    navigator.clipboard?.writeText(a.dataset.copy!).then(() => toast(T().contact.copied)).catch(() => {});
  }));
  paintGithubStats(false);
}

/* ================= TERMINAL ================= */
const out = $('#term-out');
const input = $<HTMLInputElement>('#term-in');
const history: string[] = [];
let hIdx = 0;
const print = (html: string, cls = '') => { const d = document.createElement('div'); d.className = 'tl ' + cls; d.innerHTML = html; out.appendChild(d); $('#term-body').scrollTop = 1e9; };
const go = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });

const COMMANDS: Record<string, { run: (args: string[]) => void | Promise<void> }> = {
  help: { run: () => print(Object.entries(T().terminal.help).map(([k, v]) => `<span class="c-cmd">${k.padEnd(10)}</span> ${v}`).join('<br>')) },
  sobre: { run: () => { print(`${profile.first} ${profile.last} — ${T().about.roles[0]}. ${profile.location}.`); go('sobre'); } },
  stack: { run: () => print(stack.map((g) => `<span class="c-key">${T().stack.groups[g.id] ?? g.title}</span>: ${g.items.map((i) => i.name).join(', ')}`).join('<br>')) },
  projetos: { run: () => print(orderedProjects.map((p) => `<span class="c-key">▸ ${p.title}</span> — ${projCopy(p).tagline}`).join('<br>') + T().terminal.playTip) },
  play: {
    run: (a) => {
      const q = a.join(' ').toLowerCase();
      const p = orderedProjects.find((x) => x.id === q || x.title.toLowerCase().includes(q));
      if (!q || !p) return print(T().terminal.playUsage, 'err');
      print(T().terminal.inserting(p.title)); setTimeout(() => openTV(p), 350);
    },
  },
  jogar: {
    run: (a) => {
      const q = (a[0] || '').toLowerCase();
      if (q.startsWith('lut') || q.startsWith('fig') || q.startsWith('str') || q === '5' || (!q && selectedCabinet === 'fighter')) {
        print("🥊  CYBER FIGHTER '84...");
        selectCabinet('fighter');
        setTimeout(() => openFighter(), 250);
        return;
      }
      let target: PlayableGameId = isPlayableGameId(selectedCabinet) ? selectedCabinet : 'neondrift';
      if (q.startsWith('inv') || q === '2') target = 'invaders';
      else if (q.startsWith('br') || q.startsWith('ark') || q === '3') target = 'breaker';
      else if (q.startsWith('gui') || q.startsWith('her') || q.startsWith('syn') || q === '4') target = 'guitar';
      else if (q.startsWith('dr') || q === '1') target = 'neondrift';
      const meta = CABINETS.find((c) => c.id === target)!;
      print(`🕹️  ${meta.title}...`);
      selectCabinet(target);
      setTimeout(() => openGame(target), 250);
    },
  },
  email: { run: () => { print(`<a href="mailto:${profile.email}">${profile.email}</a>`); location.href = `mailto:${profile.email}`; } },
  github: { run: () => { print(`<a href="${profile.github}" target="_blank" rel="noopener">${profile.github}</a>`); window.open(profile.github, '_blank', 'noopener'); } },
  musica: {
    run: async (a) => {
      const idx = Number(a[0]);
      if (idx >= 1 && idx <= TRACKS.length) {
        await synth.setTrack(idx - 1, true);
        syncSoundUI();
        return print(T().terminal.musicOn(`${synth.getTrack().title} (${synth.getTrack().genre})`));
      }
      await setSound(!synth.playing);
      print(synth.playing ? T().terminal.musicOn(synth.getTrack().title) : T().terminal.musicOff);
    },
  },
  vapor: { run: () => toggleVapor() },
  lang: { run: () => toggleLang() },
  overdrive: { run: () => toggleOverdrive() },
  turbo: { run: () => { scene?.kick(3); synth.sfx('power'); print('🏎️  VRUUUUM'); } },
  clear: { run: () => { out.innerHTML = ''; } },
  sudo: {
    run: (a) => {
      if (a.join(' ') === 'contratar' || a.join(' ') === 'hire') {
        print('[sudo] password: ********');
        print(lang === 'en' ? '✔ access granted. Great choice! Opening email...' : '✔ permissão concedida. Ótima decisão! Abrindo e-mail...', 'ok');
        setTimeout(() => (location.href = `mailto:${profile.email}?subject=Let's%20work%20together!`), 1100);
      } else print(lang === 'en' ? 'visitor is not in the sudoers file. This incident will be reported. 👮' : 'visitante não está no arquivo sudoers. Este incidente será reportado. 👮', 'err');
    },
  },
  _ls: { run: () => print('about_me.txt  stack/  projects/  secret.txt') },
  _cat: { run: (a) => print(a[0]?.startsWith('seg') || a[0]?.startsWith('sec') ? 'Konami code (↑↑↓↓←→←→BA) ;)' : T().about.bio.map((b) => b.replace(/<[^>]+>/g, '')).join('<br><br>')) },
  _whoami: { run: () => print(lang === 'en' ? 'visitor — hopefully my next teammate' : 'visitante — mas poderia ser meu próximo colega de equipe') },
  _rm: { run: () => print(lang === 'en' ? 'nice try. 😏' : 'boa tentativa. 😏', 'err') },
};
const ALIAS: Record<string, string> = { ajuda: 'help', '?': 'help', about: 'sobre', projects: 'projetos', music: 'musica', track: 'musica', faixa: 'musica', game: 'jogar', arcade: 'jogar', idioma: 'lang', ls: '_ls', cat: '_cat', whoami: '_whoami', rm: '_rm', cls: 'clear' };

input.addEventListener('keydown', async (e) => {
  if (e.key === 'ArrowUp') { hIdx = Math.max(0, hIdx - 1); input.value = history[hIdx] ?? ''; e.preventDefault(); return; }
  if (e.key === 'ArrowDown') { hIdx = Math.min(history.length, hIdx + 1); input.value = history[hIdx] ?? ''; e.preventDefault(); return; }
  if (e.key === 'Tab') {
    e.preventDefault();
    const m = Object.keys(COMMANDS).filter((k) => !k.startsWith('_') && k.startsWith(input.value));
    if (m.length === 1) input.value = m[0] + ' ';
    return;
  }
  if (e.key !== 'Enter') return;
  const raw = input.value.trim();
  input.value = '';
  print(`<span class="term-prompt">visitante@neon-os:~$</span> ${raw.replace(/</g, '&lt;')}`);
  if (!raw) return;
  history.push(raw); hIdx = history.length;
  const [c, ...args] = raw.split(/\s+/);
  const key = ALIAS[c.toLowerCase()] ?? c.toLowerCase();
  const cmd = COMMANDS[key];
  if (cmd) await cmd.run(args);
  else print(T().terminal.notFound(c.replace(/</g, '&lt;')), 'err');
});
$('#terminal').addEventListener('click', () => input.focus({ preventScroll: true }));

/* ================= 3D FLIPERAMA HALL + MULTI-GAME LEADERBOARDS ================= */
const arcadeHi = $('#arcade-hi');
const arcadeChampVal = $('#arcade-champ-val');
const arcadeRankCount = $('#arcade-rank-count');
const arcadeRankBody = $('#arcade-rank-body');
const cabTabsEl = $('#cab-tabs');
const arcadeDeckEl = $('#arcade-deck');
const hallCounterEl = $('#hall-counter');
const hallFocusTagEl = $('#hall-focus-tag');
const hallFocusTitleEl = $('#hall-focus-title');
const cabGenreEl = $('#cab-genre');
const arcadeCtaBtn = $<HTMLButtonElement>('#arcade-cta');
const gTop1 = $('#g-top1');
const gTitleChamp = $('#g-title-champ');
const gOverRankStatus = $('#g-over-rank-status');
const gOverBoard = $('#g-over-board');
const gOverBoardBody = $('#g-over-board-body');

let selectedCabinet: CabinetId = 'neondrift';
let lbStatus: 'loading' | 'ready' | 'offline' = 'loading';
let lbAll: AllLeaderboards | null = null;
let arcadeRoom: ArcadeRoomScene | null = null;
let walkmanPausedForGuitar = false;

function formatRankRows(entries: LeaderboardSnapshot['top'], maxRows: number): string {
  const me = getStoredNick().toLowerCase();
  return entries
    .slice(0, maxRows)
    .map((entry) => {
      const medal = entry.rank === 1 ? '👑 #1' : `#${entry.rank}`;
      const cls = [
        entry.rank <= 3 ? `rank-p${entry.rank}` : '',
        me && entry.nick.toLowerCase() === me ? 'is-me' : '',
      ]
        .filter(Boolean)
        .join(' ');
      return `<tr class="${cls}">
        <th scope="row" class="rank-pos pixel">${medal}</th>
        <td class="rank-nick mono">${escapeHtml(entry.nick)}</td>
        <td class="rank-score mono">${String(entry.score).padStart(6, '0')}</td>
      </tr>`;
    })
    .join('');
}

function getGameSnapshot(gameId: PlayableGameId): LeaderboardSnapshot | null {
  return lbAll?.[gameId] ?? null;
}

function renderCabinetTabs() {
  cabTabsEl.innerHTML = CABINETS.map((c) => {
    const sel = c.id === selectedCabinet;
    const badge = c.playable ? c.num : 'SOON';
    return `<button type="button" role="tab" id="cab-tab-${c.id}" class="cab-tab${c.playable ? '' : ' is-soon'}"
      style="--cab-a:${c.accent};--cab-b:${c.accent2}"
      aria-selected="${sel}" tabindex="${sel ? '0' : '-1'}" data-cab="${c.id}">
      <span class="cab-tab-num pixel">${badge}</span>
      <span class="cab-tab-ico" aria-hidden="true">${c.icon}</span>
      <span class="cab-tab-name">${c.title}</span>
    </button>`;
  }).join('');

  $$<HTMLButtonElement>('.cab-tab', cabTabsEl).forEach((btn, idx, list) => {
    btn.addEventListener('click', () => {
      synth.sfx('click');
      selectCabinet(btn.dataset.cab as CabinetId);
    });
    btn.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'Home' && e.key !== 'End') return;
      e.preventDefault();
      let nextIdx = idx;
      if (e.key === 'ArrowRight') nextIdx = (idx + 1) % list.length;
      else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + list.length) % list.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = list.length - 1;
      const nextBtn = list[nextIdx];
      nextBtn.focus();
      selectCabinet(nextBtn.dataset.cab as CabinetId);
    });
  });
}

function renderCabinetDeck() {
  const a = T().arcade;
  const idx = Math.max(0, CABINETS.findIndex((c) => c.id === selectedCabinet));
  const meta = CABINETS[idx];
  const copy = a.games[meta.id];

  hallCounterEl.textContent = `${meta.num} / 0${CABINETS.length}`;
  hallFocusTagEl.textContent = `CABINET ${meta.num} · ${meta.jp}`;
  hallFocusTitleEl.textContent = meta.title;
  arcadeDeckEl.setAttribute('aria-labelledby', `cab-tab-${meta.id}`);
  arcadeDeckEl.style.setProperty('--cab-a', meta.accent);
  arcadeDeckEl.style.setProperty('--cab-b', meta.accent2);

  cabGenreEl.textContent = copy.genre;
  $('#arcade-lead').innerHTML = copy.lead;
  $('#arcade-keys').innerHTML = copy.keys.map((k) => `<li>${k}</li>`).join('');
  $('#arcade-rank-title').textContent = `👑 ${a.rankTitle} // ${meta.title}`;

  if (meta.id === 'fighter') {
    arcadeHi.textContent = '1v1 VS';
    arcadeCtaBtn.disabled = false;
    arcadeCtaBtn.textContent = a.cta;
  } else if (meta.playable && isPlayableGameId(meta.id)) {
    arcadeHi.textContent = String(game.getHighScore(meta.id)).padStart(6, '0');
    arcadeCtaBtn.disabled = false;
    arcadeCtaBtn.textContent = a.cta;
  } else {
    arcadeHi.textContent = '------';
    arcadeCtaBtn.disabled = true;
    arcadeCtaBtn.textContent = a.ctaSoon;
  }

  // Update tab selection state without rebuilding DOM when possible
  $$<HTMLButtonElement>('.cab-tab', cabTabsEl).forEach((btn) => {
    const sel = btn.dataset.cab === selectedCabinet;
    btn.setAttribute('aria-selected', String(sel));
    btn.tabIndex = sel ? 0 : -1;
    if (sel) btn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });

  renderLeaderboard();
}

function renderStageLeaderboard(gameId: PlayableGameId) {
  const a = T().arcade;
  const snap = getGameSnapshot(gameId);
  if (lbStatus === 'loading') {
    gTop1.textContent = '...';
    gTitleChamp.textContent = '👑 #1 GLOBAL: ...';
    gOverBoard.hidden = true;
    return;
  }
  if (lbStatus === 'offline' || !snap) {
    gTop1.textContent = '—';
    gTitleChamp.textContent = `👑 #1 GLOBAL: ${a.champEmpty}`;
    gOverBoard.hidden = true;
    return;
  }
  if (snap.champion) {
    const s = String(snap.champion.score).padStart(6, '0');
    gTop1.textContent = `${snap.champion.nick} · ${snap.champion.score}`;
    gTitleChamp.textContent = `👑 #1 GLOBAL: ${snap.champion.nick} — ${s}`;
  } else {
    gTop1.textContent = '—';
    gTitleChamp.textContent = `👑 #1 GLOBAL: ${a.champEmpty}`;
  }
  if (snap.top.length === 0) {
    gOverBoard.hidden = true;
  } else {
    gOverBoardBody.innerHTML = formatRankRows(snap.top, 5);
    gOverBoard.hidden = false;
  }
}

function renderLeaderboard() {
  const a = T().arcade;
  renderStageLeaderboard(game.getActiveGame());

  if (!isPlayableGameId(selectedCabinet)) {
    arcadeChampVal.textContent = `🥊 ${a.champSoon}`;
    arcadeRankCount.textContent = '4 FIGHTERS · 3 STAGES';
    arcadeRankBody.innerHTML = `<tr><td colspan="3" class="rank-empty mono">${a.rankSoon}</td></tr>`;
    return;
  }

  const snap = getGameSnapshot(selectedCabinet);
  if (lbStatus === 'loading') {
    arcadeChampVal.textContent = '...';
    arcadeRankCount.textContent = '';
    arcadeRankBody.innerHTML = `<tr><td colspan="3" class="rank-empty mono">${a.rankLoading}</td></tr>`;
    return;
  }
  if (lbStatus === 'offline' || !snap) {
    arcadeChampVal.textContent = `👑 ${a.champEmpty}`;
    arcadeRankCount.textContent = '';
    arcadeRankBody.innerHTML = `<tr><td colspan="3" class="rank-empty mono">${a.rankOffline}</td></tr>`;
    return;
  }

  if (snap.champion) {
    const scoreStr = String(snap.champion.score).padStart(6, '0');
    arcadeChampVal.textContent = `👑 ${snap.champion.nick} · ${scoreStr}`;
  } else {
    arcadeChampVal.textContent = `👑 ${a.champEmpty}`;
  }

  arcadeRankCount.textContent = snap.totalPlayers > 0 ? a.playersCount(snap.totalPlayers) : '';
  if (snap.top.length === 0) {
    arcadeRankBody.innerHTML = `<tr><td colspan="3" class="rank-empty mono">${a.rankEmpty}</td></tr>`;
  } else {
    arcadeRankBody.innerHTML = formatRankRows(snap.top, 10);
  }
}

async function refreshLeaderboard() {
  const data = await fetchAllLeaderboards();
  if (data) {
    lbAll = data;
    lbStatus = 'ready';
  } else if (lbStatus === 'loading') {
    lbStatus = 'offline';
  }
  renderLeaderboard();
}

function selectCabinet(id: CabinetId) {
  selectedCabinet = id;
  arcadeRoom?.select(id);
  renderCabinetDeck();
}

function stepCabinet(delta: number) {
  synth.sfx('click');
  const idx = Math.max(0, CABINETS.findIndex((c) => c.id === selectedCabinet));
  const next = CABINETS[(idx + delta + CABINETS.length) % CABINETS.length];
  selectCabinet(next.id);
}

$('#hall-prev').addEventListener('click', () => stepCabinet(-1));
$('#hall-next').addEventListener('click', () => stepCabinet(1));

const game = new NeonDriftGame($('#arcade-stage'), {
  onSfx: (k) => synth.gameSfx(k),
  onScoreChange: (gameId, hi) => {
    if (selectedCabinet === gameId) arcadeHi.textContent = String(hi).padStart(6, '0');
  },
  onRunEnd: async (payload: RunReplayPayload) => {
    const a = T().arcade;
    if (!payload.nick || payload.clientScore < 1) {
      gOverRankStatus.textContent = '';
      return;
    }
    if (!payload.runId) {
      gOverRankStatus.textContent = a.rankOffline;
      gOverRankStatus.classList.remove('is-champ');
      return;
    }
    gOverRankStatus.textContent = a.savingRank;
    gOverRankStatus.classList.remove('is-champ');
    const res = await submitLeaderboardReplay(payload);
    if (!res.ok) {
      gOverRankStatus.textContent = res.rejected ? a.rankRejected : a.rankError;
      return;
    }
    if (lbAll) lbAll[payload.game] = res.snapshot;
    else {
      lbAll = {
        neondrift: { game: 'neondrift', top: [], champion: null, totalPlayers: 0 },
        invaders: { game: 'invaders', top: [], champion: null, totalPlayers: 0 },
        breaker: { game: 'breaker', top: [], champion: null, totalPlayers: 0 },
        guitar: { game: 'guitar', top: [], champion: null, totalPlayers: 0 },
        [payload.game]: res.snapshot,
      };
    }
    lbStatus = 'ready';
    renderLeaderboard();
    if (res.entry.rank === 1 && res.improved) {
      gOverRankStatus.textContent = a.rankNewChamp(res.entry.nick);
      gOverRankStatus.classList.add('is-champ');
      toast(a.rankNewChamp(res.entry.nick));
    } else {
      gOverRankStatus.textContent = a.rankSaved(res.entry.rank, res.improved);
    }
  },
  onClose: () => {
    document.body.classList.remove('in-game');
    scene?.setPaused(false);
    arcadeRoom?.setPaused(false);
    if (walkmanPausedForGuitar) {
      walkmanPausedForGuitar = false;
      void setSound(true);
    } else {
      syncSoundUI();
    }
    void refreshLeaderboard();
  },
});

const fighterGame = new CyberFighterGame($('#fight-stage'), {
  onSfx: (k) => synth.gameSfx(k),
  onToast: (m) => toast(m),
  onClose: () => {
    document.body.classList.remove('in-game');
    scene?.setPaused(false);
    arcadeRoom?.setPaused(false);
  },
});

function openFighter(inviteCode?: string) {
  synth.sfx('click');
  setDeckOpen(false);
  scene?.setPaused(true);
  arcadeRoom?.setPaused(true);
  document.body.classList.add('in-game');
  fighterGame.setLang(lang);
  fighterGame.open(inviteCode);
}

function openGame(target?: PlayableGameId) {
  if (!target && selectedCabinet === 'fighter') {
    openFighter();
    return;
  }
  const gameId = target ?? (isPlayableGameId(selectedCabinet) ? selectedCabinet : null);
  if (!gameId) return;
  synth.sfx('click');
  setDeckOpen(false);
  scene?.setPaused(true);
  arcadeRoom?.setPaused(true);
  if (gameId === 'guitar') {
    if (synth.playing) {
      walkmanPausedForGuitar = true;
      void setSound(false);
    }
    game.setGuitarMuted(false);
    const c = T();
    gameSoundBtn.setAttribute('aria-pressed', 'true');
    gameSoundBtn.textContent = `♪ ${c.tools.soundOn}`;
  } else {
    syncSoundUI();
  }
  document.body.classList.add('in-game');
  gOverRankStatus.textContent = '';
  game.setVapor(vapor);
  game.setLang(lang);
  game.open(gameId);
  renderStageLeaderboard(gameId);
  void refreshLeaderboard();
}

try {
  arcadeRoom = new ArcadeRoomScene($<HTMLCanvasElement>('#arcade-room-canvas'), {
    onSelect: (id) => {
      synth.sfx('click');
      selectCabinet(id);
    },
    onLaunch: (id) => {
      if (id === 'fighter') openFighter();
      else if (isPlayableGameId(id)) openGame(id);
    },
  });
} catch {
  /* WebGL fallback if unavailable */
}

renderCabinetTabs();
renderCabinetDeck();
void refreshLeaderboard();
arcadeCtaBtn.addEventListener('click', () => openGame());

/* ================= APPLY LANGUAGE (PT-BR ↔ EN) ================= */
const langBtn = $<HTMLButtonElement>('#btn-lang');

function applyLang(next: Lang, notify = false, initial = false) {
  lang = next;
  localStorage.setItem('lang', lang);
  const c = T();
  document.documentElement.lang = c.htmlLang;
  document.title = c.pageTitle;
  game.setLang(lang);
  fighterGame.setLang(lang);

  // Navbar links & tooltips
  (Object.keys(c.nav) as (keyof typeof c.nav)[]).forEach((k) => {
    const span = document.querySelector(`[data-nav="${k}"] span`);
    if (span) span.textContent = c.nav[k];
  });
  soundBtn.title = c.tools.soundTitle;
  deckBtn.title = c.tools.deckTitle;
  $('#btn-theme').title = c.tools.themeTitle;
  $('#btn-crt').title = c.tools.crtTitle;
  langBtn.title = c.tools.langTitle;
  langBtn.innerHTML = lang === 'pt' ? '<b>PT</b><span>/EN</span>' : '<span>PT/</span><b>EN</b>';

  // Hero & section headings
  $('#hero-sub').innerHTML = c.hero.sub;
  $('#cta-projects').textContent = c.hero.ctaProjects;
  $('#cta-arcade').textContent = c.hero.ctaArcade;
  $('#cta-contact').textContent = c.hero.ctaContact;
  const setTitle = (id: string, text: string) => { const el = $(id); el.textContent = text; el.dataset.text = text; };
  setTitle('#sec-sobre', c.sections.sobre);
  setTitle('#sec-stack', c.sections.stack);
  setTitle('#sec-projetos', c.sections.projetos);
  setTitle('#sec-arcade', c.sections.arcade);
  setTitle('#sec-contato', c.sections.contato);

  // Leads & Arcade Fliperama
  $('#stack-lead').innerHTML = c.stack.lead;
  $('#proj-lead').innerHTML = c.projects.lead;
  $('#arcade-hall-lead').innerHTML = c.arcade.hallLead;
  $('#hall-badge').textContent = c.arcade.hallBadge;
  $('#arcade-champ-label').textContent = c.arcade.champLabel;
  $('#arcade-rank-caption').textContent = c.arcade.rankCaption;
  $('#rank-col-pos').textContent = c.arcade.colPos;
  $('#rank-col-pilot').textContent = c.arcade.colPilot;
  $('#rank-col-score').textContent = c.arcade.colScore;
  $('#g-nick-label').textContent = c.arcade.nickLabel;
  $('#g-nick-hint').textContent = c.arcade.nickHint;
  $<HTMLInputElement>('#g-nick').placeholder = c.arcade.nickPlaceholder;
  $('#g-nick-error-text').textContent = c.arcade.nickError;
  $('#g-exit').textContent = c.arcade.exit;
  $('#g-retry').textContent = c.arcade.retry;
  $('#g-exit-over').textContent = c.arcade.back;
  renderCabinetDeck();

  // Footer
  $('#footer-copy').innerHTML = c.footer;
  $('#year').textContent = String(new Date().getFullYear());

  // Re-render dynamic sections
  renderAbout(!initial);
  renderStack(!initial);
  renderShelf(!initial);
  renderContact();
  renderDeckList();
  if (tv.open) renderTVBody(orderedProjects[currentProjectIdx]);

  // Reset terminal welcome only on initial load (or append notice on switch)
  if (initial) print(c.terminal.welcome);
  startRoles();

  if (notify) {
    synth.sfx('click');
    toast(c.toasts.lang);
  }
}

function toggleLang() { applyLang(lang === 'pt' ? 'en' : 'pt', true, false); }
langBtn.addEventListener('click', toggleLang);

/* ================= NAV + SCROLL ================= */
observeReveals(document, false);

const navIO = new IntersectionObserver((entries) => entries.forEach((en) => {
  if (en.isIntersecting) $$('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === en.target.id));
}), { rootMargin: '-45% 0px -50% 0px' });
$$('main section').forEach((s) => navIO.observe(s));

const supportsScrollTimeline = CSS.supports('animation-timeline', 'scroll()');
const progressBar = $('#progress');

let ticking = false;
addEventListener('scroll', () => {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(() => {
    const max = document.documentElement.scrollHeight - innerHeight;
    const p = max > 0 ? scrollY / max : 0;
    scene?.setScroll(p);
    document.documentElement.style.setProperty('--scroll', p.toFixed(4));
    if (!supportsScrollTimeline && !reduced) progressBar.style.transform = `scaleX(${p})`;
    $('#nav').classList.toggle('scrolled', scrollY > 40);
    ticking = false;
  });
}, { passive: true });

/* ================= AUDIO → VISUALS (nav EQ + Walkman 16-bar spectrum) ================= */
const eqBars = $$('.eq i');
(function loop() {
  if (synth.playing) {
    const lvl = synth.level();
    if (scene) scene.level += (lvl - scene.level) * 0.35;
    const b = synth.bands(eqBars.length);
    eqBars.forEach((bar, i) => (bar.style.transform = `scaleY(${0.15 + b[i] * 1.1})`));
    if (!deckEl.hidden) {
      const vb = synth.bands(deckVizBars.length);
      deckVizBars.forEach((bar, i) => (bar.style.transform = `scaleY(${0.1 + vb[i] * 1.15})`));
    }
    document.documentElement.style.setProperty('--beat', lvl.toFixed(3));
  } else {
    if (scene && scene.level > 0.001) scene.level *= 0.9;
    if (!deckEl.hidden) deckVizBars.forEach((bar, i) => (bar.style.transform = `scaleY(${0.12 + (i % 3) * 0.04})`));
  }
  requestAnimationFrame(loop);
})();

/* ================= CRT & THEME TOGGLES ================= */
const crtBtn = $('#btn-crt');
const setCRT = (on: boolean) => { document.body.classList.toggle('no-crt', !on); crtBtn.setAttribute('aria-pressed', String(on)); localStorage.setItem('crt', on ? '1' : '0'); };
setCRT(localStorage.getItem('crt') !== '0');
crtBtn.addEventListener('click', () => { synth.sfx('click'); setCRT(document.body.classList.contains('no-crt')); });

let vapor = localStorage.getItem('theme') === 'vapor';
const themeBtn = $('#btn-theme');
function applyVapor(on: boolean, notify = false) {
  vapor = on;
  document.body.classList.toggle('vapor', vapor);
  themeBtn.setAttribute('aria-pressed', String(vapor));
  localStorage.setItem('theme', vapor ? 'vapor' : 'synth');
  scene?.setPalette(vapor ? 'vapor' : 'synth');
  arcadeRoom?.setVapor(vapor);
  game.setVapor(vapor);
  if (notify) {
    synth.sfx('click');
    scene?.kick(1.2);
    toast(vapor ? T().toasts.vaporOn : T().toasts.vaporOff);
  }
}
applyVapor(vapor, false);
function toggleVapor() { applyVapor(!vapor, true); }
themeBtn.addEventListener('click', toggleVapor);

/* ================= OVERDRIVE (Konami) ================= */
let overdrive = false;
function toggleOverdrive() {
  overdrive = !overdrive;
  document.body.classList.toggle('overdrive', overdrive);
  scene?.setOverdrive(overdrive);
  synth.sfx('power');
  toast(overdrive ? T().toasts.overdriveOn : T().toasts.overdriveOff);
}
const KONAMI = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];
let kIdx = 0;
addEventListener('keydown', (e) => {
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  kIdx = k === KONAMI[kIdx] ? kIdx + 1 : k === KONAMI[0] ? 1 : 0;
  if (kIdx === KONAMI.length) { kIdx = 0; toggleOverdrive(); }
});

$('.nav-logo').addEventListener('click', () => { synth.sfx('click'); scene?.kick(1.2); });

/* ================= BOOTSTRAP ================= */
applyLang(lang, false, true);
fetchGithubStats();

// Auto-open Cyber Fighter online lobby if visited via ?fight=CODE invite link
const fightInvite = new URLSearchParams(location.search).get('fight');
if (fightInvite) {
  selectCabinet('fighter');
  openFighter(fightInvite);
}
