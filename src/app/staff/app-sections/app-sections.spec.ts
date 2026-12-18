import { TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { of } from 'rxjs';
import { StaffDialogs } from '../ui/dialogs';
import { StaffSession } from '../core/session';
import { AppSectionKey, AppSectionState, AppSectionsApi, AppSectionsComponent } from './app-sections.component';

/** 18 Dec 2026: «أقسام الأبلكيشن», one switch per section; turning one off asks first, turning it on doesn't. */
describe('app sections page', () => {
  let state: Record<AppSectionKey, boolean>;
  let sent: { key: AppSectionKey; on: boolean }[];
  let asked: any;
  let answer: boolean;
  let permissions: string[];

  beforeEach(() => {
    state = { trips: true, outings: true, hajj: false, restaurants: true };
    sent = [];
    asked = null;
    answer = true;
    permissions = ['Permissions.AppVersion.View', 'Permissions.AppVersion.Edit'];
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: ToastrService, useValue: { error: () => undefined, success: () => undefined } },
        { provide: StaffSession, useValue: { can: (p: string) => permissions.includes(p) } },
        { provide: StaffDialogs, useValue: { confirm: (o: any) => { asked = o; return Promise.resolve(answer); } } },
        {
          provide: AppSectionsApi,
          useValue: {
            list: () => of((Object.keys(state) as AppSectionKey[]).map((key): AppSectionState => ({ key, name: key, on: state[key], changedAt: null, changedByName: null }))),
            set: (key: AppSectionKey, on: boolean) => { sent.push({ key, on }); state[key] = on; return of(null); }
          }
        }
      ]
    });
  });

  const make = async () => {
    const c = TestBed.runInInjectionContext(() => new AppSectionsComponent());
    await c.load();
    return c;
  };
  const input = (checked: boolean) => ({ checked }) as HTMLInputElement;
  const of_ = (c: AppSectionsComponent, key: AppSectionKey) => c.sections!.find((s) => s.key === key)!;

  it('lists the four sections in the app order', async () => {
    const c = await make();
    expect(c.sections!.map((s) => s.key)).toEqual(['trips', 'outings', 'hajj', 'restaurants']);
    expect(of_(c, 'hajj').on).toBeFalse();
  });

  it('asks before turning a section off; no sends nothing and puts the switch back', async () => {
    const c = await make();
    answer = false;
    const box = input(false);
    await c.toggle(of_(c, 'outings'), box);
    expect(asked).not.toBeNull();
    expect(asked.danger).toBeTrue();
    expect(sent).toEqual([]);
    expect(box.checked).toBeTrue();

    answer = true;
    await c.toggle(of_(c, 'outings'), input(false));
    expect(sent).toEqual([{ key: 'outings', on: false }]);
    expect(of_(c, 'outings').on).toBeFalse();
  });

  it('turns a section back on without asking', async () => {
    const c = await make();
    await c.toggle(of_(c, 'hajj'), input(true));
    expect(asked).toBeNull();
    expect(sent).toEqual([{ key: 'hajj', on: true }]);
  });

  it('only admins with the edit permission can switch', async () => {
    permissions = ['Permissions.AppVersion.View'];
    const c = await make();
    expect(c.canEdit).toBeFalse();
  });
});
