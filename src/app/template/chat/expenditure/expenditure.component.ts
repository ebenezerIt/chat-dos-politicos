import { Component, OnDestroy } from '@angular/core';
import { BehaviorSubject, combineLatest, of, Subject } from 'rxjs';
import {
  catchError,
  distinctUntilChanged,
  filter,
  map,
  switchMap,
  takeUntil,
  tap,
} from 'rxjs/operators';
import { PoliticosService } from '../../../politicos/politicos.service';
import { Store } from '@ngrx/store';
import { parliamentariansReducerInterface } from '../../../stores/parliamentarians/parliamentarians.reducer';
import * as extenso from 'extenso';
import { Chart, registerables } from 'chart.js';
import { RoutesReducerInterface } from '../../../stores/routes/route.reducer';
import { setSelectedRoute } from '../../../stores/routes/route.actions';
import { RouteEnum } from '../../../constants/route-enum';
import {
  Despesa,
  FonteDespesas,
  limiteCeapNoAno,
  senadoIdFromPhoto,
} from '../../../politicos/despesas';

Chart.register(...registerables);

interface DespesaPorTipo {
  tipoDespesa: string;
  valor: number;
  quantidade: number;
  percentual: number;
}

/** First year of the 57th legislature, and of the Senado snapshot */
const PRIMEIRO_ANO = 2023;

@Component({
  selector: 'app-expenditure',
  templateUrl: './expenditure.component.html',
  styleUrls: ['./expenditure.component.scss'],
})
export class ExpenditureComponent implements OnDestroy {
  private destroy$ = new Subject<void>();
  private ano$: BehaviorSubject<number>;
  private myChart: Chart | null = null;

  conversation;
  parlamentar;
  fonte: FonteDespesas | null = null;

  readonly anoAtual = new Date().getFullYear();
  readonly anos: number[] = [];
  selectedYear: number;
  selectedMonth: number | null = null;

  /** Every expense of the selected year */
  despesasAno: Despesa[] = [];
  /** Expenses of the selected month (or year) */
  despesas: Despesa[] = [];
  despesasPorTipo: DespesaPorTipo[] = [];
  totalPeriodo = 0;

  /** Quota summary of the selected year */
  limiteAno: number | null = null;
  gastoAno = 0;
  economizadoAno: number | null = null;

  loading = false;
  apiError: string | null = null;

  currentPage = 1;
  readonly itemsPerPage = 20;

  readonly months = [
    { value: 1, label: 'Jan' },
    { value: 2, label: 'Fev' },
    { value: 3, label: 'Mar' },
    { value: 4, label: 'Abr' },
    { value: 5, label: 'Mai' },
    { value: 6, label: 'Jun' },
    { value: 7, label: 'Jul' },
    { value: 8, label: 'Ago' },
    { value: 9, label: 'Set' },
    { value: 10, label: 'Out' },
    { value: 11, label: 'Nov' },
    { value: 12, label: 'Dez' },
  ];

  constructor(
    private politicosService: PoliticosService,
    private store: Store<{
      parliamentarians: parliamentariansReducerInterface;
      route: RoutesReducerInterface;
    }>
  ) {
    for (let ano = this.anoAtual; ano >= PRIMEIRO_ANO; ano--) {
      this.anos.push(ano);
    }
    this.selectedYear = this.anoAtual;
    this.ano$ = new BehaviorSubject(this.selectedYear);

    const parliamentarianId$ = store.select('parliamentarians').pipe(
      tap(parliamentarians => {
        this.conversation = parliamentarians.currentConversation;
        this.parlamentar =
          this.conversation?.parliamentarianRanking?.parliamentarian ?? null;
      }),
      map(
        parliamentarians =>
          parliamentarians.currentConversation?.parliamentarianRanking
            ?.parliamentarianId
      ),
      filter(id => !!id),
      distinctUntilChanged()
    );

    // switchMap drops the answer for a previous parliamentarian or year
    combineLatest([parliamentarianId$, this.ano$])
      .pipe(
        tap(() => {
          this.loading = true;
          this.apiError = null;
        }),
        switchMap(([id, ano]) =>
          this.politicosService.getDespesas(id, ano).pipe(
            map(result => ({ ano, ...result, error: null })),
            catchError(error =>
              of({
                ano,
                fonte: null,
                despesas: [] as Despesa[],
                error:
                  error?.message || 'Não foi possível carregar as despesas.',
              })
            )
          )
        ),
        takeUntil(this.destroy$)
      )
      .subscribe(result => {
        this.loading = false;
        this.apiError = result.error;
        this.fonte = result.fonte;
        this.despesasAno = result.despesas;
        this.updateResumoAno(result.ano);
        this.updatePeriodo();
      });

    store.dispatch(setSelectedRoute({ route: RouteEnum.EXPENDITURE }));
  }

  get isSenador(): boolean {
    return /senador/i.test(this.parlamentar?.position || '');
  }

  get casa(): string {
    return this.isSenador ? 'Senado Federal' : 'Câmara dos Deputados';
  }

  get periodoLabel(): string {
    const mes = this.selectedMonth
      ? this.months[this.selectedMonth - 1].label
      : 'Todos os meses';
    return `${this.selectedYear} - ${mes}`;
  }

  get paginatedReceipts(): Despesa[] {
    const start = (this.currentPage - 1) * this.itemsPerPage;
    return this.despesas.slice(start, start + this.itemsPerPage);
  }

  get totalPages(): number {
    return Math.ceil(this.despesas.length / this.itemsPerPage);
  }

  reaisPorExtenso(amount: number | null): string {
    if (!amount || amount < 0) {
      return '';
    }
    return extenso(amount.toFixed(2).replace('.', ','), {
      mode: 'currency',
      currency: { type: 'BRL' },
    });
  }

  onYearChange(): void {
    this.selectedYear = Number(this.selectedYear);
    this.selectedMonth = null;
    this.ano$.next(this.selectedYear);
  }

  selectMonth(month: number): void {
    this.selectedMonth = this.selectedMonth === month ? null : month;
    this.updatePeriodo();
  }

  clearMonthFilter(): void {
    this.selectedMonth = null;
    this.updatePeriodo();
  }

  goToPage(page: number): void {
    if (page >= 1 && page <= this.totalPages) {
      this.currentPage = page;
      document
        .querySelector('[data-receipts]')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  openReceipt(url: string): void {
    if (url) {
      window.open(url, '_blank', 'noopener');
    }
  }

  openSiteOficial(): void {
    window.open(this.buildSiteOficialUrl(), '_blank', 'noopener');
  }

  trackByDespesa(index: number, despesa: Despesa): string {
    return `${despesa.documento}-${despesa.data}-${despesa.valor}-${index}`;
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
    this.myChart?.destroy();
  }

  private updateResumoAno(ano: number): void {
    this.gastoAno = round2(sum(this.despesasAno));
    // The Câmara quota depends on the state; the Senado one is not published per senator
    this.limiteAno =
      this.fonte === 'camara'
        ? limiteCeapNoAno(this.parlamentar?.state?.prefix, ano)
        : null;
    this.economizadoAno =
      this.limiteAno != null ? round2(this.limiteAno - this.gastoAno) : null;
    // The canvas is inside an *ngIf: draw once Angular has rendered it
    setTimeout(() => this.loadChart());
  }

  private updatePeriodo(): void {
    this.currentPage = 1;
    this.despesas = this.selectedMonth
      ? this.despesasAno.filter(despesa => despesa.mes === this.selectedMonth)
      : this.despesasAno;
    this.totalPeriodo = round2(sum(this.despesas));

    const porTipo = new Map<string, DespesaPorTipo>();
    for (const despesa of this.despesas) {
      const item = porTipo.get(despesa.tipoDespesa) ?? {
        tipoDespesa: despesa.tipoDespesa,
        valor: 0,
        quantidade: 0,
        percentual: 0,
      };
      item.valor += despesa.valor;
      item.quantidade += 1;
      porTipo.set(despesa.tipoDespesa, item);
    }
    this.despesasPorTipo = [...porTipo.values()]
      .map(item => ({
        ...item,
        valor: round2(item.valor),
        percentual:
          this.totalPeriodo > 0 ? (100 * item.valor) / this.totalPeriodo : 0,
      }))
      .sort((a, b) => b.valor - a.valor);
  }

  private loadChart(): void {
    this.myChart?.destroy();
    this.myChart = null;
    const canvas = document.getElementById('chart') as HTMLCanvasElement | null;
    const ctx = canvas?.getContext('2d');
    if (!ctx || !this.limiteAno) {
      return;
    }

    const gastou = Math.min(
      100,
      Math.max(0, Math.round((100 * this.gastoAno) / this.limiteAno))
    );
    const economizou = 100 - gastou;

    const labels = {
      id: 'labels',
      afterDraw(chart: Chart) {
        const c = chart.ctx;
        chart.getDatasetMeta(0).data.forEach((datapoint, index) => {
          const value = chart.data.datasets[0].data[index] as number;
          if (!value) {
            return;
          }
          const { x, y } = datapoint.tooltipPosition(true);
          const text = `${chart.data.labels[index]}: ${value}%`;
          c.save();
          c.font = '12px Arial';
          const width = c.measureText(text).width;
          c.fillStyle = 'rgba(0,0,0,0.8)';
          c.fillRect(x - (width + 10) / 2, y - 25, width + 10, 20);
          c.beginPath();
          c.moveTo(x, y);
          c.lineTo(x - 5, y - 5);
          c.lineTo(x + 5, y - 5);
          c.fill();
          c.fillStyle = 'white';
          c.fillText(text, x - width / 2, y - 11);
          c.restore();
        });
      },
    };

    this.myChart = new Chart(ctx, {
      type: 'pie',
      data: {
        labels: ['Gastou', 'Não utilizou'],
        datasets: [
          {
            data: [gastou, economizou],
            backgroundColor: ['#d10202', 'green'],
            hoverOffset: 4,
          },
        ],
      },
      options: { plugins: { tooltip: { enabled: false } } },
      plugins: [labels],
    });
  }

  private buildSiteOficialUrl(): string {
    if (this.isSenador) {
      const cod = senadoIdFromPhoto(this.parlamentar?.photo);
      return cod
        ? `https://www6g.senado.leg.br/transparencia/sen/${cod}/?ano=${this.selectedYear}`
        : 'https://www6g.senado.leg.br/transparencia/sen/';
    }
    const params = new URLSearchParams({
      legislatura: this.selectedYear >= 2023 ? '57' : '56',
      ano: String(this.selectedYear),
      mes: this.selectedMonth ? String(this.selectedMonth) : '',
      por: 'deputado',
      deputado: this.parlamentar?.camaraId
        ? String(this.parlamentar.camaraId)
        : '',
      uf: '',
      partido: '',
    });
    return `https://www.camara.leg.br/transparencia/gastos-parlamentares?${params}`;
  }
}

function sum(despesas: Despesa[]): number {
  return despesas.reduce((total, despesa) => total + (despesa.valor || 0), 0);
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
