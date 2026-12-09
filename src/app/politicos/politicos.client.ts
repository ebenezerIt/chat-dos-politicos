import { Injectable } from '@angular/core';
import {
  HttpClient,
  HttpErrorResponse,
  HttpHeaders,
  HttpParams,
} from '@angular/common/http';
import { map, Observable, throwError } from 'rxjs';
import { catchError, retry, shareReplay } from 'rxjs/operators';
import {
  ParliamentarianListResponse,
  ParliamentarianSingleResponse,
  CamaraVotacoesSnapshot,
  CamaraDeputyVote,
} from './ParlamentarianResponseDtos';

@Injectable({
  providedIn: 'root',
})
export class PoliticosClient {
  baseUrl = 'https://apirest2.politicos.org.br/api';
  // Static snapshot of ranking.org.br (it has no CORS, so the browser can't call it
  // directly). Refresh with `npm run update-ranking`.
  rankingApiUrl = 'assets/data/ranking.json';
  // Static snapshot of the Câmara open data votes (dadosabertos.camara.leg.br).
  // Refresh with `npm run update-votes`; the deploy workflow rebuilds it.
  camaraVotacoesUrl = 'assets/data/votacoes.json';
  camaraDeputyVotesUrl = 'assets/data/votos';
  private camaraVotacoes$?: Observable<CamaraVotacoesSnapshot>;
  listParliamentariansUrl = `${this.baseUrl}/parliamentarianranking`;
  listLawUrl = `${this.baseUrl}/law`;
  lawVoteUrl = `${this.baseUrl}/parliamentarianlawvote`;
  listParliamentarianVotesUrl = `${this.baseUrl}/parliamentarianranking/parliamentarian`;
  constructor(private httpClient: HttpClient) {}

  listParliamentarians(): Observable<ParliamentarianListResponse> {
    const httpOptions = {
      headers: new HttpHeaders({ Accept: 'application/json' }),
    };

    return this.httpClient
      .get<ParliamentarianListResponse>(
        this.rankingApiUrl,
        httpOptions
      )
      .pipe(retry(2), catchError(this.handleError));
  }

  /** All the main plenary votes in the snapshot, loaded once per session */
  getCamaraVotacoes(): Observable<CamaraVotacoesSnapshot> {
    if (!this.camaraVotacoes$) {
      this.camaraVotacoes$ = this.httpClient
        .get<CamaraVotacoesSnapshot>(this.camaraVotacoesUrl)
        .pipe(shareReplay(1));
    }
    return this.camaraVotacoes$;
  }

  /** How one deputy voted: [votacaoId, voteCode] pairs, keyed by Câmara deputy id */
  getCamaraDeputyVotes(camaraId: number): Observable<CamaraDeputyVote[]> {
    return this.httpClient.get<CamaraDeputyVote[]>(
      `${this.camaraDeputyVotesUrl}/${camaraId}.json`
    );
  }

  getParliamentarianVotesById(
    id: number
  ): Observable<ParliamentarianSingleResponse> {
    const searchParams = new HttpParams()
      .append('ParliamentarianId', id)
      .append('Year', 0)
      .append('IsParliamentarianPage', true)
      .append(
        'Include',
        'Parliamentarian.LawVotes.Law,Parliamentarian.LawVotes.LawStatus,Parliamentarian.Processes'
      );

    const httpOptions = {
      headers: new HttpHeaders({ Accept: 'application/json' }),
      params: searchParams,
    };

    return this.httpClient
      .get<ParliamentarianSingleResponse>(
        this.listParliamentarianVotesUrl,
        httpOptions
      )
      .pipe(
        map(list => list),
        retry(2),
        catchError(this.handleError)
      );
  }

  getLawList(): Observable<any> {
    const searchParams = new HttpParams()
      .append('Take', 200)
      .append('Skip', 0)
      .append('OrderBy', 'DateVoting+desc')
      .append('StatusId', 1)
      .append('Include', 'LawResumes.LawStatus');

    const httpOptions = {
      headers: new HttpHeaders({ Accept: 'application/json' }),
      params: searchParams,
    };

    return this.httpClient.get<any>(this.listLawUrl, httpOptions).pipe(
      map(list => list),
      retry(2),
      catchError(this.handleError)
    );
  }

  getLawVotesById(lawId: number): Observable<any> {
    const searchParams = new HttpParams()
      .append('lawId', lawId)
      .append('take', 513)
      .append(
        'Include',
        'Parliamentarian.Ranking,Parliamentarian.State,Parliamentarian.Party,LawStatus'
      )
      .append('Orderby', 'Parliamentarian.Nickname');
    const httpOptions = {
      headers: new HttpHeaders({ Accept: 'application/json' }),
      params: searchParams,
    };

    return this.httpClient
      .get<any>(this.lawVoteUrl, httpOptions)
      .pipe(retry(2), catchError(this.handleError));
  }

  getLawById(lawId: number): Observable<any> {
    const searchParams = new HttpParams()
      .append('id', lawId)
      .append('Include', 'LawResumes.LawStatus');
    const httpOptions = {
      headers: new HttpHeaders({ Accept: 'application/json' }),
      params: searchParams,
    };

    return this.httpClient
      .get<any>(this.listLawUrl, httpOptions)
      .pipe(retry(2), catchError(this.handleError));
  }

  getParliamentarianQuotasById(
    id: number
  ): Observable<ParliamentarianSingleResponse> {
    const searchParams = new HttpParams()
      .append('ParliamentarianId', id)
      .append('Year', 0)
      .append('Include', 'Parliamentarian.Quotas,Parliamentarian.Staffs');
    const httpOptions = {
      headers: new HttpHeaders({ Accept: 'application/json' }),
      params: searchParams,
    };

    return this.httpClient
      .get<ParliamentarianSingleResponse>(
        this.listParliamentarianVotesUrl,
        httpOptions
      )
      .pipe(retry(2), catchError(this.handleError));
  }

  handleError(error: HttpErrorResponse): Observable<never> {
    let errorMessage = '';
    if (error.error instanceof ErrorEvent) {
      // Erro ocorreu no lado do politicos
      errorMessage = error.error.message;
    } else {
      // Erro ocorreu no lado do servidor
      errorMessage = `Código do erro: ${error.status}, menssagem: ${error.message}`;
    }
    console.error(errorMessage);
    return throwError(() => errorMessage);
  }
}
