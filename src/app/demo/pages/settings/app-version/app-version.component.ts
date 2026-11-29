import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import { InputSwitchModule } from 'primeng/inputswitch';
import { ToastrService } from 'ngx-toastr';
import { SubHeaderComponent } from 'src/app/shared/components/sub-header/sub-header.component';
import { AppVersionService, AppVersionSettings, SaveAppVersionRequest } from 'src/app/shared/services/app-version.service';
import { ConfigureService } from 'src/app/theme/shared/services/configure.service';

// The customer app's force update and maintenance switches (29 Nov 2026). They are published to Firebase Remote
// Config, which every installed app reads on start (at most an hour later): an app whose build number is below the
// minimum shows the update screen; maintenance on shows the maintenance screen to everyone on that platform.
export const APP_VERSION_EDIT_PERMISSION = 'Permissions.AppVersion.Edit';
export const MAX_BUILD = 1_000_000;

export interface AppVersionChange {
  label: string;
  from: string;
  to: string;
  /** What this does to the people using the app, shown before publishing. */
  effect: string;
}

@Component({
  selector: 'app-app-version',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, InputSwitchModule, SubHeaderComponent],
  templateUrl: './app-version.component.html',
  styleUrl: './app-version.component.scss'
})
export class AppVersionComponent implements OnInit {
  loading = false;
  saving = false;
  loadError: string | null = null;
  canEdit = false;
  confirming = false;

  /** What Firebase has now. */
  current: AppVersionSettings | null = null;

  // The form
  minIosBuild: number | null = null;
  minAndroidBuild: number | null = null;
  iosMaintenance = false;
  androidMaintenance = false;

  constructor(
    private appVersionService: AppVersionService,
    private configService: ConfigureService,
    private toaster: ToastrService
  ) {}

  ngOnInit(): void {
    this.canEdit = (this.configService.userPermissions() || []).includes(APP_VERSION_EDIT_PERMISSION);
    this.load();
  }

  load(): void {
    this.loading = true;
    this.loadError = null;
    this.confirming = false;
    this.appVersionService.get().subscribe({
      next: (settings) => {
        this.apply(settings);
        this.loading = false;
      },
      error: (err) => {
        this.loadError = AppVersionService.errorMessage(err);
        this.loading = false;
      }
    });
  }

  private apply(settings: AppVersionSettings): void {
    this.current = settings;
    this.minIosBuild = settings.minIosBuild;
    this.minAndroidBuild = settings.minAndroidBuild;
    this.iosMaintenance = settings.iosMaintenance;
    this.androidMaintenance = settings.androidMaintenance;
  }

  static validBuild(value: number | null): boolean {
    return value !== null && Number.isInteger(value) && value >= 1 && value <= MAX_BUILD;
  }

  get iosInvalid(): boolean {
    return this.minIosBuild !== this.current?.minIosBuild && !AppVersionComponent.validBuild(this.minIosBuild);
  }

  get androidInvalid(): boolean {
    return this.minAndroidBuild !== this.current?.minAndroidBuild && !AppVersionComponent.validBuild(this.minAndroidBuild);
  }

  /** Only what differs from Firebase is sent. */
  get request(): SaveAppVersionRequest {
    const c = this.current;
    const request: SaveAppVersionRequest = {};
    if (!c) return request;
    if (this.minIosBuild !== c.minIosBuild && this.minIosBuild !== null) request.minIosBuild = this.minIosBuild;
    if (this.minAndroidBuild !== c.minAndroidBuild && this.minAndroidBuild !== null) request.minAndroidBuild = this.minAndroidBuild;
    if (this.iosMaintenance !== c.iosMaintenance) request.iosMaintenance = this.iosMaintenance;
    if (this.androidMaintenance !== c.androidMaintenance) request.androidMaintenance = this.androidMaintenance;
    return request;
  }

  get changes(): AppVersionChange[] {
    const c = this.current;
    if (!c) return [];
    const r = this.request;
    const list: AppVersionChange[] = [];
    const build = (v: number | null) => (v === null ? 'مش متحدد' : String(v));
    const onOff = (v: boolean) => (v ? 'شغالة' : 'مقفولة');
    if (r.minIosBuild !== undefined)
      list.push({
        label: 'أقل بيلد للآيفون',
        from: build(c.minIosBuild),
        to: build(r.minIosBuild),
        effect: `أي آيفون عليه بيلد أقل من ${r.minIosBuild} هيتقفل عليه التطبيق لحد ما يحدّث من الـ App Store.`
      });
    if (r.minAndroidBuild !== undefined)
      list.push({
        label: 'أقل بيلد للأندرويد',
        from: build(c.minAndroidBuild),
        to: build(r.minAndroidBuild),
        effect: `أي أندرويد عليه بيلد أقل من ${r.minAndroidBuild} هيتقفل عليه التطبيق لحد ما يحدّث من Google Play.`
      });
    if (r.iosMaintenance !== undefined)
      list.push({
        label: 'صيانة الآيفون',
        from: onOff(c.iosMaintenance),
        to: onOff(r.iosMaintenance),
        effect: r.iosMaintenance ? 'كل مستخدمين الآيفون هيشوفوا شاشة الصيانة ومش هيقدروا يستخدموا التطبيق.' : 'التطبيق هيرجع يشتغل عادي على الآيفون.'
      });
    if (r.androidMaintenance !== undefined)
      list.push({
        label: 'صيانة الأندرويد',
        from: onOff(c.androidMaintenance),
        to: onOff(r.androidMaintenance),
        effect: r.androidMaintenance
          ? 'كل مستخدمين الأندرويد هيشوفوا شاشة الصيانة ومش هيقدروا يستخدموا التطبيق.'
          : 'التطبيق هيرجع يشتغل عادي على الأندرويد.'
      });
    return list;
  }

  get canSave(): boolean {
    return this.canEdit && !!this.current && !this.saving && !this.iosInvalid && !this.androidInvalid && this.changes.length > 0;
  }

  /** First step: show what will change and what it does; nothing is sent yet. */
  review(): void {
    if (this.canSave) this.confirming = true;
  }

  cancel(): void {
    this.confirming = false;
    if (this.current) this.apply(this.current);
  }

  publish(): void {
    if (!this.canSave) return;
    this.saving = true;
    this.appVersionService.save(this.request).subscribe({
      next: (result) => {
        this.apply(result.settings);
        this.saving = false;
        this.confirming = false;
        this.toaster.success(result.message || 'اتحفظ', 'تم');
      },
      error: (err) => {
        this.saving = false;
        this.toaster.error(AppVersionService.errorMessage(err), 'ماتحفظش');
      }
    });
  }
}
