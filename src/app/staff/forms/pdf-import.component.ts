import { ChangeDetectorRef, Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { StaffHttp } from '../core/staff-http';
import { StaffText } from '../ui/kit';

/**
 * "Fill from a PDF" (2 Dec 2026, the owner): while adding a trip (inside or outside Egypt) or an Umrah package, the
 * admin or vendor uploads the brochure; the backend (POST api/staff/import/trip-pdf or umrah-pdf) reads it with Claude
 * and returns the fields, the program day by day and the pictures. The form fills itself; nothing is saved until they
 * check every step and press save as usual.
 */
export interface PdfImportStep {
  type: number;
  title: string;
  details: string;
}

export interface PdfImportOption {
  name: string;
  hotel: string | null;
  description: string | null;
  price: number | null;
  childPrice: number | null;
}

export interface PdfImportResult {
  kind: 'trip' | 'umrah';
  usedAi: boolean;
  pages: number;
  name: string | null;
  descriptions: string[];
  programSteps: PdfImportStep[];
  isExternal: boolean | null;
  country: string | null;
  city: string | null;
  fromLocation: string | null;
  toLocation: string | null;
  meetingPoint: string | null;
  numberOfDays: number | null;
  price: number | null;
  childPrice: number | null;
  priceBefore: number | null;
  currency: string | null;
  depositPercent: number | null;
  cancellationPolicy: string | null;
  options: PdfImportOption[];
  dates: { start: string; end: string | null }[];
  daysInMakkah: number | null;
  daysInMadinah: number | null;
  hotelMakkah: string | null;
  hotelMadinah: string | null;
  flightLine: string | null;
  images: { contentType: string; fileName: string; base64: string; width: number; height: number; page: number }[];
  warnings: string[];
}

/** The pictures of the PDF as files for the images field (the first one the cover). */
export function pdfImageFiles(r: PdfImportResult): File[] {
  return (r.images ?? []).map((img) => {
    const bin = atob(img.base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new File([bytes], img.fileName || 'pdf-image.jpg', { type: img.contentType || 'image/jpeg' });
  });
}

/** A number for a text field ('' when the PDF had none). */
export function pdfNum(v: number | null | undefined): string {
  return v == null ? '' : String(Math.round(v * 100) / 100);
}

/** A date of the PDF (yyyy-MM-dd…) as a local date, or null. */
export function pdfDate(v: string | null | undefined): Date | null {
  if (!v) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
}

@Component({
  selector: 'ts-pdf-import',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  template: `
    <div class="ts-pdf" [class.is-done]="done" [class.is-busy]="busy">
      <div class="ts-pdf__icon"><i class="ti" [class.ti-file-type-pdf]="!done" [class.ti-circle-check]="done"></i></div>
      <div class="ts-pdf__body">
        <strong>{{ (done ? 'APP.pdfImportDoneTitle' : kind === 'umrah' ? 'APP.pdfImportUmrahTitle' : 'APP.pdfImportTitle') | translate }}</strong>
        <p *ngIf="!done && !busy">{{ 'APP.pdfImportHint' | translate }}</p>
        <p *ngIf="busy"><span class="ts-pdf__spin"></span>{{ 'APP.pdfImportReading' | translate }}</p>
        <p *ngIf="done && result">
          {{ (result.usedAi ? 'APP.pdfImportDone' : 'APP.pdfImportTextOnly') | translate: { images: result.images.length, days: result.programSteps.length } }}
        </p>
        <ul class="ts-pdf__warn" *ngIf="result?.warnings?.length">
          <li *ngFor="let w of result!.warnings"><i class="ti ti-alert-triangle"></i>{{ w }}</li>
        </ul>
        <p class="ts-pdf__error" *ngIf="error" role="alert"><i class="ti ti-alert-circle"></i>{{ error }}</p>
      </div>
      <label class="btn" [class.btn-primary]="!done" [class.btn-secondary]="done" [class.disabled]="busy">
        <i class="ti ti-upload"></i>{{ (done ? 'APP.pdfImportAgain' : 'APP.pdfImportPick') | translate }}
        <input type="file" accept="application/pdf,.pdf" [disabled]="busy" (change)="pick($any($event.target).files); $any($event.target).value = ''" />
      </label>
    </div>
  `,
  styles: [
    `
      .ts-pdf {
        display: flex;
        align-items: center;
        gap: 14px;
        padding: 16px 18px;
        margin-bottom: 16px;
        border: 1.5px dashed var(--ts-accent, #e8740f);
        border-radius: 16px;
        background: linear-gradient(135deg, #fff7ee, #fffdf9);
      }
      .ts-pdf.is-done {
        border-style: solid;
        border-color: #a6e2bf;
        background: #f2fbf6;
      }
      .ts-pdf__icon {
        flex: none;
        width: 52px;
        height: 52px;
        border-radius: 14px;
        display: grid;
        place-items: center;
        font-size: 28px;
        color: #fff;
        background: var(--ts-accent, #e8740f);
      }
      .is-done .ts-pdf__icon {
        background: #16a34a;
      }
      .ts-pdf__body {
        flex: 1;
        min-width: 0;
      }
      .ts-pdf__body strong {
        display: block;
        font-size: 16px;
        color: var(--ts-ink, #22222a);
      }
      .ts-pdf__body p {
        margin: 4px 0 0;
        color: var(--ts-ink-muted, #6e6c78);
        font-size: 13.5px;
      }
      .ts-pdf__warn {
        margin: 8px 0 0;
        padding: 0;
        list-style: none;
        font-size: 13px;
        color: #8a5a00;
      }
      .ts-pdf__warn li {
        display: flex;
        gap: 6px;
        align-items: flex-start;
        margin-top: 3px;
      }
      .ts-pdf__error {
        color: var(--ts-danger-ink, #b42318) !important;
        display: flex;
        gap: 6px;
        align-items: center;
      }
      .ts-pdf label.btn {
        position: relative;
        overflow: hidden;
        flex: none;
        display: inline-flex;
        gap: 6px;
        align-items: center;
        cursor: pointer;
      }
      .ts-pdf label.btn input {
        position: absolute;
        inset: 0;
        opacity: 0;
        cursor: pointer;
      }
      .ts-pdf label.btn.disabled {
        opacity: 0.6;
        pointer-events: none;
      }
      .ts-pdf__spin {
        display: inline-block;
        width: 14px;
        height: 14px;
        margin-inline-end: 8px;
        vertical-align: -2px;
        border: 2px solid #f3c58f;
        border-top-color: var(--ts-accent, #e8740f);
        border-radius: 50%;
        animation: ts-pdf-spin 0.8s linear infinite;
      }
      @keyframes ts-pdf-spin {
        to {
          transform: rotate(360deg);
        }
      }
      @media (max-width: 640px) {
        .ts-pdf {
          flex-wrap: wrap;
        }
        .ts-pdf label.btn {
          width: 100%;
          justify-content: center;
        }
      }
    `
  ]
})
export class PdfImportComponent {
  private readonly http = inject(StaffHttp);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly text = inject(StaffText);

  @Input() kind: 'trip' | 'umrah' = 'trip';
  /** The fields read from the PDF; the form fills itself from them. */
  @Output() imported = new EventEmitter<PdfImportResult>();

  busy = false;
  done = false;
  error: string | null = null;
  result: PdfImportResult | null = null;

  static readonly maxMb = 20;

  pick(files: FileList | null): void {
    const file = files?.[0];
    if (!file) return;
    this.error = null;
    if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
      this.error = this.tr('APP.pdfImportNotPdf');
      return;
    }
    if (file.size > PdfImportComponent.maxMb * 1024 * 1024) {
      this.error = this.tr('APP.pdfImportTooBig');
      return;
    }
    const form = new FormData();
    form.append('file', file, file.name);
    this.busy = true;
    this.http.form<PdfImportResult>('POST', `/api/staff/import/${this.kind === 'umrah' ? 'umrah' : 'trip'}-pdf`, form).subscribe({
      next: (r) => {
        this.busy = false;
        this.done = true;
        this.result = r;
        this.imported.emit(r);
        this.cdr.markForCheck();
      },
      error: (e) => {
        this.busy = false;
        this.error = (e as Error)?.message || this.tr('APP.pdfImportFailed');
        this.cdr.markForCheck();
      }
    });
  }

  private tr(key: string): string {
    return this.text.tr(key);
  }
}
