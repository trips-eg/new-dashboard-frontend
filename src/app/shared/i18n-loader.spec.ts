import { firstValueFrom } from 'rxjs';
import ar from 'src/assets/i18n/ar.json';
import en from 'src/assets/i18n/en.json';
import config from '../../../ngsw-config.json';
import { MarketCurrencyLoader } from '../staff/core/market-currency';
import { BuiltInTextsLoader } from './i18n-loader';

describe('the texts come from the build, without a request of their own (28 Dec 2026)', () => {
  const loader = new BuiltInTextsLoader();

  it('gives every text of both languages', async () => {
    expect(await firstValueFrom(loader.getTranslation('ar'))).toEqual(ar as any);
    expect(await firstValueFrom(loader.getTranslation('en'))).toEqual(en as any);
    expect(await firstValueFrom(loader.getTranslation('en-US'))).toEqual(en as any);
  });

  it('an unknown language reads in Arabic, the app\'s own', async () => {
    expect(await firstValueFrom(loader.getTranslation(''))).toEqual(ar as any);
  });

  it('the Saudi market still reads in riyals, and leaves the built-in texts as they are', async () => {
    const texts = await firstValueFrom(new MarketCurrencyLoader(loader, () => 'SA').getTranslation('ar'));
    expect(JSON.stringify((texts as any).APP)).not.toContain('ج.م');
    expect(JSON.stringify(await firstValueFrom(loader.getTranslation('ar')))).toContain('ج.م');
  });
});

describe('the browser keeps a screen when it is opened, not all of them after every release (28 Dec 2026)', () => {
  it('only the start files are fetched ahead', () => {
    const ahead = config.assetGroups.filter((g) => g.installMode !== 'lazy').flatMap((g) => g.resources.files);
    expect(ahead).toContain('/main.*.js');
    expect(ahead).toContain('/*.css');
    expect(ahead).not.toContain('/*.js');
    expect(config.assetGroups.find((g) => g.resources.files.includes('/*.js'))?.installMode).toBe('lazy');
  });
});
