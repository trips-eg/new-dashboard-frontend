import { Component, Input, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { KIT, StaffText } from '../../ui/kit';
import { LISTS } from '../../ui/lists';
import { CONTROLS } from '../../ui/controls';
import { StaffSession } from '../../core/session';
import { ApiError } from '../../core/staff-http';
import { fmtNum, fmtTime, parseDate } from '../../core/format';
import { AuditEntry, Branch, DeliveryApi } from './delivery-api';
import { RD_UI, rdAgo, rdPath } from './delivery-ui';

/**
 * «التوصيل من الفروع» on a restaurant's page (Trips Partners' delivery_hub.dart, 10 Dec 2026): the tiles of the
 * delivery screens. The Trips team (admin) picks the branch in the card (with its «الفرع بيستقبل طلبات» switch) and
 * sees «سجل التعديلات»; a vendor is asked which branch when a screen is a branch's.
 */
@Component({
  selector: 'ts-rd-hub',
  standalone: true,
  imports: [CommonModule, TranslateModule, ...KIT, ...LISTS, ...CONTROLS, ...RD_UI],
  template: `
    <!-- Shown once the server answers: hidden while the delivery API is not on the server yet (404). -->
    <ng-container *ngIf="shown">
    <ts-card [title]="'RD.hubTitle' | translate" [subtitle]="branches.length ? ('RD.hubBranchesN' | translate: { n: num(branches.length) }) : ('RD.hubNoBranches' | translate)" icon="ti ti-motorbike">
      <ts-error *ngIf="error" [error]="error" (retry)="load()"></ts-error>
      <ng-container *ngIf="admin">
        <ts-rd-note tone="pending" icon="ti ti-shield-check">{{ 'RD.adminBanner' | translate }}</ts-rd-note>
        <div *ngIf="picked" class="ts-rd-hub__branch">
          <span class="ts-label">{{ 'RD.adminBranch' | translate }}</span>
          <ts-chipbar [items]="chips()" [selected]="[picked.id + '']" [wrap]="true" (tap)="pick($event)"></ts-chipbar>
          <ts-switch-row
            [title]="'RD.branchTakingOrders' | translate"
            [subtitle]="pausedLine(picked)"
            [value]="picked.acceptingOrders"
            [disabled]="switching"
            (valueChange)="setAccepting(picked, $event)"
          ></ts-switch-row>
        </div>
      </ng-container>

      <ts-rd-row icon="ti ti-rocket" color="#e0674f" [title]="'RD.setupTitle' | translate" [hint]="'RD.hubSetupHint' | translate" (tap)="open('setup')">
        <ts-rd-new row-badge></ts-rd-new>
      </ts-rd-row>
      <ts-rd-row icon="ti ti-building-store" [title]="'RD.branches' | translate" [hint]="'RD.hubBranchesHint' | translate" (tap)="open('branches')">
        <ts-rd-new row-badge></ts-rd-new>
      </ts-rd-row>
      <ts-rd-row icon="ti ti-list-check" color="#2e8b6a" [title]="'RD.shiftTitle' | translate" [hint]="'RD.hubShiftHint' | translate" (tap)="branchScreen('shift')">
        <ts-rd-new row-badge></ts-rd-new>
      </ts-rd-row>
      <ts-rd-row icon="ti ti-map-2" color="#1b8a9a" [title]="'RD.zonesYouDeliver' | translate" [hint]="'RD.hubZonesHint' | translate" (tap)="branchScreen('delivery')">
        <ts-rd-new row-badge></ts-rd-new>
      </ts-rd-row>
      <ts-rd-row icon="ti ti-adjustments" color="#b07a00" [title]="'RD.deliverySettings' | translate" [hint]="'RD.hubSettingsHint' | translate" (tap)="branchScreen('settings')">
        <ts-rd-new row-badge></ts-rd-new>
      </ts-rd-row>
      <ts-rd-row icon="ti ti-receipt" color="#2b5e91" [title]="'RD.deliveryOrders' | translate" [hint]="'RD.hubOrdersHint' | translate" (tap)="open('orders')">
        <span *ngIf="waiting > 0" row-badge class="ts-rd-badge">{{ num(waiting) }}</span>
      </ts-rd-row>

      <ng-container *ngIf="admin">
        <div class="ts-rd-hub__audit">
          <div class="ts-spread">
            <strong class="ts-grow">{{ 'RD.auditTitle' | translate }}</strong>
            <!-- 10 Dec 2026, the owner: no branch employees; each branch's own account runs it. «الموظفين» has no entry (its route stays for accounts made before), as in Partners. -->
          </div>
          <p *ngIf="!audit.length" class="ts-muted" style="margin: 6px 0 0">{{ 'RD.auditEmpty' | translate }}</p>
          <div *ngFor="let e of audit.slice(0, 8)" class="ts-rd-line">
            <i class="ti" [class.ti-shield-check]="e.byTrips" [class.ti-user]="!e.byTrips" [style.color]="e.byTrips ? 'var(--ts-pend-ink)' : 'var(--ts-ink-muted)'"></i>
            <span class="ts-rd-line__main">
              <span>{{ e.text }}</span>
              <small>{{ e.who }} · {{ e.role }} · {{ ago(e.at) }}</small>
            </span>
          </div>
        </div>
      </ng-container>
    </ts-card>

    <ts-rd-branch-sheet *ngIf="sheetFor" [restaurantId]="restaurantId" [screen]="sheetFor" (closed)="sheetFor = null"></ts-rd-branch-sheet>
    </ng-container>
  `,
  styles: [
    `
      .ts-rd-hub__branch { margin-bottom: 12px; padding: 4px 14px 4px; border: 1px solid var(--ts-line); border-radius: 14px; }
      .ts-rd-hub__audit { margin-top: 8px; padding-top: 12px; border-top: 1px solid var(--ts-line-table); }
    `
  ]
})
export class RdHubComponent implements OnInit {
  private readonly api = inject(DeliveryApi);
  private readonly text = inject(StaffText);
  private readonly router = inject(Router);
  private readonly session = inject(StaffSession);
  @Input({ required: true }) restaurantId!: number;
  branches: Branch[] = [];
  audit: AuditEntry[] = [];
  branchId: number | null = null;
  switching = false;
  error: unknown = null;
  /** False until the branches load, and while the server has no delivery API yet (404). */
  shown = false;
  /** The branch screen the picker opens ('delivery', 'settings', 'shift'). */
  sheetFor: string | null = null;
  num = fmtNum;

  /** The Trips team, not the vendor (Trips Partners' admin: true). */
  get admin(): boolean {
    return !this.session.isVendor;
  }

  get picked(): Branch | null {
    return this.branches.find((b) => b.id === this.branchId) ?? this.branches[0] ?? null;
  }

  get waiting(): number {
    return this.branches.reduce((n, b) => n + b.ordersNew, 0);
  }

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.error = null;
    this.api.branches(this.restaurantId).subscribe({
      next: (list) => {
        this.shown = true;
        this.branches = list;
        if (this.admin) this.api.audit(this.restaurantId).subscribe({ next: (a) => (this.audit = a), error: () => (this.audit = []) });
        if (this.branchId == null || !list.some((b) => b.id === this.branchId)) this.branchId = list[0]?.id ?? null;
      },
      error: (e) => {
        this.shown = !(e instanceof ApiError && e.status === 404);
        this.error = e;
      }
    });
  }

  chips() {
    return this.branches.map((b) => ({ key: String(b.id), label: b.area || b.name, dot: b.acceptingOrders ? 'var(--ts-ok-fg)' : 'var(--ts-danger-ink)' }));
  }

  pick(key: string): void {
    this.branchId = +key;
  }

  pausedLine(b: Branch): string | null {
    if (b.acceptingOrders) return null;
    const until = parseDate(b.pausedUntil);
    return until ? this.text.tr('RD.pausedUntil', { time: fmtTime(until, this.text.arabic) }) : this.text.tr('RD.pausedTillBack');
  }

  ago(at: string | null): string {
    return rdAgo(this.text, at);
  }

  open(path: string): void {
    this.router.navigateByUrl(rdPath(this.session.isVendor, this.restaurantId, path));
  }

  /** The admin: the branch picked in the card; a vendor: asked which branch (one branch opens at once). */
  branchScreen(screen: string): void {
    const b = this.picked;
    if (this.admin && b) this.open(`branches/${b.id}/${screen}`);
    else this.sheetFor = screen;
  }

  /** «الفرع بيستقبل طلبات» off is a pause until someone turns it back on. */
  setAccepting(b: Branch, on: boolean): void {
    this.switching = true;
    (on ? this.api.resume(this.restaurantId, b.id) : this.api.pause(this.restaurantId, b.id, 'manual')).subscribe({
      next: () => {
        this.switching = false;
        this.text.showDone(this.text.tr(on ? 'RD.ordersBack' : 'RD.ordersPaused'));
        this.load();
      },
      error: (e) => {
        this.switching = false;
        this.text.showError(e);
        this.load();
      }
    });
  }
}
