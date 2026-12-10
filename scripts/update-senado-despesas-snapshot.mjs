// Builds a static snapshot of the senators' expenses (CEAPS) from the Senado open
// data (https://adm.senado.gov.br/adm-dadosabertos/swagger-ui/index.html). That API
// sends no CORS header, so the browser can't call it; the deploy workflow runs this.
//
// Output (served by the app from GitHub Pages), one file per senator and year:
//   src/assets/data/senado-despesas/<codSenador>-<ano>.json
//   [[mes, tipoDespesa, fornecedor, cpfCnpj, documento, data, valorReembolsado, detalhamento], ...]
// codSenador is the number in the senator's official photo URL (senador<cod>.jpg).
//
// Usage: npm run update-senado-despesas   (needs Node 18+ for the global fetch)

import { writeFile, mkdir, rm } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const API = 'https://adm.senado.gov.br/adm-dadosabertos/api/v1/senadores/despesas_ceaps';
const OUT_DIR = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../src/assets/data/senado-despesas'
);
// The 57th legislature started in 2023; the app lists the years from then on
const FIRST_YEAR = Number(process.env.DESPESAS_FIRST_YEAR || 2023);
const LAST_YEAR = new Date().getFullYear();

/** Groups one year of CEAPS rows by senator, in the compact row format the app reads */
export function groupBySenator(rows) {
  const bySenator = new Map();
  for (const row of rows) {
    if (!row || row.codSenador == null) continue;
    const list = bySenator.get(row.codSenador) ?? [];
    list.push([
      Number(row.mes) || 0,
      String(row.tipoDespesa ?? '').trim() || 'Outros',
      row.fornecedor ?? '',
      row.cpfCnpj ?? '',
      row.documento ?? '',
      row.data ?? null,
      Number(row.valorReembolsado) || 0,
      row.detalhamento ? String(row.detalhamento).trim() : null,
    ]);
    bySenator.set(row.codSenador, list);
  }
  for (const list of bySenator.values()) {
    list.sort((a, b) => a[0] - b[0] || String(a[5]).localeCompare(String(b[5])));
  }
  return bySenator;
}

async function fetchYear(ano) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(`${API}/${ano}`, { headers: { Accept: 'application/json' } });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const rows = await response.json();
      if (!Array.isArray(rows)) throw new Error('unexpected response');
      return rows;
    } catch (error) {
      if (attempt >= 3) throw new Error(`CEAPS ${ano}: ${error.message}`);
      await new Promise(done => setTimeout(done, 5000 * attempt));
    }
  }
}

async function main() {
  await rm(OUT_DIR, { recursive: true, force: true });
  await mkdir(OUT_DIR, { recursive: true });

  let files = 0;
  for (let ano = FIRST_YEAR; ano <= LAST_YEAR; ano++) {
    const rows = await fetchYear(ano);
    const bySenator = groupBySenator(rows);
    for (const [codSenador, list] of bySenator) {
      await writeFile(resolve(OUT_DIR, `${codSenador}-${ano}.json`), JSON.stringify(list));
      files++;
    }
    console.log(`${ano}: ${rows.length} despesas de ${bySenator.size} senadores`);
  }
  console.log(`${files} arquivos em ${OUT_DIR}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error);
    process.exit(1);
  });
}
