import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { KIT, StaffText } from '../../ui/kit';
import { ChipBarComponent, ChipItem } from '../../ui/lists';
import { SheetComponent } from '../../ui/dialogs';
import { FieldComponent } from '../../forms/form-kit';
import { fmtDateTime, latinDigits, parseDate } from '../../core/format';
import { Tone } from '../../core/enums';
import { AuditEntry, Branch, NewStaff, STAFF_ROLES, StaffMember, StaffRole } from './delivery-api';
import { RD_UI, RdScreen } from './delivery-ui';

/** «مدير فرع» / «كاشير» / «مندوب». */
export function staffRoleLabel(text: StaffText, r: StaffRole | string): string {
  switch (r) {
    case 'Manager':
      return text.tr('RD.roleManager');
    case 'Courier':
      return text.tr('RD.roleCourier');
    case 'Cashier':
      return text.tr('RD.roleCashier');
    default:
      return String(r ?? '');
  }
}

const ROLE_TONE: Record<StaffRole, Tone> = { Manager: 'gold', Cashier: 'info', Courier: 'ok' };

/**
 * هـ «موظفين المطعم» (Trips Partners' StaffScreen, 10 Dec 2026): each staff member signs in with his own account and
 * sees his work only (a branch manager, a cashier; older courier accounts keep their role). By branch, with «إضافة
 * موظف» (the username and password shown once) and stopping an account. Under it, the restaurant's «سجل التعديلات»
 * (the app's hub card), for the Trips team to follow who changed what.
 */
@Component({
  selector: 'ts-rd-staff',
  standalone: true,
  imports: [CommonModule, TranslateModule, ...KIT, ...RD_UI, ChipBarComponent, SheetComponent, FieldComponent],
  template: `
    <div class="ts-screen ts-screen--narrow">
      <ts-appbar [title]="'RD.staffTitle' | translate" [subtitle]="join(restaurantName, ('RD.staffHint' | translate))">
        <button type="button" class="btn btn-primary" (click)="openAdd()"><i class="ti ti-user-plus"></i>{{ 'RD.addStaff' | translate }}</button>
      </ts-appbar>

      <ts-chipbar [items]="branchItems" [selected]="[branchFilter]" (tap)="filter($event)"></ts-chipbar>

      <ts-loading *ngIf="loading && !staff.length"></ts-loading>
      <ts-error *ngIf="!loading && error" [error]="error" (retry)="load()"></ts-error>

      <section class="ts-section" *ngIf="!error && !(loading && !staff.length)">
        <p *ngIf="!shown.length" class="ts-muted rd-staff-empty">{{ 'RD.noStaff' | translate }}</p>
        <div
          class="ts-rd-line rd-staff-row"
          *ngFor="let m of shown"
          role="button"
          tabindex="0"
          (click)="member = m"
          (keydown.enter)="member = m"
        >
          <ts-avatar [name]="m.name" [size]="40"></ts-avatar>
          <div class="ts-rd-line__main">
            <strong [class.rd-staff-off]="!m.isActive">{{ m.name }}</strong>
            <small>
              {{ m.branchName }} ·
              <ng-container *ngIf="m.isActive; else stopped"><bdi dir="ltr">{{ m.phone }}</bdi></ng-container>
              <ng-template #stopped>{{ 'RD.accountStoppedStaff' | translate }}</ng-template>
            </small>
          </div>
          <ts-pill [tone]="roleTone(m.role)">{{ roleLabel(m.role) }}</ts-pill>
          <i *ngIf="switching.has(m.id)" class="pi pi-spin pi-spinner rd-staff-spin" aria-hidden="true"></i>
          <div *ngIf="!switching.has(m.id)" class="form-check form-switch m-0" (click)="$event.stopPropagation()" (keydown.enter)="$event.stopPropagation()">
            <input
              type="checkbox"
              role="switch"
              class="form-check-input"
              [checked]="m.isActive"
              [attr.aria-label]="(m.isActive ? 'RD.stopStaff' : 'RD.resumeStaff') | translate"
              [title]="(m.isActive ? 'RD.stopStaff' : 'RD.resumeStaff') | translate"
              (change)="setActive(m, $any($event.target).checked)"
            />
          </div>
        </div>
      </section>

      <div class="rd-staff-legend">
        <p><strong>{{ 'RD.roleManager' | translate }}:</strong> {{ 'RD.roleManagerCan' | translate }}</p>
        <p><strong>{{ 'RD.roleCashier' | translate }}:</strong> {{ 'RD.roleCashierCan' | translate }}</p>
      </div>

      <!-- «سجل التعديلات» (the hub's _AuditCard), of the branch picked above or the whole restaurant -->
      <ts-card [title]="'RD.auditTitle' | translate" icon="ti ti-history">
        <ts-loading *ngIf="auditLoading && !audit.length"></ts-loading>
        <ts-error *ngIf="auditError" [error]="auditError" (retry)="loadAudit()"></ts-error>
        <p *ngIf="!auditLoading && !auditError && !audit.length" class="ts-muted">{{ 'RD.auditEmpty' | translate }}</p>
        <div class="rd-audit" *ngFor="let e of audit">
          <i
            [class]="e.byTrips ? 'ti ti-shield-check' : 'ti ti-user'"
            [style.color]="e.byTrips ? 'var(--ts-pend-ink)' : 'var(--ts-ink-muted)'"
            aria-hidden="true"
          ></i>
          <div>
            <div>{{ e.text }}</div>
            <small>{{ join(e.who, e.byTrips && !e.role ? ('RD.byTrips' | translate) : roleLabel(e.role), when(e.at)) }}</small>
          </div>
        </div>
      </ts-card>
    </div>

    <!-- A member: branch, phone, role; the courier's orders; stop or turn on the account -->
    <ts-sheet [open]="!!member" (openChange)="member = null" [title]="member?.name ?? ''" [footer]="false">
      <ng-container *ngIf="member as m">
        <ts-info [label]="'RD.branch' | translate" [value]="m.branchName" [numeric]="false"></ts-info>
        <ts-info [label]="'APP.phone' | translate"><a [href]="'tel:' + m.phone" dir="ltr">{{ m.phone }}</a></ts-info>
        <ts-info [label]="'RD.role' | translate" [value]="roleLabel(m.role)" [numeric]="false"></ts-info>
        <div class="rd-staff-sheet-actions">
          <ts-rd-row
            *ngIf="m.role === 'Courier'"
            icon="ti ti-bike"
            color="var(--ts-teal)"
            [title]="'RD.courierOrders' | translate"
            [hint]="'RD.courierOrdersHint' | translate"
            (tap)="member = null; go('courier')"
          ></ts-rd-row>
          <button
            type="button"
            class="btn ts-wide-btn"
            [class.btn-outline-danger]="m.isActive"
            [class.btn-secondary]="!m.isActive"
            [disabled]="switching.has(m.id)"
            (click)="setActive(m, !m.isActive); member = null"
          >
            <i [class]="m.isActive ? 'ti ti-ban' : 'ti ti-player-play'"></i>{{ (m.isActive ? 'RD.stopStaff' : 'RD.resumeStaff') | translate }}
          </button>
        </div>
      </ng-container>
    </ts-sheet>

    <!-- إضافة موظف -->
    <ts-sheet [open]="adding" (openChange)="adding = false" [title]="'RD.addStaff' | translate">
      <ts-field name="name" [label]="'RD.staffName' | translate" [value]="form.name" (valueChange)="form.name = $event; addError = null"></ts-field>
      <ts-field name="phone" type="tel" [label]="'APP.phone' | translate" [value]="form.phone" (valueChange)="form.phone = $event; addError = null"></ts-field>
      <div class="rd-staff-label">{{ 'RD.branch' | translate }}</div>
      <ts-chipbar [wrap]="true" [items]="pickBranchItems" [selected]="[form.branchId + '']" (tap)="form.branchId = +$event"></ts-chipbar>
      <div class="rd-staff-label">{{ 'RD.role' | translate }}</div>
      <ts-chipbar [wrap]="true" [items]="roleItems" [selected]="[form.role]" (tap)="form.role = $any($event)"></ts-chipbar>
      <div class="rd-staff-legend">
        <p><strong>{{ 'RD.roleManager' | translate }}:</strong> {{ 'RD.roleManagerCan' | translate }}</p>
        <p><strong>{{ 'RD.roleCashier' | translate }}:</strong> {{ 'RD.roleCashierCan' | translate }}</p>
      </div>
      <p *ngIf="addError" class="ts-form-error" role="alert"><i class="ti ti-alert-circle"></i>{{ addError }}</p>
      <div sheet-foot class="ts-wide-row">
        <button type="button" class="btn btn-primary" [disabled]="saving" (click)="add()">
          <i *ngIf="saving" class="pi pi-spin pi-spinner"></i><i *ngIf="!saving" class="ti ti-check"></i>{{ 'RD.addStaffSave' | translate }}
        </button>
      </div>
    </ts-sheet>

    <!-- The new account, shown once -->
    <ts-sheet [open]="!!made" (openChange)="made = null" [title]="'RD.staffAccount' | translate: { name: made?.member?.name || form.name }" [footer]="false">
      <ng-container *ngIf="made as a">
        <ts-rd-copy [value]="a.username" icon="ti ti-user"></ts-rd-copy>
        <ts-rd-copy [value]="a.password" icon="ti ti-lock"></ts-rd-copy>
        <ts-rd-note tone="pending">{{ 'RD.passwordsOnce' | translate }}</ts-rd-note>
      </ng-container>
    </ts-sheet>
  `,
  styles: [
    `
      ts-chipbar { display: block; margin-bottom: 10px; }
      .rd-staff-row { cursor: pointer; }
      .rd-staff-row:focus-visible { outline: 2px solid var(--ts-accent); outline-offset: 2px; border-radius: 8px; }
      .rd-staff-off { color: var(--ts-ink-faint); }
      .rd-staff-empty { padding: 20px; margin: 0; text-align: center; }
      .rd-staff-spin { padding: 4px 10px; color: var(--ts-ink-muted); }
      .form-switch .form-check-input { width: 2.6em; height: 1.4em; cursor: pointer; }
      .rd-staff-legend { margin: 8px 0 12px; font-size: 12px; color: var(--ts-ink-muted); }
      .rd-staff-legend p { margin: 0 0 4px; }
      .rd-staff-label { font-size: 13px; font-weight: 600; color: var(--ts-ink-muted); margin: 6px 0; }
      .rd-staff-sheet-actions { margin-top: 12px; display: grid; gap: 10px; }
      ts-rd-copy { display: block; margin-bottom: 8px; }
      .rd-audit { display: flex; align-items: flex-start; gap: 8px; padding-top: 8px; }
      .rd-audit > i { font-size: 18px; margin-top: 2px; }
      .rd-audit small { color: var(--ts-ink-faint); font-size: 12px; }
    `
  ]
})
export class RdStaffComponent extends RdScreen implements OnInit {
  staff: StaffMember[] = [];
  branches: Branch[] = [];
  audit: AuditEntry[] = [];
  loading = true;
  error: unknown = null;
  auditLoading = true;
  auditError: unknown = null;
  /** '' = every branch; else a branch id. */
  branchFilter = '';
  readonly switching = new Set<number>();

  branchItems: ChipItem[] = [];
  pickBranchItems: ChipItem[] = [];
  /** 10 Dec 2026: no new courier accounts (the branch sends the order out); older ones keep their role. */
  readonly roleItems: ChipItem[] = STAFF_ROLES.filter((r) => r !== 'Courier').map((r) => ({ key: r, label: staffRoleLabel(this.text, r) }));

  member: StaffMember | null = null;
  adding = false;
  saving = false;
  addError: string | null = null;
  form: { name: string; phone: string; branchId: number; role: StaffRole } = { name: '', phone: '', branchId: 0, role: 'Cashier' };
  made: NewStaff | null = null;

  ngOnInit(): void {
    this.setBranches([]);
    this.load();
    this.loadAudit();
    this.subs.add(
      this.api.branches(this.rid).subscribe({
        next: (list) => this.setBranches(list),
        error: () => this.setBranches([])
      })
    );
  }

  private setBranches(list: Branch[]): void {
    this.branches = list;
    this.branchItems = [{ key: '', label: this.text.tr('RD.allBranches') }, ...list.map((b) => ({ key: String(b.id), label: b.area || b.name }))];
    this.pickBranchItems = list.map((b) => ({ key: String(b.id), label: b.name }));
  }

  load(): void {
    this.loading = true;
    this.error = null;
    this.subs.add(
      this.api.staff(this.rid).subscribe({
        next: (list) => {
          this.loading = false;
          this.staff = list;
        },
        error: (e) => {
          this.loading = false;
          this.error = e;
        }
      })
    );
  }

  loadAudit(): void {
    this.auditLoading = true;
    this.auditError = null;
    const branch = this.branchFilter ? +this.branchFilter : null;
    this.subs.add(
      this.api.audit(this.rid, branch).subscribe({
        next: (list) => {
          if ((this.branchFilter ? +this.branchFilter : null) !== branch) return;
          this.auditLoading = false;
          this.audit = list;
        },
        error: (e) => {
          this.auditLoading = false;
          this.auditError = e;
        }
      })
    );
  }

  get shown(): StaffMember[] {
    return this.branchFilter ? this.staff.filter((m) => String(m.branchId) === this.branchFilter) : this.staff;
  }

  filter(key: string): void {
    if (key === this.branchFilter) return;
    this.branchFilter = key;
    this.loadAudit();
  }

  roleLabel(r: StaffRole | string): string {
    return staffRoleLabel(this.text, r);
  }

  roleTone(r: StaffRole): Tone {
    return ROLE_TONE[r] ?? 'neutral';
  }

  /** «من 14 دقيقة» today, else the date and time. */
  when(at: string | null): string {
    const d = parseDate(at);
    if (!d) return '';
    return d.toDateString() === new Date().toDateString() ? this.ago(at) : fmtDateTime(d, this.text.arabic);
  }

  setActive(m: StaffMember, isActive: boolean): void {
    if (this.switching.has(m.id)) return;
    this.switching.add(m.id);
    this.subs.add(
      this.api.setStaffActive(this.rid, m.id, isActive).subscribe({
        next: () => {
          this.switching.delete(m.id);
          m.isActive = isActive;
          this.text.showDone(this.text.tr(isActive ? 'RD.staffResumed' : 'RD.staffStopped'));
          this.load();
          this.loadAudit();
        },
        error: (e) => {
          this.switching.delete(m.id);
          this.text.showError(e);
        }
      })
    );
  }

  openAdd(): void {
    if (!this.branches.length) {
      this.text.showError(this.text.tr('RD.noBranchesYet'));
      return;
    }
    const branchId = this.branchFilter ? +this.branchFilter : this.branches[0].id;
    this.form = { name: '', phone: '', branchId, role: 'Cashier' };
    this.addError = null;
    this.adding = true;
  }

  add(): void {
    const f = this.form;
    if (f.name.trim().length < 2 || latinDigits(f.phone).replace(/[^0-9]/g, '').length < 8) {
      this.addError = this.text.tr('RD.errStaff');
      return;
    }
    this.saving = true;
    this.subs.add(
      this.api.addStaff(this.rid, { name: f.name, phone: f.phone, branchId: f.branchId, role: f.role }).subscribe({
        next: (made) => {
          this.saving = false;
          this.adding = false;
          this.made = made;
          this.load();
          this.loadAudit();
        },
        error: (e) => {
          this.saving = false;
          this.text.showError(e);
        }
      })
    );
  }
}
