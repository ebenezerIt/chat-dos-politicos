import { Injectable } from '@angular/core';
import { Observable, of, throwError } from 'rxjs';
import { map } from 'rxjs/operators';
import {
  Expenditure,
  ParliamentarianListResponse,
} from './ParlamentarianResponseDtos';
import { PoliticosRepository } from './politicos.repository';
import { CamaraDespesasClient, CamaraDespesasResponse } from './camara-despesas.client';
import { PARLIAMENTARIAN_TO_CAMARA_ID_MAP } from './parlamentares-map';
import { LocalStorage } from '../local/local-storage';

@Injectable({
  providedIn: 'root',
})
export class PoliticosService {
  constructor(
    private politicosRepository: PoliticosRepository,
    private camaraDespesasClient: CamaraDespesasClient,
    private localStorage: LocalStorage
  ) {}

  listParliamentarians(): Observable<ParliamentarianListResponse> {
    return this.politicosRepository.listParliamentarians();
  }

  getLawList(): Observable<any> {
    // Ranking API does not expose the legacy law endpoints used by the old backend.
    // Return an empty payload to keep the app stable.
    return of({ data: [] });
  }

  getLawVotesById(lawId: number): Observable<any> {
    return of({ data: [] });
  }
  getLawById(lawId: number): Observable<any> {
    return of({ data: [] });
  }

  getParliamentarianVotesById(id: number): Observable<any> {
    return this.listParliamentarians().pipe(
      map(listResponse => {
        const selected = listResponse?.data?.find(
          item => item.parliamentarianId === Number(id)
        );
        if (!selected) {
          throw new Error(`Parlamentar ${id} não encontrado no ranking atual.`);
        }

        const parliamentarian = selected.parliamentarian || ({} as any);
        return {
          ...selected,
          stateQuota: { amount: 0, year: new Date().getFullYear() },
          staffQuota: { amount: 0, year: new Date().getFullYear() },
          parliamentarianRanking: {
            parliamentarianId: selected.parliamentarianId,
            scoreWastage: selected.scoreRanking || 0,
            parliamentarianQuotaMaxYear: 0,
            parliamentarianStaffMaxYear: 0,
            parliamentarianStaffAmountUsed: 0,
            parliamentarianQuotaTotal: 0,
            parliamentarian: {
              ...parliamentarian,
              latestMessageRead: true,
              latestMessage: '...',
              latestMessageTime: new Date(),
              latestLawStatusId: 0,
              lawVotes: [],
              processes: [],
              quotas: [],
              staffs: [],
              quotaAmountSum: 0,
            },
          },
        };
      })
    );
  }

  private async getCorrectRankingFromLocalStorage(parliamentarianId: number): Promise<number | null> {
    return new Promise((resolve) => {
      this.listParliamentarians().subscribe(listResponse => {
        const parliamentarian = listResponse.data.find(p => p.parliamentarianId === parliamentarianId);
        resolve(parliamentarian ? parliamentarian.scoreRankingByPosition : null);
      });
    });
  }

  getExpenditureById(id: number): Observable<Expenditure> {
    return this.getParliamentarianVotesById(id).pipe(
      map(conversation => {
        const expenditure = new Expenditure();
        expenditure.nome =
          conversation?.parliamentarianRanking?.parliamentarian?.nickname || '';
        expenditure.pontos =
          conversation?.parliamentarianRanking?.scoreWastage || 0;
        expenditure.cotaParlamentarTotal = 0;
        expenditure.contaParlamentarGastou = 0;
        expenditure.cotaParlamentarEconomizou = 0;
        expenditure.cotaGabineteTotal = 0;
        expenditure.cotaGabineteGastou = 0;
        expenditure.cotaGabineteEconomizou = 0;
        expenditure.cotaTotal = 0;
        expenditure.cotaTotalGastou = 0;
        expenditure.cotaTotalEconomizou = 0;
        expenditure.expenses = [];
        expenditure.acessoresQuantidade = 0;
        expenditure.acessoresGastoTotal = 0;
        expenditure.acessoresGastoMedio = 0;
        expenditure.stateQuota = conversation?.stateQuota;
        expenditure.staffQuota = conversation?.staffQuota;
        return expenditure;
      })
    );
  }

  /**
   * Converts internal parliamentarian ID to Câmara API ID
   */
  private getCamaraId(parliamentarianId: number): number | null {
    // The ranking snapshot carries the Câmara id; the static map only covers the old backend's ids.
    const cachedList: ParliamentarianListResponse | null =
      this.localStorage.get('listParliamentarians');
    const fromRanking = cachedList?.data?.find(
      item => item.parliamentarianId === Number(parliamentarianId)
    )?.parliamentarian?.camaraId;
    const camaraId =
      fromRanking || PARLIAMENTARIAN_TO_CAMARA_ID_MAP[parliamentarianId] || null;
    if (!camaraId) {
      console.warn(`No Câmara ID mapping found for parliamentarian ID: ${parliamentarianId}`);
    } else {
      console.log(`Mapped parliamentarian ID ${parliamentarianId} to Câmara ID ${camaraId}`);
    }
    return camaraId;
  }

  /**
   * Gets expenses from Câmara API using internal parliamentarian ID
   */
  getCamaraDespesasByParliamentarianId(
    parliamentarianId: number,
    ano?: number,
    mes?: number,
    pagina?: number,
    itens?: number
  ): Observable<CamaraDespesasResponse> {
    const camaraId = this.getCamaraId(parliamentarianId);
    if (!camaraId) {
      return throwError(() => new Error(`No Câmara ID mapping found for parliamentarian ID: ${parliamentarianId}`));
    }
    return this.camaraDespesasClient.getDespesasByDeputadoId(camaraId, ano, mes, pagina, itens);
  }

  /**
   * Gets expenses from Câmara API by year using internal parliamentarian ID
   */
  getCamaraDespesasByParliamentarianIdAndAno(
    parliamentarianId: number,
    ano: number
  ): Observable<CamaraDespesasResponse> {
    const camaraId = this.getCamaraId(parliamentarianId);
    if (!camaraId) {
      return throwError(() => new Error(`No Câmara ID mapping found for parliamentarian ID: ${parliamentarianId}`));
    }
    return this.camaraDespesasClient.getDespesasByDeputadoIdAndAno(camaraId, ano);
  }

  /**
   * Gets expenses from Câmara API by year and month using internal parliamentarian ID
   */
  getCamaraDespesasByParliamentarianIdAndAnoMes(
    parliamentarianId: number,
    ano: number,
    mes: number
  ): Observable<CamaraDespesasResponse> {
    const camaraId = this.getCamaraId(parliamentarianId);
    if (!camaraId) {
      return throwError(() => new Error(`No Câmara ID mapping found for parliamentarian ID: ${parliamentarianId}`));
    }
    return this.camaraDespesasClient.getDespesasByDeputadoIdAndAnoMes(camaraId, ano, mes);
  }

  // Legacy methods - kept for backward compatibility
  getCamaraDespesasByDeputadoId(
    deputadoId: number,
    ano?: number,
    mes?: number
  ): Observable<CamaraDespesasResponse> {
    return this.camaraDespesasClient.getDespesasByDeputadoId(deputadoId, ano, mes);
  }

  getCamaraDespesasByDeputadoIdAndAno(
    deputadoId: number,
    ano: number
  ): Observable<CamaraDespesasResponse> {
    return this.camaraDespesasClient.getDespesasByDeputadoIdAndAno(deputadoId, ano);
  }

  getCamaraDespesasByDeputadoIdAndAnoMes(
    deputadoId: number,
    ano: number,
    mes: number
  ): Observable<CamaraDespesasResponse> {
    return this.camaraDespesasClient.getDespesasByDeputadoIdAndAnoMes(deputadoId, ano, mes);
  }
}
