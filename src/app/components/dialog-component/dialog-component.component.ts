import {
  AfterViewInit,
  ChangeDetectorRef,
  Component,
  ElementRef,
  HostListener,
  Inject,
  OnInit,
  ViewChild,
} from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';

@Component({
  selector: 'app-dialog-component',
  templateUrl: './dialog-component.component.html',
  styleUrls: ['./dialog-component.component.scss'],
})
export class DialogComponent implements OnInit, AfterViewInit {
  @ViewChild('message') messageRef: ElementRef<HTMLElement>;
  // Long bill summaries (.ementa) start clamped to a few lines
  collapsed = true;
  canExpand = false;
  private initiated: boolean;
  public safeMessage: SafeHtml; // Add this property to hold the sanitized HTML

  constructor(
    public dialogRef: MatDialogRef<any>,
    @Inject(MAT_DIALOG_DATA) public data: any,
    private sanitizer: DomSanitizer,
    private changeDetector: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.dialogRef.afterOpened().subscribe(() => {
      this.initiated = true;
    });

    // sanitize 'data.message' and assign to 'safeMessage'
    this.safeMessage = this.sanitizer.bypassSecurityTrustHtml(
      this.data.message
    );
  }

  ngAfterViewInit(): void {
    const ementa =
      this.messageRef?.nativeElement.querySelector<HTMLElement>('.ementa');
    this.canExpand = !!ementa && ementa.scrollHeight > ementa.clientHeight + 1;
    this.changeDetector.detectChanges();
  }

  toggle(event: MouseEvent): void {
    // Keep the window click handler from closing the dialog
    event.stopPropagation();
    this.collapsed = !this.collapsed;
  }

  @HostListener('window:click')
  onNoClick(): void {
    if (this.initiated) {
      this.dialogRef.close();
    }
  }
}
