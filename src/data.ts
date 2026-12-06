/* ===================================================================
 *  data.ts — TUDO que é conteúdo mora aqui. Edite à vontade.
 * =================================================================== */
import {
  siGo, siTypescript, siRust, siJavascript, siCplusplus, siC, siNixos,
  siReact, siSvelte, siVite, siTailwindcss, siThreedotjs, siWebgl,
  siNodedotjs, siExpress, siPostgresql, siRedis, siSqlite, siSocketdotio,
  siGooglecloud, siCloudflare, siFirebase, siSupabase, siKubernetes,
  siDocker, siLinux, siTruenas, siGithubactions, siGit, siPnpm,
  siQt, siAndroid, siGradle, siKtor, siFfmpeg, siGithub, siProtonmail,
} from 'simple-icons';

export type Icon = { path: string; hex: string; title: string };

const awsIcon: Icon = {
  title: 'AWS',
  hex: 'FF9900',
  path: 'M6.76 10.04c0 .3.03.54.09.72.06.18.14.37.25.58.04.06.06.12.06.18 0 .08-.05.16-.15.24l-.51.34c-.07.05-.14.07-.21.07-.08 0-.16-.04-.24-.11a2.4 2.4 0 0 1-.29-.38 6 6 0 0 1-.25-.46c-.62.74-1.4 1.11-2.34 1.11-.67 0-1.2-.19-1.6-.57-.4-.38-.6-.89-.6-1.53 0-.68.24-1.23.72-1.65.48-.42 1.12-.63 1.94-.63.27 0 .55.02.84.06.29.04.59.11.9.18v-.6c0-.63-.13-1.06-.39-1.31-.26-.25-.71-.38-1.34-.38-.29 0-.59.04-.9.11-.31.07-.61.17-.9.29a.8.8 0 0 1-.29.08c-.11 0-.17-.08-.17-.25v-.39c0-.13.02-.23.06-.29.04-.06.12-.12.24-.18.29-.15.63-.27 1.03-.37.4-.1.82-.15 1.27-.15.97 0 1.68.22 2.13.66.45.44.67 1.11.67 2.01v2.65zm-3.25 1.17c.26 0 .53-.05.81-.14.28-.09.52-.26.73-.5.12-.15.21-.31.26-.49.05-.18.08-.4.08-.65v-.31c-.23-.06-.47-.1-.72-.13a6 6 0 0 0-.74-.05c-.52 0-.91.11-1.16.32-.25.21-.38.51-.38.9 0 .37.09.64.28.82.19.15.47.23.84.23zm6.45.93c-.14 0-.24-.03-.31-.08-.07-.05-.13-.16-.18-.32L7.5 5.26a1.4 1.4 0 0 1-.07-.32c0-.13.06-.2.19-.2h.79c.15 0 .25.03.32.08.07.05.13.16.17.32l1.42 5.6 1.32-5.6c.04-.16.1-.27.17-.32.07-.05.18-.08.33-.08h.65c.15 0 .25.03.32.08.07.05.13.16.17.32l1.33 5.67 1.46-5.67c.05-.16.11-.27.18-.32.07-.05.17-.08.32-.08h.75c.13 0 .2.07.2.2 0 .04-.01.08-.02.13s-.03.11-.05.2l-2.03 6.48c-.05.16-.11.27-.18.32-.07.05-.17.08-.31.08h-.7c-.15 0-.26-.03-.33-.08-.07-.05-.13-.16-.17-.33l-1.31-5.46-1.3 5.45c-.04.17-.1.28-.17.33-.07.05-.18.08-.33.08h-.7zm10.17.22c-.43 0-.85-.05-1.26-.15-.41-.1-.73-.21-.95-.34a.58.58 0 0 1-.25-.24.7.7 0 0 1-.06-.29v-.4c0-.17.06-.25.18-.25.05 0 .1.01.14.03l.19.08c.28.13.59.23.92.29.33.07.66.1.99.1.52 0 .93-.09 1.22-.28.29-.19.44-.45.44-.79 0-.23-.07-.42-.22-.57-.15-.15-.42-.29-.82-.42l-1.18-.37c-.6-.19-1.04-.46-1.32-.81a1.94 1.94 0 0 1-.42-1.23c0-.35.08-.67.23-.94.15-.27.35-.51.6-.7.25-.19.55-.34.89-.44.34-.1.7-.15 1.09-.15.2 0 .39.01.58.04.19.03.37.06.54.1.17.04.33.09.48.14.15.05.27.11.35.16.11.07.19.14.24.22.05.08.07.17.07.29v.37c0 .17-.06.25-.18.25-.06 0-.16-.03-.29-.1-.44-.2-.94-.3-1.48-.3-.47 0-.84.08-1.11.24-.27.16-.4.41-.4.75 0 .23.08.42.24.57.16.15.46.3.9.44l1.16.36c.59.19 1.02.44 1.29.76.27.32.4.72.4 1.18 0 .36-.07.69-.22.98-.15.29-.35.54-.61.74-.26.2-.57.36-.93.47-.37.13-.77.18-1.2.18zM21.48 16.58c-2.61 1.93-6.4 2.95-9.66 2.95-4.57 0-8.69-1.69-11.8-4.5-.24-.22-.03-.52.27-.35 3.36 1.95 7.51 3.13 11.8 3.13 2.89 0 6.08-.6 9-1.84.44-.19.81.29.39.61zm1.08-1.24c-.33-.43-2.21-.2-3.05-.1-.26.03-.3-.19-.07-.35 1.5-1.05 3.95-.75 4.24-.4.28.36-.07 2.83-1.48 4.01-.22.18-.42.08-.33-.15.32-.8 1.03-2.59.69-3.01z',
};

export const profile = {
  first: 'GABRIEL',
  last: 'JESUS',
  jp: 'ガブリエル・ジェズス',
  handle: 'gabrieljcodes',
  level: 21,
  location: 'Rio de Janeiro, RJ — Brasil',
  email: 'gabrieljesus.pn@proton.me',
  github: 'https://github.com/gabrieljcodes',
  linkedin: '', // ex.: 'https://www.linkedin.com/in/seu-usuario' — deixe vazio para esconder
  cv: '/cv.pdf',
  cvEn: '/cv-en.pdf',
  photo: '/pfp.webp', // colocado em /public/pfp.webp
  roles: [
    'desenvolvedor full-stack',
    'engenharia de back-end & sistemas',
    'arquitetura cloud & devops',
    'aplicações desktop & tempo real',
    'integrações & automação',
  ],
  bio: [
    'Olá! Eu sou o <strong>Gabriel</strong>, desenvolvedor de software do Rio de Janeiro focado em construir soluções <em>de ponta a ponta</em> — de APIs e serviços de alta performance em Go, Rust e C++ até interfaces web modernas em React e Svelte.',
    'Gosto de atuar onde <strong>engenharia encontra produto</strong>: arquiteturas em tempo real com WebSockets, aplicações desktop nativas com aceleração por GPU, integrações multiplataforma e deploys confiáveis em <strong>Docker, Linux e Cloud</strong> (GCP e AWS).',
    'Nas horas vagas, mantenho um pequeno homelab declarativo em NixOS para testar redes, containers e automação. Busco sempre entregar <em>código limpo, performance real e boa experiência de uso</em>.',
  ],
  facts: [
    ['PERFIL', 'Software Developer'],
    ['BASE', 'Rio de Janeiro · BR'],
    ['IDIOMAS', 'PT-BR · EN'],
    ['SISTEMA', 'Linux · NixOS'],
    ['FOCO', 'Back-end · Cloud · Desktop'],
    ['STATUS', 'Aberto a oportunidades'],
  ] as [string, string][],
  stats: [
    ['BACK-END', 92],
    ['FRONT-END', 82],
    ['CLOUD', 86],
    ['SISTEMAS', 84],
    ['DEVOPS', 80],
  ] as [string, number][],
};

/* ---------- STACK (cada grupo vira uma fita cassete) ---------- */
export type Tier = 1 | 2 | 3; // 3 = diário · 2 = frequente · 1 = explorando
export type Skill = { name: string; icon?: Icon; tier: Tier };
export type SkillGroup = { id: string; title: string; jp: string; side: string; colors: [string, string]; items: Skill[] };

export const stack: SkillGroup[] = [
  {
    id: 'lang', title: 'LINGUAGENS', jp: '言語', side: 'A', colors: ['#ff2bd6', '#ffb86b'],
    items: [
      { name: 'Go', icon: siGo, tier: 3 },
      { name: 'Rust', icon: siRust, tier: 3 },
      { name: 'JavaScript', icon: siJavascript, tier: 2 },
      { name: 'TypeScript', icon: siTypescript, tier: 2 },
      { name: 'C++', icon: siCplusplus, tier: 2 },
      { name: 'C', icon: siC, tier: 2 },
    ],
  },
  {
    id: 'front', title: 'FRONT & 3D', jp: 'フロント', side: 'B', colors: ['#00f0ff', '#7b5cff'],
    items: [
      { name: 'React', icon: siReact, tier: 3 },
      { name: 'Svelte', icon: siSvelte, tier: 2 },
      { name: 'Vite', icon: siVite, tier: 3 },
      { name: 'Tailwind', icon: siTailwindcss, tier: 2 },
      { name: 'Three.js', icon: siThreedotjs, tier: 2 },
      { name: 'WebGL', icon: siWebgl, tier: 1 },
    ],
  },
  {
    id: 'back', title: 'BACK & DADOS', jp: 'バックエンド', side: 'A', colors: ['#ffe66d', '#ff5f6d'],
    items: [
      { name: 'Node.js', icon: siNodedotjs, tier: 3 },
      { name: 'Express', icon: siExpress, tier: 2 },
      { name: 'PostgreSQL', icon: siPostgresql, tier: 3 },
      { name: 'pgvector', icon: siPostgresql, tier: 2 },
      { name: 'Redis', icon: siRedis, tier: 2 },
      { name: 'SQLite / FTS5', icon: siSqlite, tier: 2 },
      { name: 'WebSockets', icon: siSocketdotio, tier: 2 },
    ],
  },
  {
    id: 'cloud', title: 'CLOUD & SERVIÇOS', jp: 'クラウド', side: 'B', colors: ['#b967ff', '#ff2bd6'],
    items: [
      { name: 'Google Cloud', icon: siGooglecloud, tier: 3 },
      { name: 'AWS', icon: awsIcon, tier: 2 },
      { name: 'Cloudflare', icon: siCloudflare, tier: 3 },
      { name: 'Firebase', icon: siFirebase, tier: 2 },
      { name: 'Supabase', icon: siSupabase, tier: 2 },
      { name: 'Kubernetes', icon: siKubernetes, tier: 1 },
    ],
  },
  {
    id: 'infra', title: 'INFRA & DEVOPS', jp: 'インフラ', side: 'A', colors: ['#05ffa1', '#00b3ff'],
    items: [
      { name: 'Docker', icon: siDocker, tier: 3 },
      { name: 'Linux', icon: siLinux, tier: 3 },
      { name: 'NixOS', icon: siNixos, tier: 3 },
      { name: 'TrueNAS', icon: siTruenas, tier: 2 },
      { name: 'GitHub Actions', icon: siGithubactions, tier: 2 },
      { name: 'Git', icon: siGit, tier: 3 },
      { name: 'pnpm', icon: siPnpm, tier: 2 },
    ],
  },
  {
    id: 'desk', title: 'DESKTOP & MÍDIA', jp: 'デスクトップ', side: 'B', colors: ['#ff8a00', '#ff2bd6'],
    items: [
      { name: 'egui (Rust)', icon: siRust, tier: 2 },
      { name: 'PyQt6', icon: siQt, tier: 2 },
      { name: 'Android', icon: siAndroid, tier: 1 },
      { name: 'Gradle', icon: siGradle, tier: 1 },
      { name: 'Ktor', icon: siKtor, tier: 1 },
      { name: 'FFmpeg', icon: siFfmpeg, tier: 2 },
    ],
  },
];

/* ---------- PROJETOS (cada um vira uma fita VHS) ---------- */
export type Category = 'services' | 'tools' | 'games';
export type LogoStyle = 'svg' | 'susu' | 'dlss' | 'hegemonia';
export type Project = {
  id: string;
  title: string;
  jp?: string;
  tagline: string;
  desc: string;
  highlights: string[];
  category: Category;
  tech: string[];
  year: string;
  repo?: string;
  demo?: string;
  featured?: boolean;
  colors: [string, string];
  rating: string;
  logo: string;
  logoStyle: LogoStyle;
};

export const categories: { id: Category | 'all'; label: string }[] = [
  { id: 'all', label: 'TODOS' },
  { id: 'services', label: 'SERVIÇOS & BOTS' },
  { id: 'tools', label: 'DESKTOP' },
  { id: 'games', label: 'WEB / JOGOS' },
];

export const projects: Project[] = [
  {
    id: 'susu', title: 'Susu-chan', jp: 'ススちゃん', featured: true, category: 'services', year: '2026', rating: 'GO',
    tagline: 'Assistente conversacional multiplataforma para Discord e WhatsApp.',
    desc: 'Plataforma de mensageria e automação com busca semântica, pipeline de áudio em tempo real e execução isolada de scripts. Back-end concorrente em Go, painel administrativo em React 19, busca vetorial no PostgreSQL e sandbox WASM.',
    highlights: ['Back-end concorrente em Go integrado ao Discord e WhatsApp', 'Busca semântica de baixa latência com PostgreSQL (pgvector) + Redis', 'Pipeline de áudio STT/TTS acelerado por GPU (CUDA)', 'Sandbox seguro para execução de código com Wazero + QuickJS (WASM)'],
    tech: ['Go', 'TypeScript', 'React', 'PostgreSQL', 'pgvector', 'Redis', 'Docker', 'WASM'],
    repo: 'https://github.com/gabrieljcodes/Susu-chan', colors: ['#ff2bd6', '#9b5cff'],
    logo: '/logos/susu.webp', logoStyle: 'susu',
  },
  {
    id: 'dlss', title: 'DLSS Studio', jp: 'ディープ', category: 'tools', year: '2026', rating: 'C++',
    tagline: 'Processamento offline de imagens e vídeos com aceleração RTX.',
    desc: 'Aplicação desktop nativa e CLI em C++ para reconstrução de detalhes e upscaling offline de imagens e vídeos usando DirectX 12 e NVIDIA NGX diretamente em hardware RTX — sem Python nem runtimes externos.',
    highlights: ['Pipeline unificado de Super Resolution e reconstrução via DirectX 12 / NVIDIA NGX', 'Decode/Encode por hardware via NVDEC e NVENC com ring buffer assíncrono', 'Comparador split-screen, mapa de diferenças e zoom fluido até 1600%', 'Telemetria de GPU e VRAM em tempo real via DXGI e NVML'],
    tech: ['C++', 'DirectX 12', 'NVIDIA NGX', 'DLSS 5', 'NVENC', 'NVML'],
    repo: 'https://github.com/gabrieljcodes/DLSS-Studio', colors: ['#00f0ff', '#7b5cff'],
    logo: '/logos/dlss.webp', logoStyle: 'dlss',
  },
  {
    id: 'hegemonia', title: 'Hegemonia', jp: 'ヘゲモニア', featured: true, category: 'games', year: '2025', rating: 'MULTI',
    tagline: 'Estratégia geopolítica multiplayer em tempo real no navegador.',
    desc: 'Arquitetura cliente-servidor autoritativa em tempo real estilo War/Risk, com sincronização via WebSockets, mapas geográficos reais (Natural Earth / TopoJSON) e monorepo pnpm com suíte de testes automatizados.',
    highlights: ['Servidor autoritativo com Colyseus e WebSockets', 'Mapas vetoriais reais (TopoJSON / Natural Earth)', 'Interface reativa em Svelte 5', 'Testes automatizados com Vitest e deploy em Docker'],
    tech: ['TypeScript', 'Svelte', 'Colyseus', 'WebSockets', 'Vitest', 'Docker'],
    repo: 'https://github.com/Phoenix7290/hegemonia', colors: ['#ffe66d', '#ff2bd6'],
    logo: '/logos/hegemonia.webp', logoStyle: 'hegemonia',
  },
  {
    id: 'disbox', title: 'Disbox', jp: 'ディスボックス', featured: true, category: 'services', year: '2026', rating: 'GO',
    tagline: 'Ecossistema para gerenciar downloads em nuvem direto do Discord.',
    desc: 'Serviço em Go integrado à API do TorBox para gerenciar filas e downloads em tempo real via Discord, acompanhado de CLI própria, extensão de navegador e dashboard web containerizado.',
    highlights: ['Integração completa com a API do TorBox em Go', 'Comandos slash e acompanhamento em tempo real no Discord', 'Ecossistema modular com CLI em Go e extensão web', 'Deploy reproduzível e containerizado com Docker'],
    tech: ['Go', 'TypeScript', 'Discord API', 'Vite', 'Docker'],
    repo: 'https://github.com/gabrieljcodes/disbox', colors: ['#00f0ff', '#ff2bd6'],
    logo: '/logos/disbox.svg', logoStyle: 'svg',
  },
  {
    id: 'clapper', title: 'Clapper', jp: 'クラッパー', category: 'services', year: '2026', rating: 'GO',
    tagline: 'Curadoria, sorteio e avaliação de filmes integrado ao TMDB.',
    desc: 'Serviço em Go para gerenciar listas colaborativas de filmes, sorteios, avaliações e estatísticas por servidor no Discord, com integração à API do TMDB e migrações SQL versionadas.',
    highlights: ['Integração com a API do TMDB', 'Sistema de avaliações, sorteios e métricas por servidor', 'Persistência relacional com migrations SQL versionadas em Go'],
    tech: ['Go', 'Discord API', 'TMDB API', 'SQL'],
    repo: 'https://github.com/gabrieljcodes/clapper', colors: ['#ffe66d', '#ff2bd6'],
    logo: '/logos/clapper.svg', logoStyle: 'svg',
  },
];

export const contactIcons = { github: siGithub, mail: siProtonmail };
