import { TranslateLoader } from '@ngx-translate/core';
import { Observable, defer, from, map } from 'rxjs';

type Texts = Record<string, unknown>;

const FILES: Record<string, () => Promise<{ default: unknown }>> = {
  ar: () => import('src/assets/i18n/ar.json'),
  en: () => import('src/assets/i18n/en.json')
};

/**
 * The texts of a language as one of the build's own script files (28 Dec 2026). The .json files were fetched again on
 * every start, 328 KB each time: IIS doesn't compress json. A script file is compressed (about 70 KB) and, as its name
 * changes with its content, the browser keeps it until the texts change.
 */
export class BuiltInTextsLoader implements TranslateLoader {
  getTranslation(lang: string): Observable<Texts> {
    const file = FILES[lang] ?? FILES[lang.slice(0, 2)] ?? FILES['ar'];
    return defer(() => from(file())).pipe(map((m) => m.default as Texts));
  }
}
