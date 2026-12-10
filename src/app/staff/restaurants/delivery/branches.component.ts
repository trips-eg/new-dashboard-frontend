import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { KIT } from '../../ui/kit';
import { LISTS } from '../../ui/lists';
import { SwitchRowComponent } from '../../ui/controls';
import { SheetComponent, StaffDialogs } from '../../ui/dialogs';
import { latinDigits } from '../../core/format';
import { Tone } from '../../core/enums';
import { Branch, BranchAccount, BranchInput, BranchSheet, BranchSheetRow, emptyBranchInput, waNumber } from './delivery-api';
import { RD_UI, RdScreen, dayNames, saveBlob } from './delivery-ui';

/**
 * The branches and their accounts (Trips Partners' branches_screens.dart, ك١–ك٥, 10 Dec 2026): add branches one after
 * another or from a sheet; when done, every branch's username and password come at once; each branch signs in to
 * Trips Partners and sees its own orders, menu and hours only. The Trips team opens them from a restaurant's page.
 */

/** The colours of Trips Partners' delivery screens (app_theme.dart). */
const C = {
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
  hover: 'var(--ts-hover)',
  danger: 'var(--ts-danger-ink)'
} as const;

/** The accounts a screen passed in the router state (the passwords are never asked from the server again). */
function accountsOf(router: Router): BranchAccount[] {
  const state = router.getCurrentNavigation()?.extras.state ?? (typeof history !== 'undefined' ? history.state : null);
  const list = state?.['accounts'];
  return Array.isArray(list) ? (list as BranchAccount[]) : [];
}

// ---------------- ك٥ «الفروع وحساباتها» ----------------

/**
 * ك٥ «الفروع وحساباتها»: each branch and its username, when it last signed in or that its account is stopped; a branch
 * opens its screens and account actions; and the sheet of every account (without passwords, or with a new one for
 * each branch).
 */
@Component({
  selector: 'ts-rd-branches',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, ...KIT, ...LISTS, SheetComponent, ...RD_UI],
  template: `
    <div class="ts-screen ts-screen--narrow">
      <ts-appbar [title]="'RD.branches' | translate" [subtitle]="join(restaurantName, 'RD.branchesCount' | translate: { n: num(all.length) })"></ts-appbar>
      <ts-loading *ngIf="loading"></ts-loading>
      <ts-error *ngIf="error" [error]="error" (retry)="load()"></ts-error>
      <ng-container *ngIf="!loading && !error">
        <div class="ts-wide-row" style="margin-bottom: 14px">
          <button type="button" class="btn btn-primary" (click)="go('branches/new')"><i class="ti ti-plus"></i>{{ 'RD.addBranch' | translate }}</button>
          <button type="button" class="btn btn-secondary" (click)="go('branches/excel')"><i class="ti ti-table"></i>{{ 'RD.uploadSheetShort' | translate }}</button>
        </div>

        <ts-rd-step icon="ti ti-key" [color]="c.lilac" [bg]="c.lilacBg" [title]="'RD.branchesAccounts' | translate" [subtitle]="'RD.branchesAccountsHint' | translate">
          <ts-search [hint]="'RD.searchBranch' | translate" (changed)="q = $event"></ts-search>
          <p *ngIf="!list().length" class="ts-muted" style="padding: 12px; margin: 0">{{ 'RD.noBranchesYet' | translate }}</p>
          <button type="button" *ngFor="let b of list().slice(0, shown); trackBy: byId" class="rd-branch" (click)="actionsFor = b">
            <ts-icon-tile icon="ti ti-building-store" [color]="c.coral" [bg]="c.coralBg" [size]="38"></ts-icon-tile>
            <span class="rd-branch__main">
              <span>
                <strong>{{ b.name }}</strong>
                <small class="ts-muted"> {{ join(b.area, (b.market === 'SaudiArabia' ? 'RD.saudi' : 'RD.egypt') | translate) }}</small>
              </span>
              <bdi *ngIf="b.username" dir="ltr" class="rd-branch__user">{{ b.username }}</bdi>
              <span><ts-pill [tone]="status(b).tone">{{ status(b).label }}</ts-pill></span>
            </span>
            <i class="ti ti-dots-vertical ts-muted" aria-hidden="true"></i>
          </button>
          <p *ngIf="list().length > shown" class="ts-muted" style="text-align: center; margin: 8px 0 0">{{ 'RD.moreBranches' | translate: { n: num(list().length - shown) } }}</p>
        </ts-rd-step>

        <ts-rd-step icon="ti ti-download" [color]="c.mint" [bg]="c.mintBg" [title]="'RD.downloadUsers' | translate" [subtitle]="'RD.downloadUsersHint' | translate">
          <p class="ts-muted" style="font-size: 12px; margin: 0 0 6px">{{ 'RD.downloadUsersColumns' | translate }}</p>
          <label class="rd-check">
            <input type="checkbox" class="form-check-input" [(ngModel)]="newPasswords" />
            <span>
              <strong>{{ 'RD.withNewPasswords' | translate }}</strong>
              <small>{{ 'RD.withNewPasswordsHint' | translate }}</small>
            </span>
          </label>
          <ts-rd-note>{{ 'RD.passwordsNotStored' | translate }}</ts-rd-note>
          <button type="button" class="btn btn-primary ts-wide-btn" [disabled]="exporting" (click)="exportSheet()">
            <i *ngIf="exporting" class="pi pi-spin pi-spinner"></i><i *ngIf="!exporting" class="ti ti-download"></i>{{ 'RD.downloadSheet' | translate }}
          </button>
        </ts-rd-step>
      </ng-container>
    </div>

    <ts-sheet *ngIf="actionsFor as b" [open]="true" [footer]="false" [title]="b.name" (openChange)="actionsFor = null">
      <ts-rd-row icon="ti ti-building-store" [title]="'RD.branchHome' | translate" [hint]="'RD.branchHomeHint' | translate" (tap)="open(b, '')"></ts-rd-row>
      <ts-rd-row icon="ti ti-receipt" [title]="'RD.branchOrders' | translate" (tap)="open(b, '/orders')"></ts-rd-row>
      <ts-rd-row icon="ti ti-list-check" [title]="'RD.shiftTitle' | translate" (tap)="open(b, '/shift')"></ts-rd-row>
      <ts-rd-row
        icon="ti ti-building-store"
        [color]="b.hasPin ? c.main : c.danger"
        [title]="'RD.branchPlace' | translate"
        [hint]="(b.hasPin ? 'RD.branchPlaceHint' : 'RD.branchNoPin') | translate"
        (tap)="open(b, '/place')"
      ></ts-rd-row>
      <ts-rd-row icon="ti ti-map-pin" [color]="c.aqua" [title]="'RD.zonesAndFees' | translate" (tap)="open(b, '/delivery')"></ts-rd-row>
      <ts-rd-row icon="ti ti-clock" [color]="c.sunInk" [title]="'RD.deliverySettings' | translate" (tap)="open(b, '/settings')"></ts-rd-row>
      <ng-container *ngIf="b.username; else noAccount">
        <ts-rd-row icon="ti ti-password" [color]="c.lilac" [title]="'RD.newPassword' | translate" [hint]="'RD.newPasswordHint' | translate" (tap)="newPassword(b)"></ts-rd-row>
        <ts-rd-row
          [icon]="b.accountActive ? 'ti ti-ban' : 'ti ti-player-play'"
          [color]="b.accountActive ? c.danger : c.mint"
          [title]="(b.accountActive ? 'RD.stopAccount' : 'RD.resumeAccount') | translate"
          (tap)="toggleAccount(b)"
        ></ts-rd-row>
      </ng-container>
      <ng-template #noAccount>
        <ts-rd-row icon="ti ti-key" [color]="c.lilac" [title]="'RD.makeAccount' | translate" (tap)="makeAccount(b)"></ts-rd-row>
      </ng-template>
    </ts-sheet>
  `,
  styles: [
    `
      .rd-branch { display: flex; align-items: center; gap: 10px; width: 100%; padding: 10px 0; border: 0; border-bottom: 1px solid var(--ts-line-table); background: none; color: var(--ts-ink); text-align: start; }
      .rd-branch:last-of-type { border-bottom: 0; }
      .rd-branch:hover { background: var(--ts-hover); }
      .rd-branch__main { display: flex; flex: 1; flex-direction: column; gap: 2px; min-width: 0; }
      .rd-branch__user { display: block; color: var(--ts-ink-faint); font-family: var(--ts-font-latin); font-size: 12px; text-align: start; }
      .rd-check { display: flex; align-items: flex-start; gap: 10px; padding: 8px 0 12px; cursor: pointer; }
      .rd-check .form-check-input { flex: 0 0 auto; margin: 3px 0 0; }
      .rd-check span { display: flex; flex-direction: column; }
      .rd-check small { color: var(--ts-ink-faint); font-size: 12px; }
    `
  ]
})
export class RdBranchesComponent extends RdScreen implements OnInit {
  private readonly dialogs = inject(StaffDialogs);
  readonly c = C;
  readonly shown = 30;
  all: Branch[] = [];
  loading = true;
  error: unknown = null;
  q = '';
  newPasswords = false;
  exporting = false;
  /** The branch whose actions sheet is open. */
  actionsFor: Branch | null = null;
  byId = (_: number, b: Branch) => b.id;

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.error = null;
    this.subs.add(
      this.api.branches(this.rid).subscribe({
        next: (list) => {
          this.all = list;
          this.loading = false;
        },
        error: (e) => {
          this.error = e;
          this.loading = false;
        }
      })
    );
  }

  list(): Branch[] {
    const q = this.q.trim().toLowerCase();
    return q ? this.all.filter((b) => `${b.name} ${b.username ?? ''} ${b.area}`.toLowerCase().includes(q)) : this.all;
  }

  status(b: Branch): { label: string; tone: Tone } {
    if (!b.accountActive) return { label: this.text.tr('RD.accountStoppedTag'), tone: 'danger' };
    if (b.username == null) return { label: this.text.tr('RD.noAccountYet'), tone: 'neutral' };
    if (b.lastLoginAt == null) return { label: this.text.tr('RD.neverSignedIn'), tone: 'pending' };
    return { label: this.text.tr('RD.lastSignIn', { when: this.ago(b.lastLoginAt) }), tone: 'ok' };
  }

  open(b: Branch, p: string): void {
    this.actionsFor = null;
    this.go(`branches/${b.id}${p}`);
  }

  /** «باسورد جديد»: the old one stops; the new one is shown once on «حسابات الفروع». */
  newPassword(b: Branch): void {
    this.actionsFor = null;
    this.api.newPassword(this.rid, b.id).subscribe({
      next: (a) => this.go('branches/accounts', { accounts: [a] }),
      error: (e) => this.text.showError(e)
    });
  }

  toggleAccount(b: Branch): void {
    this.actionsFor = null;
    const stop = b.accountActive;
    this.api.setAccountActive(this.rid, b.id, !stop).subscribe({
      next: () => {
        this.text.showDone(this.text.tr(stop ? 'RD.accountStopped' : 'RD.accountResumed'));
        this.load();
      },
      error: (e) => this.text.showError(e)
    });
  }

  makeAccount(b: Branch): void {
    this.actionsFor = null;
    this.api.createAccounts(this.rid, [b.id]).subscribe({
      next: (accounts) => this.go('branches/accounts', { accounts }),
      error: (e) => this.text.showError(e)
    });
  }

  /** The sheet of every account; with «باسورد جديد لكل فرع» every old password stops, after a yes. */
  async exportSheet(): Promise<void> {
    if (this.newPasswords) {
      const ok = await this.dialogs.confirm({
        title: this.text.tr('RD.newPasswordsTitle'),
        message: this.text.tr('RD.newPasswordsHint'),
        confirm: this.text.tr('RD.downloadSheet'),
        danger: true
      });
      if (!ok) return;
    }
    this.exporting = true;
    this.api.accountsSheet(this.rid, this.newPasswords).subscribe({
      next: (blob) => {
        this.exporting = false;
        saveBlob(blob, 'branch-accounts.xlsx');
        if (this.newPasswords) this.load();
      },
      error: (e) => {
        this.exporting = false;
        this.text.showError(e);
      }
    });
  }
}

// ---------------- ك١ «فرع جديد» ----------------

/**
 * ك١ «فرع جديد»: the branch's details and country, whether it delivers and when. «احفظ وضيف فرع تاني» keeps the
 * country, city and delivery choices for the next; «احفظ وخلصت · هات اليوزرات» makes the accounts of every branch added
 * here and shows them (ك٢).
 */
@Component({
  selector: 'ts-rd-branch-add',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, ...KIT, ...LISTS, SwitchRowComponent, ...RD_UI],
  template: `
    <div class="ts-screen ts-screen--narrow">
      <ts-appbar [title]="'RD.newBranch' | translate" [subtitle]="restaurantName"></ts-appbar>

      <section *ngIf="added.length" class="ts-section rd-added">
        <span class="rd-added__count">{{ num(added.length) }}</span>
        <span>
          <strong>{{ 'RD.addedSoFar' | translate }}</strong>
          <small>{{ addedAreas() }}</small>
        </span>
      </section>

      <ts-rd-row icon="ti ti-table" [color]="c.mint" [title]="'RD.manyBranches' | translate" [hint]="'RD.addFromSheet' | translate" (tap)="go('branches/excel')"></ts-rd-row>

      <ng-container *ngIf="form">
        <ts-rd-step icon="ti ti-building-store" [color]="c.main" [bg]="c.selected" [title]="'RD.branchInfo' | translate" [subtitle]="'RD.branchInfoHint' | translate">
          <label class="ts-field">
            <span>{{ 'RD.branchName' | translate }}</span>
            <input class="form-control" [placeholder]="'RD.branchNameHint' | translate" [(ngModel)]="b.name" />
          </label>
          <span class="ts-label">{{ 'RD.country' | translate }}</span>
          <ts-chipbar [items]="markets" [selected]="[b.market]" [wrap]="true" (tap)="b.market = $any($event)"></ts-chipbar>
          <div class="ts-two" style="margin-top: 12px">
            <label class="ts-field">
              <span>{{ 'RD.city' | translate }}</span>
              <input class="form-control" [(ngModel)]="b.city" />
            </label>
            <label class="ts-field">
              <span>{{ 'RD.area' | translate }}</span>
              <input class="form-control" [(ngModel)]="b.area" />
            </label>
          </div>
          <label class="ts-field">
            <span><i class="ti ti-map-pin"></i> {{ 'RD.address' | translate }}</span>
            <input class="form-control" [(ngModel)]="b.address" />
          </label>
          <label class="ts-field">
            <span><i class="ti ti-phone"></i> {{ 'RD.branchPhone' | translate }}</span>
            <input class="form-control" dir="ltr" type="tel" inputmode="tel" [(ngModel)]="b.phone" />
          </label>
          <label class="ts-field" style="margin-bottom: 0">
            <span><i class="ti ti-map"></i> {{ 'RD.branchMap' | translate }}</span>
            <input class="form-control" dir="ltr" placeholder="maps.app.goo.gl/…" [(ngModel)]="b.mapLink" />
          </label>
        </ts-rd-step>

        <ts-rd-step icon="ti ti-motorbike" [color]="c.aqua" [bg]="c.aquaBg" [title]="'RD.rsDelivery' | translate" [subtitle]="'RD.deliveryCardHint' | translate">
          <ts-switch-row
            [title]="'RD.branchDelivers' | translate"
            [subtitle]="'RD.branchDeliversHint' | translate"
            [value]="b.deliveryEnabled"
            (valueChange)="b.deliveryEnabled = $event"
          ></ts-switch-row>
          <ng-container *ngIf="b.deliveryEnabled">
            <span class="ts-label">{{ 'RD.deliveryHours' | translate }}</span>
            <ts-chipbar [items]="everyOrSome" [selected]="[b.deliveryEveryDay ? 'all' : 'some']" [wrap]="true" (tap)="b.deliveryEveryDay = $event === 'all'"></ts-chipbar>
            <div *ngIf="!b.deliveryEveryDay" style="margin-top: 8px">
              <ts-chipbar [items]="days" [selected]="selectedDays()" [wrap]="true" (tap)="toggleDay($event)"></ts-chipbar>
            </div>
            <div class="ts-two" style="margin-top: 12px">
              <ts-rd-time [label]="'RD.from' | translate" [value]="b.deliveryFrom" (valueChange)="b.deliveryFrom = $event"></ts-rd-time>
              <ts-rd-time [label]="'RD.to' | translate" [value]="b.deliveryTo" (valueChange)="b.deliveryTo = $event"></ts-rd-time>
            </div>
            <p class="ts-muted" style="font-size: 12px; margin: 0">{{ 'RD.zonesLater' | translate }}</p>
          </ng-container>
        </ts-rd-step>
      </ng-container>

      <ts-rd-note icon="ti ti-key">{{ 'RD.accountsAtEnd' | translate }}</ts-rd-note>
      <p *ngIf="error" class="ts-form-error" role="alert"><i class="ti ti-alert-circle"></i>{{ error }}</p>

      <div class="ts-sticky-foot">
        <button type="button" class="btn btn-primary ts-wide-btn" [disabled]="busy" (click)="saveAndNext()">
          <i *ngIf="busy" class="pi pi-spin pi-spinner"></i><i *ngIf="!busy" class="ti ti-plus"></i>{{ 'RD.saveAndNext' | translate }}
        </button>
        <button type="button" class="btn btn-secondary ts-wide-btn" style="margin-top: 8px" [disabled]="busy" (click)="saveAndFinish()">
          <i class="ti ti-check"></i>{{ 'RD.saveAndDone' | translate }}
        </button>
      </div>
    </div>
  `,
  styles: [
    `
      .rd-added { display: flex; align-items: center; gap: 10px; border-top: 3px solid #16a673; }
      .rd-added__count { display: inline-flex; flex: 0 0 32px; align-items: center; justify-content: center; width: 32px; height: 32px; border-radius: 50%; background: #16a673; color: #fff; font-weight: 700; }
      .rd-added > span:last-child { display: flex; flex-direction: column; min-width: 0; }
      .rd-added small { color: var(--ts-ink-faint); font-size: 12px; }
      .ts-field > span i { color: var(--ts-ink-faint); }
    `
  ]
})
export class RdBranchAddComponent extends RdScreen {
  readonly c = C;
  /** The branches saved on this screen (their accounts are made at the end). */
  added: Branch[] = [];
  b: BranchInput = emptyBranchInput();
  /** Off for a moment after «احفظ وضيف فرع تاني», so the form starts again. */
  form = true;
  error: string | null = null;
  busy = false;
  readonly markets = [
    { key: 'Egypt', label: this.text.tr('RD.egyptPound') },
    { key: 'SaudiArabia', label: this.text.tr('RD.saudiRiyal') }
  ];
  readonly everyOrSome = [
    { key: 'all', label: this.text.tr('RD.everyDay') },
    { key: 'some', label: this.text.tr('RD.someDays') }
  ];
  readonly days = dayNames(this.text).map((label, i) => ({ key: String(i), label }));

  addedAreas(): string {
    return this.added.map((x) => x.area).join(' · ');
  }

  selectedDays(): string[] {
    return this.b.deliveryDays.map(String);
  }

  toggleDay(key: string): void {
    const i = +key;
    const d = new Set(this.b.deliveryDays);
    if (d.has(i)) d.delete(i);
    else d.add(i);
    this.b.deliveryDays = [...d].sort((x, y) => x - y);
  }

  /** The app's _check: a name, the city and area, an address, a phone of 8 digits or more, and days when not every day. */
  private check(): string | null {
    const b = this.b;
    if (b.name.trim().length < 2) return 'RD.errBranchName';
    if (!b.city.trim() || !b.area.trim()) return 'RD.errBranchPlace';
    if (b.address.trim().length < 4) return 'RD.errBranchAddress';
    if (latinDigits(b.phone).replace(/[^0-9]/g, '').length < 8) return 'RD.errBranchPhone';
    if (b.deliveryEnabled && !b.deliveryEveryDay && !b.deliveryDays.length) return 'RD.errDeliveryDays';
    return null;
  }

  private save(): Promise<boolean> {
    const err = this.check();
    this.error = err ? this.text.tr(err) : null;
    if (err) return Promise.resolve(false);
    this.busy = true;
    return new Promise((resolve) =>
      this.api.addBranch(this.rid, this.b).subscribe({
        next: (saved) => {
          this.busy = false;
          this.added.push(saved);
          resolve(true);
        },
        error: (e) => {
          this.busy = false;
          this.text.showError(e);
          resolve(false);
        }
      })
    );
  }

  async saveAndNext(): Promise<void> {
    if (!(await this.save())) return;
    this.text.showDone(this.text.tr('RD.branchSaved', { name: this.added[this.added.length - 1].name }));
    // the next branch keeps the country, the city and the delivery choices; the rest starts empty
    const prev = this.b;
    this.b = {
      ...emptyBranchInput(),
      market: prev.market,
      city: prev.city,
      deliveryEnabled: prev.deliveryEnabled,
      deliveryEveryDay: prev.deliveryEveryDay,
      deliveryDays: [...prev.deliveryDays],
      deliveryFrom: prev.deliveryFrom,
      deliveryTo: prev.deliveryTo
    };
    this.form = false;
    setTimeout(() => {
      this.form = true;
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  /** Saves the branch being written (unless it's empty and some were saved), then makes every added branch's account. */
  async saveAndFinish(): Promise<void> {
    const blank = !this.b.name.trim() && this.added.length > 0;
    if (!blank && !(await this.save())) return;
    this.busy = true;
    this.api.createAccounts(this.rid, this.added.map((x) => x.id)).subscribe({
      next: (accounts) => {
        this.busy = false;
        this.router.navigateByUrl(this.path('branches/accounts'), { state: { accounts }, replaceUrl: true });
      },
      error: (e) => {
        this.busy = false;
        this.text.showError(e);
      }
    });
  }
}

// ---------------- ك٢ «حسابات الفروع» ----------------

/**
 * ك٢ «حسابات الفروع»: every new branch's username and password at once (passed in the router state). The passwords are
 * shown here only, so they go to a sheet (made here: the server never sends them again) or to each branch on WhatsApp now.
 */
@Component({
  selector: 'ts-rd-branch-accounts',
  standalone: true,
  imports: [CommonModule, TranslateModule, ...KIT, SheetComponent, ...RD_UI],
  template: `
    <div class="ts-screen ts-screen--narrow">
      <ts-appbar [title]="'RD.accountsTitle' | translate" [subtitle]="join(restaurantName, 'RD.newBranchesCount' | translate: { n: num(accounts.length) })"></ts-appbar>

      <ts-empty
        *ngIf="!accounts.length"
        icon="ti ti-key-off"
        [message]="'RD.accountsGone' | translate"
        [action]="'RD.branchesAccounts' | translate"
        (act)="toBranches()"
      ></ts-empty>

      <ng-container *ngIf="accounts.length">
        <section class="ts-section rd-done-head">
          <span class="rd-done-head__icon" aria-hidden="true"><i class="ti ti-check"></i></span>
          <span>
            <h2>{{ 'RD.branchesAdded' | translate: { n: num(accounts.length) } }}</h2>
            <p>{{ 'RD.accountsAllAtOnce' | translate }}</p>
          </span>
        </section>

        <ts-rd-step icon="ti ti-key" [color]="c.lilac" [bg]="c.lilacBg" [title]="'RD.userPassEach' | translate" [subtitle]="'RD.userPassEachHint' | translate">
          <div *ngFor="let a of accounts; let i = index" class="rd-account" [class.is-first]="i === 0">
            <div class="ts-spread">
              <i class="ti ti-building-store" [style.color]="c.main"></i>
              <strong class="ts-grow">{{ a.branchName }}</strong>
              <small class="ts-muted">{{ a.place }}</small>
            </div>
            <div class="rd-account__boxes">
              <ts-rd-copy [value]="a.username" icon="ti ti-user"></ts-rd-copy>
              <ts-rd-copy [value]="a.password" icon="ti ti-lock"></ts-rd-copy>
            </div>
          </div>
          <div style="margin-top: 12px"><ts-rd-note tone="pending">{{ 'RD.passwordsOnce' | translate }}</ts-rd-note></div>
        </ts-rd-step>

        <ts-rd-step icon="ti ti-shield" [color]="c.aqua" [bg]="c.aquaBg" [title]="'RD.eachAccountCan' | translate" [subtitle]="'RD.eachAccountCanHint' | translate">
          <ts-rd-can [text]="'RD.canOrders' | translate" icon="ti ti-receipt" [can]="true"></ts-rd-can>
          <ts-rd-can [text]="'RD.canTicket' | translate" icon="ti ti-ticket" [can]="true"></ts-rd-can>
          <ts-rd-can [text]="'RD.canOtherBranches' | translate" icon="ti ti-building-store" [can]="false"></ts-rd-can>
          <ts-rd-can [text]="'RD.canMoney' | translate" icon="ti ti-cash" [can]="false"></ts-rd-can>
        </ts-rd-step>

        <div class="ts-sticky-foot">
          <button type="button" class="btn btn-primary ts-wide-btn" (click)="download()"><i class="ti ti-download"></i>{{ 'RD.downloadAccounts' | translate }}</button>
          <button type="button" class="btn btn-secondary ts-wide-btn" style="margin-top: 8px" (click)="whatsapp = true"><i class="ti ti-brand-whatsapp"></i>{{ 'RD.sendWhatsapp' | translate }}</button>
        </div>
      </ng-container>
    </div>

    <ts-sheet *ngIf="whatsapp" [open]="true" [footer]="false" [title]="'RD.sendWhatsapp' | translate" (openChange)="whatsapp = false">
      <div class="ts-picker-list">
        <a *ngFor="let a of accounts" class="ts-picker-row rd-wa" [href]="waLink(a)" target="_blank" rel="noopener">
          <i class="ti ti-building-store" [style.color]="c.main" aria-hidden="true"></i>
          <span class="ts-grow">
            <strong>{{ a.branchName }}</strong>
            <small><bdi dir="ltr">{{ a.username }}</bdi></small>
          </span>
          <i class="ti ti-send" [style.color]="c.mint" aria-hidden="true"></i>
        </a>
      </div>
    </ts-sheet>
  `,
  styles: [
    `
      .rd-done-head { display: flex; align-items: center; gap: 12px; border-top: 3px solid #16a673; }
      .rd-done-head h2 { margin: 0; font-size: 18px; font-weight: 700; }
      .rd-done-head p { margin: 2px 0 0; color: var(--ts-ink-faint); font-size: 13px; }
      .rd-done-head__icon { display: inline-flex; flex: 0 0 44px; align-items: center; justify-content: center; width: 44px; height: 44px; border-radius: 50%; background: #16a673; color: #fff; font-size: 24px; }
      .rd-account { padding: 12px 0; border-top: 1px solid var(--ts-line-table); }
      .rd-account.is-first { padding-top: 0; border-top: 0; }
      .rd-account__boxes { display: grid; grid-template-columns: minmax(0, 6fr) minmax(0, 5fr); gap: 8px; margin-top: 8px; }
      .rd-wa { display: flex; align-items: center; gap: 10px; color: var(--ts-ink); text-decoration: none; }
      .rd-wa .ts-grow { display: flex; flex-direction: column; min-width: 0; }
    `
  ]
})
export class RdBranchAccountsComponent extends RdScreen {
  readonly c = C;
  /** The accounts with their passwords, from the screen that made them (gone after the tab is closed). */
  readonly accounts: BranchAccount[] = accountsOf(this.router);
  whatsapp = false;

  toBranches(): void {
    this.router.navigateByUrl(this.path('branches'), { replaceUrl: true });
  }

  /** The sheet of these accounts with their passwords, made here (UTF-8 with a BOM so Excel reads the Arabic). */
  download(): void {
    const cell = (v: string) => `"${(v ?? '').replace(/"/g, '""')}"`;
    const head = ['RD.colBranch', 'RD.colPlace', 'RD.colUsername', 'RD.colPassword'].map((k) => cell(this.text.tr(k))).join(',');
    const rows = this.accounts.map((a) => [a.branchName, a.place, a.username, a.password].map(cell).join(','));
    const csv = '﻿' + [head, ...rows].join('\n') + '\n';
    saveBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), 'branch-accounts.csv');
  }

  /** wa.me to the branch's phone with its username and password (rdWhatsappText). */
  waLink(a: BranchAccount): string {
    const text = this.text.tr('RD.whatsappText', { branch: a.branchName, restaurant: this.restaurantName, username: a.username, password: a.password });
    return `https://wa.me/${waNumber(a.phone, a.market)}?text=${encodeURIComponent(text)}`;
  }
}

// ---------------- ك٣ «ارفع الفروع من شيت» ----------------

interface SheetColumn {
  letter: string;
  name: string;
  hint: string | null;
  example: string;
  required: boolean;
}

/**
 * ك٣ «ارفع الفروع من شيت»: the columns with an example each, the empty sheet, the upload, the rows the server read
 * (ready ones and ones with a mistake), and «اعمل N فروع» that makes the ready ones with their accounts.
 */
@Component({
  selector: 'ts-rd-branch-excel',
  standalone: true,
  imports: [CommonModule, TranslateModule, ...KIT, ...RD_UI],
  template: `
    <div class="ts-screen ts-screen--narrow">
      <ts-appbar [title]="'RD.sheetTitle' | translate" [subtitle]="restaurantName"></ts-appbar>

      <ts-rd-step icon="ti ti-table" [color]="c.mint" [bg]="c.mintBg" [title]="'RD.sheetStep1' | translate" [subtitle]="'RD.sheetStep1Hint' | translate">
        <div *ngFor="let col of columns" class="rd-col">
          <span class="rd-col__letter">{{ col.letter }}</span>
          <span class="rd-col__main">
            <span class="ts-spread" style="gap: 6px">
              <strong>{{ col.name }}</strong>
              <ts-tag [tone]="col.required ? 'danger' : 'neutral'">{{ (col.required ? 'RD.required' : 'RD.optional') | translate }}</ts-tag>
            </span>
            <small *ngIf="col.hint">{{ col.hint }}</small>
          </span>
          <span class="rd-col__example" [title]="col.example">{{ col.example }}</span>
        </div>
        <div style="margin-top: 10px"><ts-rd-note tone="neutral">{{ 'RD.colWords' | translate }}</ts-rd-note></div>
        <p class="ts-muted" style="font-size: 12px">{{ 'RD.sheetNoAccounts' | translate }}</p>
        <button type="button" class="btn btn-secondary ts-wide-btn" [disabled]="downloading" (click)="template()">
          <i *ngIf="downloading" class="pi pi-spin pi-spinner"></i><i *ngIf="!downloading" class="ti ti-download"></i>{{ 'RD.downloadTemplate' | translate }}
        </button>
      </ts-rd-step>

      <ts-rd-step icon="ti ti-upload" [color]="c.main" [bg]="c.selected" [title]="'RD.sheetStep2' | translate" [subtitle]="'RD.sheetStep2Hint' | translate">
        <label *ngIf="!sheet" class="btn btn-primary ts-wide-btn rd-pick" [class.disabled]="reading">
          <i *ngIf="reading" class="pi pi-spin pi-spinner"></i><i *ngIf="!reading" class="ti ti-file-upload"></i>{{ 'RD.pickSheet' | translate }}
          <input type="file" hidden [accept]="accept" [disabled]="reading" (change)="pick($any($event.target).files); $any($event.target).value = ''" />
        </label>
        <div *ngIf="sheet" class="rd-file">
          <i class="ti ti-table" [style.color]="c.mint" aria-hidden="true"></i>
          <span class="rd-file__main">
            <bdi dir="ltr"><strong>{{ sheet.fileName }}</strong></bdi>
            <small>{{ 'RD.sheetRead' | translate: { n: num(sheet.rowsCount) } }}</small>
          </span>
          <label class="btn btn-link" [class.disabled]="reading">
            <i *ngIf="reading" class="pi pi-spin pi-spinner"></i>{{ 'RD.change' | translate }}
            <input type="file" hidden [accept]="accept" [disabled]="reading" (change)="pick($any($event.target).files); $any($event.target).value = ''" />
          </label>
        </div>
      </ts-rd-step>

      <ts-rd-step
        *ngIf="sheet"
        icon="ti ti-list-check"
        [color]="c.aqua"
        [bg]="c.aquaBg"
        [title]="'RD.sheetStep3' | translate"
        [subtitle]="'RD.sheetStep3Hint' | translate: { ok: num(sheet.ready), bad: num(sheet.failed) }"
      >
        <div *ngFor="let r of shownRows()" class="rd-sheet-row" [class.is-bad]="!!r.error">
          <small class="rd-sheet-row__n ts-num">{{ r.row }}</small>
          <span class="rd-sheet-row__main">
            <strong>{{ r.name }}</strong>
            <small>{{ r.error ?? r.summary }}</small>
          </span>
          <i class="ti" [class.ti-alert-triangle]="!!r.error" [class.ti-check]="!r.error" aria-hidden="true"></i>
        </div>
        <p *ngIf="ready().length > shown" class="ts-muted" style="text-align: center; font-size: 12px; margin: 0 0 8px">{{ 'RD.moreReady' | translate: { n: num(ready().length - shown) } }}</p>
        <p *ngIf="bad().length" class="ts-muted" style="font-size: 12px; margin: 0">{{ 'RD.fixRows' | translate }}</p>
      </ts-rd-step>

      <div *ngIf="sheet && sheet.ready > 0" class="ts-sticky-foot">
        <button type="button" class="btn btn-primary ts-wide-btn" [disabled]="making" (click)="make()">
          <i *ngIf="making" class="pi pi-spin pi-spinner"></i><i *ngIf="!making" class="ti ti-check"></i>{{ 'RD.makeBranches' | translate: { n: num(sheet.ready) } }}
        </button>
        <p class="ts-muted" style="text-align: center; font-size: 12px; margin: 6px 0 0">{{ 'RD.makeBranchesHint' | translate: { n: num(sheet.ready) } }}</p>
      </div>
    </div>
  `,
  styles: [
    `
      .rd-col { display: flex; align-items: center; gap: 10px; padding: 8px 0; border-bottom: 1px solid var(--ts-line-table); }
      .rd-col__letter { display: inline-flex; flex: 0 0 24px; align-items: center; justify-content: center; width: 24px; height: 24px; border-radius: 6px; background: #ddf6ec; color: var(--ts-ok-fg); font-family: var(--ts-font-latin); font-size: 12px; font-weight: 700; }
      .rd-col__main { display: flex; flex: 1; flex-direction: column; min-width: 0; }
      .rd-col__main small { color: var(--ts-ink-faint); font-size: 12px; }
      .rd-col__example { max-width: 130px; overflow: hidden; padding: 3px 8px; border: 1px solid var(--ts-line-control); border-radius: 8px; background: var(--ts-subtle); color: var(--ts-ink-faint); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
      .rd-pick { display: inline-flex; align-items: center; justify-content: center; gap: 8px; cursor: pointer; }
      .rd-file { display: flex; align-items: center; gap: 10px; padding: 12px; border: 1px solid var(--ts-line-control); border-radius: 12px; background: var(--ts-subtle); }
      .rd-file > i { font-size: 22px; }
      .rd-file__main { display: flex; flex: 1; flex-direction: column; min-width: 0; }
      .rd-file__main small { color: var(--ts-ink-faint); font-size: 12px; }
      .rd-file .btn-link { cursor: pointer; }
      .rd-sheet-row { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; padding: 12px; border: 1px solid var(--ts-line-control); border-radius: 12px; background: var(--ts-surface); }
      .rd-sheet-row.is-bad { border-color: var(--ts-danger-line); background: var(--ts-danger-soft); }
      .rd-sheet-row__n { flex: 0 0 24px; color: var(--ts-ink-faint); }
      .rd-sheet-row__main { display: flex; flex: 1; flex-direction: column; min-width: 0; }
      .rd-sheet-row__main small { color: var(--ts-ink-faint); font-size: 12px; }
      .rd-sheet-row.is-bad .rd-sheet-row__main small { color: var(--ts-danger-ink); }
      .rd-sheet-row > .ti { font-size: 20px; color: var(--ts-ok-fg); }
      .rd-sheet-row.is-bad > .ti { color: var(--ts-danger); }
    `
  ]
})
export class RdBranchExcelComponent extends RdScreen {
  readonly c = C;
  readonly shown = 4;
  readonly accept = '.xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv';
  sheet: BranchSheet | null = null;
  reading = false;
  making = false;
  downloading = false;

  /** The order of the template the server makes (A–L). */
  readonly columns: SheetColumn[] = ((t: (k: string) => string): SheetColumn[] => [
    { letter: 'A', name: t('RD.branchName'), hint: t('RD.colNameHint'), example: 'فرع التجمع', required: true },
    { letter: 'B', name: t('RD.city'), hint: null, example: 'القاهرة', required: true },
    { letter: 'C', name: t('RD.area'), hint: t('RD.colAreaHint'), example: 'التجمع الخامس', required: true },
    { letter: 'D', name: t('RD.address'), hint: t('RD.colAddressHint'), example: '90 شارع التسعين', required: true },
    { letter: 'E', name: t('RD.branchPhone'), hint: t('RD.colPhoneHint'), example: '01001234567', required: true },
    { letter: 'F', name: t('RD.opens'), hint: t('RD.colOpensHint'), example: t('RD.colOpensEx'), required: true },
    { letter: 'G', name: t('RD.closes'), hint: t('RD.colClosesHint'), example: t('RD.colClosesEx'), required: true },
    { letter: 'H', name: t('RD.delivers'), hint: t('RD.colDeliversHint'), example: t('RD.yes'), required: true },
    { letter: 'I', name: t('RD.branchMap'), hint: t('RD.colMapHint'), example: 'maps.app.goo.gl/…', required: false },
    { letter: 'J', name: t('RD.colDays'), hint: t('RD.colDaysHint'), example: t('RD.colDaysEx'), required: false },
    { letter: 'K', name: t('RD.deliveryFrom'), hint: t('RD.ifDelivers'), example: t('RD.colFromEx'), required: false },
    { letter: 'L', name: t('RD.deliveryTo'), hint: t('RD.ifDelivers'), example: t('RD.colToEx'), required: false }
  ])((k) => this.text.tr(k));

  ready(): BranchSheetRow[] {
    return this.sheet?.rows.filter((r) => r.error == null) ?? [];
  }

  bad(): BranchSheetRow[] {
    return this.sheet?.rows.filter((r) => r.error != null) ?? [];
  }

  /** The first ready rows, then every row with a mistake. */
  shownRows(): BranchSheetRow[] {
    return [...this.ready().slice(0, this.shown), ...this.bad()];
  }

  template(): void {
    this.downloading = true;
    this.api.sheetTemplate(this.rid).subscribe({
      next: (blob) => {
        this.downloading = false;
        saveBlob(blob, 'branches-template.xlsx');
      },
      error: (e) => {
        this.downloading = false;
        this.text.showError(e);
      }
    });
  }

  pick(files: FileList | null): void {
    const f = files?.[0];
    if (!f || this.reading) return;
    this.reading = true;
    this.api.readSheet(this.rid, f).subscribe({
      next: (s) => {
        this.reading = false;
        this.sheet = s;
      },
      error: (e) => {
        this.reading = false;
        this.text.showError(e);
      }
    });
  }

  make(): void {
    const s = this.sheet;
    if (!s || this.making) return;
    this.making = true;
    this.api.applySheet(this.rid, s.token).subscribe({
      next: (made) => {
        this.making = false;
        this.router.navigateByUrl(this.path('branches/accounts'), { state: { accounts: made.accounts }, replaceUrl: true });
      },
      error: (e) => {
        this.making = false;
        this.text.showError(e);
      }
    });
  }
}

// ---------------- ك٤ the branch's home ----------------

interface HomeTile {
  icon: string;
  color: string;
  bg: string;
  title: string;
  hint: string;
  badge: number;
  path: string;
}

/**
 * ك٤ the branch's home, as the branch account sees it in Trips Partners: its orders, menu, hours and the ticket code,
 * nothing of the other branches or the money. In the dashboard the ticket code is typed on the order in «طلبات
 * الفرع» (the scanners here are the bookings'), and the branch's place and delivery areas are here too, so the Trips
 * team reaches every branch screen from one page.
 */
@Component({
  selector: 'ts-rd-branch-home',
  standalone: true,
  imports: [CommonModule, TranslateModule, ...KIT, ...RD_UI],
  template: `
    <div class="ts-screen ts-screen--narrow">
      <ts-appbar [title]="branch?.name || ('RD.branchHome' | translate)" [subtitle]="join(restaurantName, 'RD.branchAccount' | translate)"></ts-appbar>
      <ts-loading *ngIf="loading"></ts-loading>
      <ts-error *ngIf="error" [error]="error" (retry)="load()"></ts-error>
      <ts-empty *ngIf="!loading && !error && !branch" icon="ti ti-building-store" [message]="'RD.branchMissing' | translate"></ts-empty>

      <ng-container *ngIf="branch as b">
        <ts-rd-note icon="ti ti-user-pin">{{ 'RD.branchHomeAdmin' | translate: { name: b.name } }}</ts-rd-note>

        <section class="ts-section rd-state" [style.border-top-color]="b.acceptingOrders ? c.mint : c.danger">
          <i class="ti" [class.ti-circle-check-filled]="b.acceptingOrders" [class.ti-player-pause-filled]="!b.acceptingOrders" [style.color]="b.acceptingOrders ? c.mint : c.danger" aria-hidden="true"></i>
          <span>
            <strong>{{ (b.acceptingOrders ? 'RD.branchOpen' : 'RD.branchPaused') | translate }}</strong>
            <small *ngIf="b.deliveryEnabled && b.deliveryTo">{{ 'RD.deliveryUntil' | translate: { time: b.deliveryTo } }}</small>
          </span>
        </section>

        <button *ngFor="let t of tiles" type="button" class="ts-section rd-tile" [style.border-top-color]="t.color" (click)="open(t.path)">
          <ts-icon-tile [icon]="t.icon" [color]="t.color" [bg]="t.bg" [size]="42"></ts-icon-tile>
          <span class="rd-tile__main">
            <strong>{{ t.title }}</strong>
            <small>{{ t.hint }}</small>
          </span>
          <span *ngIf="t.badge > 0" class="ts-rd-badge">{{ num(t.badge) }}</span>
          <i class="ti ti-chevron-left ts-chev" aria-hidden="true"></i>
        </button>

        <ts-rd-row
          icon="ti ti-building-store"
          [color]="b.hasPin ? c.main : c.danger"
          [title]="'RD.branchPlace' | translate"
          [hint]="(b.hasPin ? 'RD.branchPlaceHint' : 'RD.branchNoPin') | translate"
          (tap)="open('/place')"
        ></ts-rd-row>
        <ts-rd-row icon="ti ti-map-pin" [color]="c.aqua" [title]="'RD.zonesAndFees' | translate" [hint]="'RD.zonesAndFeesHint' | translate" (tap)="open('/delivery')"></ts-rd-row>

        <p class="ts-muted" style="text-align: center; font-size: 12px; margin: 6px 0 0">{{ 'RD.branchOwnerOnly' | translate }}</p>
      </ng-container>
    </div>
  `,
  styles: [
    `
      .rd-state { display: flex; align-items: center; gap: 10px; border-top: 3px solid; }
      .rd-state > i { font-size: 26px; }
      .rd-state > span { display: flex; flex-direction: column; }
      .rd-state small { color: var(--ts-ink-faint); font-size: 12px; }
      .rd-tile { display: flex; align-items: center; gap: 12px; width: 100%; padding: 14px; border-top: 3px solid; color: var(--ts-ink); text-align: start; cursor: pointer; }
      .rd-tile:hover { box-shadow: var(--ts-shadow-raised); }
      .rd-tile__main { display: flex; flex: 1; flex-direction: column; min-width: 0; }
      .rd-tile__main small { color: var(--ts-ink-faint); font-size: 12px; }
    `
  ]
})
export class RdBranchHomeComponent extends RdScreen implements OnInit {
  readonly c = C;
  branch: Branch | null = null;
  tiles: HomeTile[] = [];
  loading = true;
  error: unknown = null;

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.error = null;
    this.subs.add(
      this.api.branches(this.rid).subscribe({
        next: (list) => {
          this.loading = false;
          this.branch = list.find((x) => x.id === this.branchId) ?? null;
          this.tiles = this.branch ? this.tilesOf(this.branch) : [];
        },
        error: (e) => {
          this.loading = false;
          this.error = e;
        }
      })
    );
  }

  private tilesOf(b: Branch): HomeTile[] {
    const t = (k: string, p?: Record<string, unknown>) => this.text.tr(k, p);
    return [
      {
        icon: 'ti ti-receipt',
        color: C.main,
        bg: C.selected,
        title: t('RD.branchOrders'),
        hint: t('RD.branchOrdersHint', { fresh: this.num(b.ordersNew), prep: this.num(b.ordersPreparing) }),
        badge: b.ordersNew,
        path: '/orders'
      },
      { icon: 'ti ti-tools-kitchen-2', color: C.mint, bg: C.mintBg, title: t('RD.rsMenu'), hint: t('RD.menuToday'), badge: 0, path: '/shift' },
      { icon: 'ti ti-clock', color: C.sunInk, bg: C.sunBg, title: t('RD.branchHours'), hint: t('RD.branchHoursHint'), badge: 0, path: '/settings' },
      // the code a customer shows to pick up is typed on the order (pickedUp with the code) in «طلبات الفرع»
      { icon: 'ti ti-ticket', color: C.navy, bg: C.hover, title: t('RD.ticketCode'), hint: t('RD.ticketCodeOrders'), badge: 0, path: '/orders' }
    ];
  }

  open(p: string): void {
    this.go(`branches/${this.branchId}${p}`);
  }
}

