import { Injectable } from '@angular/core';
import {
  HttpClient,
  HttpErrorResponse,
  HttpParams,
} from '@angular/common/http';
import { forkJoin, Observable, of, throwError, timeout } from 'rxjs';
import { catchError, map, retry, switchMap } from 'rxjs/operators';
import { environment } from '../../environments/environment';
import {
  CamaraDespesaDto,
  Despesa,
  fromCamara,
  fromSenado,
  SenadoDespesaRow,
} from './despesas';

interface CamaraDespesasPage {
  dados: CamaraDespesaDto[];
  links: { rel: string; href: string }[];
}

/** Largest page the Câmara API accepts */
const ITENS_POR_PAGINA = 100;

@Injectable({
  providedIn: 'root',
})
export class CamaraDespesasClient {
  // The Câmara open-data API sends `Access-Control-Allow-Origin: *`; in development
  // the Angular proxy (src/proxy.conf.json) forwards /camara-api to it.
  baseUrl = environment.camaraApiUrl;
  // Senado CEAPS has no CORS, so the deploy workflow saves one file per senator and
  // year (scripts/update-senado-despesas-snapshot.mjs).
  senadoDespesasUrl = 'assets/data/senado-despesas';

  constructor(private httpClient: HttpClient) {}

  /**
   * Every expense of a deputy in a year. The API pages its results (15 rows by
   * default), so all pages are fetched: the first one says how many there are.
   */
  getDespesasDeputado(deputadoId: number, ano: number): Observable<Despesa[]> {
    return this.getPagina(deputadoId, ano, 1).pipe(
      switchMap(primeira => {
        const ultima = ultimaPagina(primeira);
        const resto = [];
        for (let pagina = 2; pagina <= ultima; pagina++) {
          resto.push(this.getPagina(deputadoId, ano, pagina));
        }
        return resto.length
          ? forkJoin(resto).pipe(map(paginas => [primeira, ...paginas]))
          : of([primeira]);
      }),
      map(paginas =>
        paginas.reduce(
          (all, page) => all.concat(page?.dados ?? []),
          [] as CamaraDespesaDto[]
        )
      ),
      map(dados => dados.map(fromCamara)),
      catchError(handleError)
    );
  }

  /** Every expense of a senator in a year, from the deploy-time snapshot */
  getDespesasSenador(codSenador: number, ano: number): Observable<Despesa[]> {
    return this.httpClient
      .get<
        SenadoDespesaRow[]
      >(`${this.senadoDespesasUrl}/${codSenador}-${ano}.json`)
      .pipe(
        map(rows => (rows || []).map(row => fromSenado(ano, row))),
        catchError((error: HttpErrorResponse) =>
          // No file: the senator had no expenses that year (or the snapshot is missing)
          error.status === 404 ? of([]) : handleError(error)
        )
      );
  }

  private getPagina(
    deputadoId: number,
    ano: number,
    pagina: number
  ): Observable<CamaraDespesasPage> {
    const params = new HttpParams()
      .set('ano', ano)
      .set('pagina', pagina)
      .set('itens', ITENS_POR_PAGINA)
      .set('ordem', 'ASC')
      .set('ordenarPor', 'mes');
    return this.httpClient
      .get<CamaraDespesasPage>(
        `${this.baseUrl}/deputados/${deputadoId}/despesas`,
        {
          params,
          headers: { Accept: 'application/json' },
        }
      )
      .pipe(timeout(30000), retry(2));
  }
}

function ultimaPagina(page: CamaraDespesasPage): number {
  const last = (page?.links ?? []).find(link => link.rel === 'last')?.href;
  const match = last ? /[?&]pagina=(\d+)/.exec(last) : null;
  return match ? Number(match[1]) : 1;
}

function handleError(error: HttpErrorResponse | Error): Observable<never> {
  console.error('Erro ao buscar despesas:', error);
  const status = (error as HttpErrorResponse)?.status;
  return throwError(() => ({
    status,
    message:
      status === 404
        ? 'Parlamentar não encontrado nos dados abertos.'
        : 'Não foi possível carregar as despesas agora. Tente novamente mais tarde.',
  }));
}
