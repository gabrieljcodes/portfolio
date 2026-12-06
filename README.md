# Gabriel Jesus — Portfolio

Personal developer portfolio built with **TypeScript**, **Vite**, and **Three.js** in an interactive retrowave / vaporwave aesthetic.

## Highlights

- **3D Interactive Retrowave Highway** (`src/scene.ts`) — procedural GLSL terrain, sliced sunset, roadside palms, UnrealBloom, scroll-linked sunset, and live Outrun ↔ Vaporwave theme switching.
- **Neon Drift '84** (`src/game.ts`, `src/car.ts`) — playable 3D Three.js arcade racer with custom sculpted 80s supercar, 3 lanes, nitro boost, near-miss combos, neon shield, and persistent high score.
- **GJ-Walkman WM-84** (`src/audio.ts`) — 5-track CC-BY 4.0 synthwave/vaporwave music deck with real-time 16-bar Web Audio spectrum analyzer, spinning reels, and reactive 3D visuals.
- **Bilingual (PT-BR / EN)** (`src/i18n.ts`) — instant language toggle across all sections, terminal, projects, game HUD, and downloadable PDF resume.
- **Editorial LaTeX Resume** (`resume/`) — 1-page PT-BR & EN PDFs compiled with `tectonic` and served at `/cv.pdf` and `/cv-en.pdf`.

## Development

```bash
npm install
npm run dev
```

## Production Build & Cloudflare Pages

- **Build command:** `npm run build`
- **Build output directory:** `dist`
- **Node version:** `22` (configured via `.node-version`)

## Rebuilding the LaTeX Resumes

```bash
cd resume
tectonic cv-pt.tex && cp cv-pt.pdf ../public/cv.pdf
tectonic cv-en.tex && cp cv-en.pdf ../public/cv-en.pdf
```

## Music Attribution (CC-BY 4.0)

- *Neon Laser Horizon*, *Miami Viceroy*, *Laserpack* — Kevin MacLeod (`incompetech.com`)
- *Bush Week*, *Sparkwood & 21* — Nihilore (`nihilore.com`)
