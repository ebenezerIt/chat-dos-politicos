// Downloads the current ranking from ranking.org.br and saves it as a static
// snapshot the app can serve from GitHub Pages (the API has no CORS headers,
// so the browser cannot call it directly in production).
//
// Usage: npm run update-ranking

import { writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const API = 'https://ranking.org.br/api/filter-items-ranking';
const OUTPUT = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../src/assets/data/ranking.json'
);
const PER_PAGE = 200;

// current_tab: 0 = parliamentarians, 1 = parties, 2 = states
async function fetchTab(tab) {
  const items = [];
  let meta = {};
  for (let page = 1; ; page++) {
    const url = `${API}?page=${page}&per_page=${PER_PAGE}&current_tab=${tab}&ordem=desc&ordenar_por=pontuacao`;
    const response = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!response.ok) {
      throw new Error(`${url} -> HTTP ${response.status}`);
    }
    const body = await response.json();
    items.push(...body.items);
    meta = body;
    if (page >= (body.totalPages ?? 1)) break;
  }
  return { items, lastSync: meta.lastSync };
}

const normalize = text =>
  String(text ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toUpperCase();

const [parliamentarians, parties, states] = await Promise.all([
  fetchTab(0),
  fetchTab(1),
  fetchTab(2),
]);

const partyAcronyms = new Map(parties.items.map(p => [normalize(p.nome), p.sigla]));
// Names some parliamentarians still carry that the parties tab no longer lists
partyAcronyms.set(normalize('Partido Progressista'), 'PP');
const stateAcronyms = new Map(states.items.map(s => [normalize(s.nome), s.sigla]));

const items = parliamentarians.items
  .filter(item => item.pontuavel)
  .map(item => ({
    id: item.id,
    // Câmara deputy id, taken from the official photo URL (.../bandep/204528.jpg)
    id_camara: Number(/bandep\/(\d+)/.exec(item.url_foto ?? '')?.[1]) || null,
    nome: item.nome,
    nome_eleitoral: item.nome_eleitoral,
    url_foto: item.url_foto,
    cargo: item.cargo,
    partido: partyAcronyms.get(normalize(item.partido)) ?? item.partido,
    uf: stateAcronyms.get(normalize(item.uf)) ?? item.uf,
    composicao_pontuacao: {
      pontuacao: item.composicao_pontuacao?.pontuacao,
      ranking_geral: item.composicao_pontuacao?.ranking_geral,
    },
  }));

const unmapped = items.filter(i => i.uf.length !== 2 || i.partido.length > 15);
if (unmapped.length) {
  console.warn(
    `${unmapped.length} entries kept a full party/state name:`,
    [...new Set(unmapped.map(i => `${i.partido} / ${i.uf}`))]
  );
}

await mkdir(dirname(OUTPUT), { recursive: true });
await writeFile(
  OUTPUT,
  JSON.stringify({ lastSync: parliamentarians.lastSync, items }) + '\n'
);
console.log(`Saved ${items.length} parliamentarians (lastSync ${parliamentarians.lastSync}) to ${OUTPUT}`);
