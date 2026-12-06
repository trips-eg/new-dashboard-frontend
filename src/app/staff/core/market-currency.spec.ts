import { of } from 'rxjs';
import { MarketCurrencyLoader, inMarketCurrency } from './market-currency';

/** 6 Dec 2026, the owner: every screen of the Saudi market in riyals. */
describe('texts in the market currency', () => {
  const ar = {
    APP: { egp: 'ج.م', payAmount: 'ادفع {{n}} ج.م', amount: 'المبلغ' },
    STAFF_UI: { REVENUE_PERIOD: 'الإيراد (ج.م)' },
    CustomerAnalyticsUI: { financeScope: 'المبالغ بالجنيه المصري.' },
    'Amount (EGP)': 'المبلغ (جنيه مصري)',
    SUB: { egpSymbol: 'ج.م', perMonth: 'حوالي {{n}} ج.م في الشهر' },
    LAUNCH: { rateMarket: 'سعر السوق {{rate}} ج.م' }
  };

  it('keeps Egypt as it is', () => {
    expect(inMarketCurrency(ar, 'EG', 'ar')).toBe(ar);
  });

  it('says riyals in Saudi Arabia, except where the money really is pounds', () => {
    const sa = inMarketCurrency(ar, 'SA', 'ar') as any;
    expect(sa.APP.egp).toBe('ر.س');
    expect(sa.APP.payAmount).toBe('ادفع {{n}} ر.س');
    expect(sa.APP.amount).toBe('المبلغ');
    expect(sa.STAFF_UI.REVENUE_PERIOD).toBe('الإيراد (ر.س)');
    expect(sa.CustomerAnalyticsUI.financeScope).toBe('المبالغ بالريال السعودي.');
    expect(sa['Amount (EGP)']).toBe('المبلغ (ريال سعودي)');
    expect(sa.SUB.perMonth).toBe('حوالي {{n}} ج.م في الشهر');
    expect(sa.LAUNCH.rateMarket).toBe('سعر السوق {{rate}} ج.م');
    expect(ar.APP.egp).toBe('ج.م');
  });

  it('says SAR in English', () => {
    const sa = inMarketCurrency({ APP: { egp: 'EGP', avg: 'Average booking {{n}} EGP', egpt: 'EGPT' }, SUB: { egpSymbol: 'EGP' } }, 'SA', 'en') as any;
    expect(sa.APP.egp).toBe('SAR');
    expect(sa.APP.avg).toBe('Average booking {{n}} SAR');
    expect(sa.APP.egpt).toBe('EGPT');
    expect(sa.SUB.egpSymbol).toBe('EGP');
  });

  it('the loader reads the open market', (done) => {
    const loader = new MarketCurrencyLoader({ getTranslation: () => of(ar) } as any, () => 'SA');
    loader.getTranslation('ar').subscribe((t) => {
      expect(t.APP.egp).toBe('ر.س');
      done();
    });
  });
});
