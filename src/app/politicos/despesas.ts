/** One expense of a deputy (Câmara CEAP) or senator (Senado CEAPS), in a common shape */
export interface Despesa {
  ano: number;
  mes: number;
  tipoDespesa: string;
  fornecedor: string;
  cnpjCpf: string;
  documento: string;
  data: string | null;
  /** Amount reimbursed: what was actually paid from the quota */
  valor: number;
  /** Amount on the receipt, when the Câmara reimbursed less (glosa) */
  valorDocumento?: number;
  urlDocumento?: string | null;
  detalhamento?: string | null;
}

export type FonteDespesas = 'camara' | 'senado';

/** Row of GET /api/v2/deputados/{id}/despesas */
export interface CamaraDespesaDto {
  ano: number;
  mes: number;
  tipoDespesa: string;
  tipoDocumento: string;
  dataDocumento: string | null;
  numDocumento: string;
  nomeFornecedor: string;
  cnpjCpfFornecedor: string;
  urlDocumento: string | null;
  valorDocumento: number;
  valorGlosa: number;
  valorLiquido: number;
}

/**
 * The Câmara API returns `valorLiquido` with the wrong sign for most rows
 * (e.g. valorDocumento 185.27, valorGlosa 0, valorLiquido -185.27), so the
 * net amount is computed from its definition: document value minus glosa.
 * Credits (cancelled tickets) keep their negative valorDocumento.
 */
export function fromCamara(dto: CamaraDespesaDto): Despesa {
  const valorDocumento = Number(dto.valorDocumento) || 0;
  const valor = round2(valorDocumento - (Number(dto.valorGlosa) || 0));
  return {
    ano: dto.ano,
    mes: dto.mes,
    tipoDespesa: dto.tipoDespesa || 'Outros',
    fornecedor: dto.nomeFornecedor || '',
    cnpjCpf: dto.cnpjCpfFornecedor || '',
    documento: dto.numDocumento || '',
    data: dto.dataDocumento || null,
    valor,
    valorDocumento: valorDocumento !== valor ? valorDocumento : undefined,
    urlDocumento: dto.urlDocumento || null,
  };
}

/**
 * Senate snapshot row, written by scripts/update-senado-despesas-snapshot.mjs:
 * [mes, tipoDespesa, fornecedor, cpfCnpj, documento, data, valor, detalhamento]
 */
export type SenadoDespesaRow = [
  number,
  string,
  string,
  string,
  string,
  string | null,
  number,
  string | null,
];

export function fromSenado(ano: number, row: SenadoDespesaRow): Despesa {
  const [
    mes,
    tipoDespesa,
    fornecedor,
    cnpjCpf,
    documento,
    data,
    valor,
    detalhamento,
  ] = row;
  return {
    ano,
    mes,
    tipoDespesa: (tipoDespesa || 'Outros').trim(),
    fornecedor: fornecedor || '',
    cnpjCpf: cnpjCpf || '',
    documento: documento || '',
    data: data || null,
    valor: Number(valor) || 0,
    urlDocumento: null,
    detalhamento: detalhamento || null,
  };
}

/** Senator code used by the Senado open data, taken from the official photo URL */
export function senadoIdFromPhoto(photo?: string | null): number | null {
  const match = /senador(\d+)\.jpg/i.exec(photo || '');
  return match ? Number(match[1]) : null;
}

/**
 * Monthly CEAP limit per state, in R$ (Anexo do Ato da Mesa nº 43/2009, wording
 * of Ato da Mesa nº 270/2023, in force since 2023-02-01).
 */
const CEAP_MENSAL_2023: { [uf: string]: number } = {
  AC: 50426.26,
  AL: 46737.9,
  AM: 49363.92,
  AP: 49168.58,
  BA: 44804.65,
  CE: 48245.57,
  DF: 36582.46,
  ES: 43217.71,
  GO: 41300.86,
  MA: 47945.49,
  MG: 41886.51,
  MS: 46336.64,
  MT: 45221.83,
  PA: 48021.25,
  PB: 47826.36,
  PE: 47470.6,
  PI: 46765.57,
  PR: 44665.66,
  RJ: 41553.77,
  RN: 48525.79,
  RO: 49466.29,
  RR: 51406.33,
  RS: 46669.7,
  SC: 45671.58,
  SE: 45933.06,
  SP: 42837.33,
  TO: 45297.41,
};

/** Ato da Mesa nº 244/2026 (in force 2026-02-20) raised the limits by the IPCA, 13,75% */
const REAJUSTE_2026 = 1.1375;

/** Monthly CEAP limit of a deputy of the given state in the given month, or null if unknown */
export function limiteMensalCeap(
  uf: string,
  ano: number,
  mes: number
): number | null {
  const base = CEAP_MENSAL_2023[(uf || '').toUpperCase()];
  if (!base || ano < 2023 || (ano === 2023 && mes < 2)) {
    return null;
  }
  const reajustado = ano > 2026 || (ano === 2026 && mes >= 3);
  return round2(reajustado ? base * REAJUSTE_2026 : base);
}

/**
 * Quota available to a deputy in a year: the sum of the monthly limits, up to the
 * current month for the current year. Null for years before the current limits.
 */
export function limiteCeapNoAno(
  uf: string,
  ano: number,
  hoje = new Date()
): number | null {
  const ultimoMes = ano === hoje.getFullYear() ? hoje.getMonth() + 1 : 12;
  if (ano > hoje.getFullYear()) {
    return null;
  }
  let total = 0;
  // The 57th legislature (and these limits) started on 2023-02-01
  for (let mes = ano === 2023 ? 2 : 1; mes <= ultimoMes; mes++) {
    const limite = limiteMensalCeap(uf, ano, mes);
    if (limite == null) {
      return null;
    }
    total += limite;
  }
  return round2(total);
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
