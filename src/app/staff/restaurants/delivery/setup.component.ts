import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { KIT } from '../../ui/kit';
import { Branch } from './delivery-api';
import { RD_UI, RdScreen } from './delivery-ui';

/** The colours of Trips Partners' delivery screens (app_theme.dart). */
const RD_COLORS = {
  main: 'var(--ts-accent)',
  selected: 'var(--ts-selected)',
  mint: '#16a673',
  mintBg: '#ddf6ec',
  lilac: '#7c5cf0',
  lilacBg: '#eee9ff',
  coral: '#e2603d',
  coralBg: '#ffece5',
  sunInk: '#8f6000',
  sunBg: '#fff4d2',
  aqua: '#0fa0b0',
  aquaBg: '#ddf4f6',
  navy: 'var(--ts-navy)',
  hover: 'var(--ts-hover)'
} as const;

/**
 * ك٠ «جهّز التوصيل» (Trips Partners' VendorSetupScreen, 10 Dec 2026): three steps to take delivery orders: the
 * branches (a sheet, or one by one), the menu (one menu for every branch: in the dashboard its import is «ارفع المنيو
 * من ملف» on the restaurant's page, so the menu buttons open that page) and each branch's areas and settings.
 * 17 Dec 2026: nothing shown twice: the branch count is one line that opens the branches (it was a note and a link
 * under the rows), and «ارفع المنيو» is the box of step 2 only (the bottom «اقرا المنيو من الـ PDF» opened the same).
 */
@Component({
  selector: 'ts-rd-setup',
  standalone: true,
  imports: [CommonModule, TranslateModule, ...KIT, ...RD_UI],
  template: `
    <div class="ts-screen ts-screen--narrow">
      <ts-appbar [title]="'RD.setupTitle' | translate" [subtitle]="restaurantName"></ts-appbar>

      <section class="ts-section rd-setup-head">
        <span class="rd-setup-head__icon" aria-hidden="true"><i class="ti ti-motorbike"></i></span>
        <span>
          <h2>{{ 'RD.setupHead' | translate }}</h2>
          <p>{{ 'RD.setupHeadHint' | translate }}</p>
        </span>
      </section>

      <ts-error *ngIf="error" [error]="error" (retry)="load()"></ts-error>

      <ts-rd-step icon="ti ti-table" [color]="c.mint" [bg]="c.mintBg" [title]="'RD.setupBranches' | translate" [subtitle]="'RD.setupBranchesHint' | translate">
        <!-- one line for the branches (17 Dec 2026): it was «3 فروع اتضافت» here and «الفروع وحساباتها (3)» under the rows -->
        <ts-rd-note *ngIf="branches.length" tone="ok" [action]="'RD.openBranches' | translate" (tap)="go('branches')" data-setup-branches>
          {{ (withAccounts === branches.length ? 'RD.setupBranchesDone' : 'RD.setupBranchesAdded') | translate: { n: num(branches.length) } }}
        </ts-rd-note>
        <ts-rd-row
          icon="ti ti-table"
          [color]="c.mint"
          [highlight]="true"
          [title]="'RD.uploadSheet' | translate"
          [tag]="'RD.faster' | translate"
          [hint]="'RD.uploadSheetHint' | translate"
          (tap)="go('branches/excel')"
        ></ts-rd-row>
        <ts-rd-row icon="ti ti-plus" [title]="'RD.addOneByOne' | translate" [hint]="'RD.addOneByOneHint' | translate" (tap)="go('branches/new')"></ts-rd-row>
      </ts-rd-step>

      <ts-rd-step icon="ti ti-tools-kitchen-2" [color]="c.main" [bg]="c.selected" [title]="'RD.setupMenu' | translate" [subtitle]="'RD.setupMenuHint' | translate">
        <button type="button" class="rd-upload-box" (click)="menuImport()">
          <i class="ti ti-file-description" aria-hidden="true"></i>
          <strong>{{ 'RD.uploadMenu' | translate }}</strong>
          <small>{{ 'RD.uploadMenuHint' | translate }}</small>
          <small class="rd-upload-box__where"><i class="ti ti-external-link"></i> {{ 'RD.setupMenuOnPage' | translate }}</small>
        </button>
        <ts-rd-note *ngIf="menu > 0" tone="ok" icon="ti ti-tools-kitchen-2" [action]="'RD.openMenu' | translate" (tap)="go('')" data-setup-menu>{{ 'RD.setupMenuHas' | translate: { n: num(menu) } }}</ts-rd-note>
        <p class="rd-setup-ai">
          <i class="ti ti-sparkles" [style.color]="c.lilac" aria-hidden="true"></i>
          <span>{{ 'RD.setupMenuNote' | translate }}</span>
        </p>
      </ts-rd-step>

      <ts-rd-step icon="ti ti-motorbike" [color]="c.aqua" [bg]="c.aquaBg" [title]="'RD.setupDelivery' | translate" [subtitle]="'RD.setupDeliveryHint' | translate">
        <ts-rd-row icon="ti ti-map-pin" [color]="c.aqua" [title]="'RD.zonesAndFees' | translate" [hint]="'RD.zonesAndFeesHint' | translate" (tap)="sheetFor = 'delivery'"></ts-rd-row>
        <ts-rd-row icon="ti ti-clock" [color]="c.sunInk" [title]="'RD.deliverySettings' | translate" [hint]="'RD.deliverySettingsHint' | translate" (tap)="sheetFor = 'settings'"></ts-rd-row>
      </ts-rd-step>

    </div>

    <ts-rd-branch-sheet *ngIf="sheetFor" [restaurantId]="rid" [screen]="sheetFor" (closed)="sheetFor = null"></ts-rd-branch-sheet>
  `,
  styles: [
    `
      .rd-setup-head { display: flex; align-items: center; gap: 12px; border-top: 3px solid var(--ts-accent); }
      .rd-setup-head h2 { margin: 0; font-size: 18px; font-weight: 700; }
      .rd-setup-head p { margin: 2px 0 0; color: var(--ts-ink-faint); font-size: 13px; }
      .rd-setup-head__icon { display: inline-flex; flex: 0 0 48px; align-items: center; justify-content: center; width: 48px; height: 48px; border-radius: 50%; background: var(--ts-accent); color: #fff; font-size: 24px; }
      .rd-upload-box { display: flex; flex-direction: column; align-items: center; gap: 4px; width: 100%; margin-bottom: 10px; padding: 20px 12px; border: 1.5px dashed var(--ts-line-control); border-radius: 14px; background: var(--ts-subtle); color: var(--ts-ink); text-align: center; }
      .rd-upload-box:hover { border-color: var(--ts-accent); }
      .rd-upload-box > i { color: var(--ts-accent); font-size: 30px; }
      .rd-upload-box small { color: var(--ts-ink-faint); font-size: 12px; }
      .rd-upload-box .rd-upload-box__where { margin-top: 4px; color: var(--ts-accent-text); font-weight: 600; }
      .rd-setup-ai { display: flex; align-items: flex-start; gap: 8px; margin: 4px 0 0; color: var(--ts-ink-faint); font-size: 12px; line-height: 1.6; }
      .rd-setup-ai i { font-size: 18px; }
    `
  ]
})
export class RdSetupComponent extends RdScreen implements OnInit {
  readonly c = RD_COLORS;
  branches: Branch[] = [];
  /** The dishes the restaurant's menu has (the same menu for every branch). */
  menu = 0;
  error: unknown = null;
  /** The branch screen the picker opens ('delivery' or 'settings'). */
  sheetFor: string | null = null;

  get withAccounts(): number {
    return this.branches.filter((b) => b.username != null).length;
  }

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.error = null;
    this.subs.add(
      this.api.branches(this.rid).subscribe({
        next: (list) => (this.branches = list),
        error: (e) => (this.error = e)
      })
    );
    this.subs.add(this.api.restaurant(this.rid).subscribe((r) => (this.menu = r?.menu?.length ?? 0)));
  }

  /**
   * «ارفع المنيو»: in the dashboard the menu is read from a file by «ارفع المنيو من ملف» on the restaurant's page
   * (ts-restaurant-menu-import-sheet), so this opens that page (the state asks it to open the import, if it reads it).
   */
  menuImport(): void {
    this.go('', { sheet: 'import' });
  }
}
