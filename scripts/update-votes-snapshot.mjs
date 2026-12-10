// Builds a static snapshot of how each federal deputy voted in the main plenary
// votes of the current legislature, from the Câmara dos Deputados open data
// bulk files (https://dadosabertos.camara.leg.br/swagger/api.html#staticfile).
//
// Output (served by the app from GitHub Pages):
//   src/assets/data/votacoes.json        the votes: id, date, bill, summary, result
//   src/assets/data/votos/<idCamara>.json one file per deputy: [[voteId, vote], ...]
// Files used per year: votacoes, votacoesVotos and votacoesProposicoes.
//
// Usage: npm run update-votes   (needs Node 18+ for the global fetch)

import { writeFile, mkdir, rm } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = 'https://dadosabertos.camara.leg.br/arquivos';
const DATA_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../src/assets/data');
// The 57th legislature started on 2023-02-01
const FIRST_YEAR = Number(process.env.VOTES_FIRST_YEAR || 2023);
const LAST_YEAR = new Date().getFullYear();

// Vote codes used by the app (1 and 2 match the old politicos.org.br lawStatusId)
const VOTE_CODES = {
  Sim: 1,
  Não: 2,
  Abstenção: 3,
  Obstrução: 4,
  'Artigo 17': 6,
};

// Keep the votes on a bill itself (approve/reject the bill, its substitute or a
// constitutional amendment), not procedural ones (requests, highlights, amendments).
const MAIN_BILL = /(Projeto|Proposta de Emenda|Medida Provisória|Substitutivo|Subemenda Substitutiva)/;
const PROCEDURAL = /^(Aprovad|Rejeitad)[oa]s? (o |a |os |as )?(Requerimento|Destaque|Emenda|Redação|Parecer)/i;

export function isMainVote(votacao) {
  const text = String(votacao.descricao ?? '');
  return (
    votacao.siglaOrgao === 'PLEN' &&
    /^(Aprovad|Rejeitad)[oa]s?\b/i.test(text) &&
    MAIN_BILL.test(text.slice(0, 90)) &&
    !PROCEDURAL.test(text)
  );
}

// "... Projeto de Lei nº 9.133, de 2017 ..." -> { numero: 9133, ano: 2017 }
function billNumberIn(text) {
  const match = /n[º°o]\s*([\d.]+),?\s*de\s*(\d{4})/.exec(text ?? '');
  return match ? { numero: Number(match[1].replace(/\./g, '')), ano: Number(match[2]) } : null;
}

// Drops the "Sim: 297; Não: 107; ..." tally the Câmara appends to descriptions
const withoutTally = text => String(text ?? '').replace(/\s*Sim:\s*\d+;.*$/s, '').trim();

// Adds the main votes of the given years to `snapshot` (pass the same object to
// process one year at a time: each year's votes file is ~100 MB).
export function buildSnapshot(years, snapshot = { votacoes: [], votesByDeputy: new Map() }) {
  const { votacoes, votesByDeputy } = snapshot;

  for (const { votacoes: allVotacoes, votos, proposicoes: votedBills } of years) {
    const withNominalVotes = new Set(votos.map(v => v.idVotacao));
    const selected = allVotacoes.filter(v => withNominalVotes.has(v.id) && isMainVote(v));
    const selectedIds = new Set(selected.map(v => v.id));

    const billsByVotacao = new Map();
    for (const row of votedBills) {
      if (!selectedIds.has(row.idVotacao)) continue;
      const list = billsByVotacao.get(row.idVotacao) ?? [];
      list.push(row.proposicao_);
      billsByVotacao.set(row.idVotacao, list);
    }

    for (const votacao of selected) {
      const proposicoes = (billsByVotacao.get(votacao.id) ?? []).filter(Boolean);
      // A votação id is "<idProposicao>-<n>", where idProposicao is the bill voted on
      const mainId = Number(String(votacao.id).split('-')[0]);
      const number = billNumberIn(votacao.descricao);
      const proposicao =
        proposicoes.find(p => Number(p.id) === mainId) ||
        (number &&
          proposicoes.find(p => Number(p.numero) === number.numero && Number(p.ano) === number.ano)) ||
        proposicoes[0];
      votacoes.push({
        id: votacao.id,
        data: votacao.dataHoraRegistro || votacao.data,
        titulo: proposicao?.titulo || withoutTally(votacao.descricao).slice(0, 60),
        ementa: proposicao?.ementa || '',
        resultado: withoutTally(votacao.descricao),
        aprovacao: votacao.aprovacao,
        votosSim: votacao.votosSim,
        votosNao: votacao.votosNao,
        idProposicao: proposicao?.id ?? null,
      });
    }

    for (const voto of votos) {
      if (!selectedIds.has(voto.idVotacao)) continue;
      const code = VOTE_CODES[voto.voto];
      const deputyId = voto.deputado_?.id;
      if (!code || !deputyId) continue;
      const list = votesByDeputy.get(String(deputyId)) ?? [];
      list.push([voto.idVotacao, code]);
      votesByDeputy.set(String(deputyId), list);
    }
  }

  votacoes.sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));
  return snapshot;
}

async function download(path) {
  const url = `${BASE}/${path}`;
  const response = await fetch(url, { headers: { Accept: 'application/json' } });
  if (response.status === 404) return null; // the year's file isn't published yet
  if (!response.ok) throw new Error(`${url} -> HTTP ${response.status}`);
  return (await response.json()).dados ?? [];
}

async function main() {
  const snapshot = { votacoes: [], votesByDeputy: new Map() };
  for (let year = FIRST_YEAR; year <= LAST_YEAR; year++) {
    const [votacoes, votos, proposicoes] = await Promise.all([
      download(`votacoes/json/votacoes-${year}.json`),
      download(`votacoesVotos/json/votacoesVotos-${year}.json`),
      download(`votacoesProposicoes/json/votacoesProposicoes-${year}.json`),
    ]);
    if (!votacoes || !votos) {
      console.warn(`No vote files for ${year}, skipping`);
      continue;
    }
    console.log(`${year}: ${votacoes.length} votações, ${votos.length} votos`);
    buildSnapshot([{ votacoes, votos, proposicoes: proposicoes ?? [] }], snapshot);
  }

  const { votacoes, votesByDeputy } = snapshot;
  if (!votacoes.length) throw new Error('No votes selected; refusing to write an empty snapshot');

  const lastSync = new Date().toISOString();
  await mkdir(DATA_DIR, { recursive: true });
  await writeFile(resolve(DATA_DIR, 'votacoes.json'), JSON.stringify({ lastSync, votacoes }) + '\n');

  const votosDir = resolve(DATA_DIR, 'votos');
  await rm(votosDir, { recursive: true, force: true });
  await mkdir(votosDir, { recursive: true });
  for (const [deputyId, votes] of votesByDeputy) {
    await writeFile(resolve(votosDir, `${deputyId}.json`), JSON.stringify(votes) + '\n');
  }

  console.log(
    `Saved ${votacoes.length} votações and the votes of ${votesByDeputy.size} deputies to ${DATA_DIR}`
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main();
}
