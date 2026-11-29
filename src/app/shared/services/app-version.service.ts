import { Injectable } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { ApiCallerService } from 'src/app/theme/shared/services/api-caller.service';
import { APIs } from '../model/helpers';

// The customer app's force update and maintenance switches (api/staff/app-version, 29 Nov 2026).
// They live in Firebase Remote Config, which every installed app reads on start.

export interface AppVersionSettings {
  /** Lowest iOS build number allowed in (min_ios_supported_version); null when not set in Firebase. */
  minIosBuild: number | null;
  /** Lowest Android version code allowed in (min_supported_version); null when not set in Firebase. */
  minAndroidBuild: number | null;
  iosMaintenance: boolean;
  androidMaintenance: boolean;
  /** Parameters that also have conditional values in Firebase: the app may get those instead. */
  conditionalKeys: string[];
  version: string | null;
  updatedAt: string | null;
  updatedBy: string | null;
  description: string | null;
}

/** What to change; a missing field is left as it is. */
export interface SaveAppVersionRequest {
  minIosBuild?: number;
  minAndroidBuild?: number;
  iosMaintenance?: boolean;
  androidMaintenance?: boolean;
}

export interface AppVersionSaveResult {
  settings: AppVersionSettings;
  message: string | null;
}

@Injectable({
  providedIn: 'root'
})
export class AppVersionService {
  endPoints = APIs.AppVersion;

  constructor(private _apiCaller: ApiCallerService) {}

  get(): Observable<AppVersionSettings> {
    return this._apiCaller.get(this.endPoints.get).pipe(map((res: any) => res?.data as AppVersionSettings));
  }

  save(request: SaveAppVersionRequest): Observable<AppVersionSaveResult> {
    return this._apiCaller
      .put(this.endPoints.save, request)
      .pipe(map((res: any) => ({ settings: res?.data as AppVersionSettings, message: res?.message ?? null })));
  }

  /** The server's Arabic message ({ message, errorCode }), or a general one. */
  static errorMessage(err: HttpErrorResponse | any): string {
    const body = err?.error ?? {};
    if (err?.status === 403) return body.message || 'مالكش صلاحية على الصفحة دي';
    return body.message || body.Message || 'حصلت مشكلة؛ جرّب تاني بعد شوية';
  }
}
