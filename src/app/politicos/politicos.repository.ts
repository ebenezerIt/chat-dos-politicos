import { Injectable } from '@angular/core';
import { map, Observable, Subject } from 'rxjs';
import {
  Expenditure,
  ParliamentarianListResponse,
  ParliamentarianSingleResponse,
} from './ParlamentarianResponseDtos';
import { PoliticosClient } from './politicos.client';
import { PoliticosMapper } from './politicos.mapper';
import { LocalStorage } from '../local/local-storage';

@Injectable({
  providedIn: 'root',
})
export class PoliticosRepository {
  constructor(
    private politicosClient: PoliticosClient,
    private mapper: PoliticosMapper,
    private localStorage: LocalStorage
  ) {}

  listParliamentarians(): Observable<ParliamentarianListResponse> {
    const localParliamentariansResponse: ParliamentarianListResponse =
      this.localStorage.get('listParliamentarians');
    const observableReturn = new Subject<ParliamentarianListResponse>();
    // Discard caches written before the ranking snapshot (no photos / Câmara ids)
    const cachedHasPhotos = !!localParliamentariansResponse?.data?.some(
      item => !!item?.parliamentarian?.photo && !!item?.parliamentarian?.camaraId
    );

    if (
      localParliamentariansResponse &&
      !this.localStorage.isLocalStorageExpired() &&
      cachedHasPhotos
    ) {
      setTimeout(() => observableReturn.next(localParliamentariansResponse), 0);
    } else {
      const listResponseObservable = this.requestListParliamentarians();
      this.shrinkParliamentariansList(listResponseObservable).subscribe(
        parliamentarians => {
          this.fixParliamentariansPosition(parliamentarians);
          this.localStorage.set('listParliamentarians', parliamentarians);
          this.localStorage.setLastUpdate();
          observableReturn.next(parliamentarians);
        }
      );
    }
    return observableReturn.asObservable();
  }

  private requestListParliamentarians(): Observable<ParliamentarianListResponse> {
    return this.politicosClient
      .listParliamentarians()
      .pipe(map((response: any) => this.mapRankingApiResponse(response)));
  }

  private mapRankingApiResponse(response: any): ParliamentarianListResponse {
    const mapped = new ParliamentarianListResponse();
    const items = Array.isArray(response?.items) ? response.items : [];

    mapped.success = true;
    mapped.errors = [];
    mapped.request = new Date();
    mapped.data = items.map((item: any, index: number) => ({
      parliamentarianId: item?.id,
      scoreRanking:
        item?.composicao_pontuacao?.pontuacao ??
        item?.composicao_pontuacao?.ranking_geral ??
        0,
      scoreRankingByPosition:
        item?.composicao_pontuacao?.ranking_geral ?? index + 1,
      scoreTotal: item?.composicao_pontuacao?.pontuacao ?? 0,
      parliamentarian: {
        id: item?.id,
        camaraId: item?.id_camara ?? null,
        name: item?.nome || '',
        nickname: item?.nome_eleitoral || item?.nome || '',
        position: item?.cargo || '',
        photo: item?.url_foto || '',
        latestMessage: '...',
        latestMessageRead: true,
        latestLawStatusId: 0,
        isReelection: false,
        party: {
          prefix: item?.partido || '',
          photo: undefined,
        },
        state: {
          prefix: item?.uf || '',
          photo: undefined,
        },
      },
    })) as ParliamentarianListResponse['data'];

    return mapped;
  }

  getParliamentarianVotesById(
    id: number
  ): Observable<ParliamentarianSingleResponse> {
    return this.politicosClient.getParliamentarianVotesById(id);
  }

  getLawList(): Observable<any> {
    return this.politicosClient.getLawList();
  }

  getLawVotesById(lawId: number): Observable<any> {
    return this.politicosClient.getLawVotesById(lawId);
  }

  getLawById(lawId: number): Observable<any> {
    return this.politicosClient.getLawById(lawId);
  }
  
  getExpenditureById(id: number): Observable<Expenditure> {
    const observableReturn = new Subject<Expenditure>();
    this.politicosClient
      .getParliamentarianQuotasById(id)
      .subscribe(parliamentarianSingleResponse => {
        const expense = this.mapper.toExpenditure(
          parliamentarianSingleResponse
        );
        observableReturn.next(expense);
      });

    return observableReturn.asObservable();
  }

  shrinkParliamentariansList(
    listResponseObservable: Observable<ParliamentarianListResponse>
  ): Observable<ParliamentarianListResponse> {
    return listResponseObservable.pipe(
      map((parliamentarian: ParliamentarianListResponse) =>
        this.mapper.shrinkParliamentarians(parliamentarian)
      )
    );
  }

  private fixParliamentariansPosition(
    parliamentarians: ParliamentarianListResponse
  ): void {
    let position = 1;
    parliamentarians.data.forEach(parliamentarianData => {
      parliamentarianData.scoreRankingByPosition = position++;
    });
  }
}
