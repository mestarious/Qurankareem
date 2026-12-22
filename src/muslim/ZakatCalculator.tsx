import React, { useState } from 'react';
import type { AppState } from '../types';

interface Props {
  state: AppState;
  onChangeState: (u: Partial<AppState>) => void;
  lang: 'en' | 'ar';
}

const GREEN = 'rgb(var(--acc))';
const GOLD = 'rgb(var(--gold))';

// Nisab thresholds (approximate, updated periodically)
// Gold nisab: 85g × ~$62/g ≈ $5,270 USD (user should verify with current price)
// Silver nisab: 595g × ~$0.80/g ≈ $476 USD
// The Hanafi school uses silver nisab (lower, more inclusive)
// The majority use gold nisab

interface Field {
  key: string;
  en: string;
  ar: string;
  hint: string;
  hintAr: string;
}

const FIELDS: Field[] = [
  { key: 'cash',        en: 'Cash & bank savings',     ar: 'النقود والمدخرات',        hint: 'All cash on hand + bank balances', hintAr: 'كل النقد لديك وأرصدة البنوك' },
  { key: 'gold',        en: 'Gold & silver (value)',    ar: 'قيمة الذهب والفضة',       hint: 'Market value of all gold & silver you own', hintAr: 'القيمة السوقية لكل ما تملكه من ذهب وفضة' },
  { key: 'investments', en: 'Investments & stocks',     ar: 'الاستثمارات والأسهم',      hint: 'Current market value of shares, funds, etc.', hintAr: 'القيمة السوقية الحالية للأسهم والصناديق وغيرها' },
  { key: 'rental',      en: 'Rental income (held)',     ar: 'إيرادات الإيجار المتراكمة', hint: 'Collected rent not yet spent', hintAr: 'إيجارات محصّلة لم تُنفق بعد' },
  { key: 'trade',       en: 'Trade goods (value)',      ar: 'قيمة بضائع التجارة',       hint: 'Stock-in-trade at current market value', hintAr: 'البضائع بقيمتها السوقية الحالية' },
  { key: 'debts_owed',  en: 'Money owed TO you',        ar: 'الديون المستحقة لك',       hint: 'Loans you expect to be repaid', hintAr: 'قروض تتوقع سدادها لك' },
];

const DEBTS_FIELD: Field = {
  key: 'debts_pay', en: 'Debts you OWE (deduct)', ar: 'الديون التي عليك (تُخصم)', hint: 'Immediate debts due within the year', hintAr: 'ديون حالّة مستحقة خلال السنة',
};

export const ZakatCalculator: React.FC<Props> = ({ lang }) => {
  const A = (ar: string, en: string) => lang === 'ar' ? ar : en;
  const [nisabMode, setNisabMode] = useState<'gold' | 'silver'>('gold');
  const [nisabValue, setNisabValue] = useState('5270');
  const [values, setValues] = useState<Record<string, string>>({});
  const [debtsPay, setDebtsPay] = useState('');
  const [calculated, setCalculated] = useState(false);

  const parse = (v: string) => parseFloat(v.replace(/,/g, '')) || 0;

  const totalAssets = FIELDS.reduce((sum, f) => sum + parse(values[f.key] || ''), 0);
  const totalDebts  = parse(debtsPay);
  const netWealth   = Math.max(0, totalAssets - totalDebts);
  const nisab       = parse(nisabValue);
  const zakatDue    = netWealth >= nisab ? netWealth * 0.025 : 0;

  const calculate = () => setCalculated(true);
  const reset = () => { setValues({}); setDebtsPay(''); setCalculated(false); };

  return (
    <div style={{ padding: '12px 14px 40px', overflowY: 'auto', height: '100%', boxSizing: 'border-box' }}>

      {/* Header */}
      <div style={{ background: `linear-gradient(135deg, ${GREEN}, rgb(var(--acc-d)))`, borderRadius: 20, padding: '16px 20px', color: '#fff', marginBottom: 16 }}>
        <div style={{ fontSize: 12, fontWeight: 700, opacity: .85, letterSpacing: 1, textTransform: 'uppercase' }}>
          {A('حاسبة الزكاة', 'Zakat Calculator')}
        </div>
        <div style={{ fontSize: 22, fontWeight: 900, marginTop: 4 }}>
          {A('احسب زكاتك بدقة', 'Calculate your Zakat')}
        </div>
        <div style={{ fontSize: 12, opacity: .8, marginTop: 4, lineHeight: 1.5 }}>
          {A('الزكاة 2.5٪ من صافي الثروة التي بلغت النصاب وحال عليها الحول', 'Zakat is 2.5% of net wealth that meets nisab and has been held for one lunar year')}
        </div>
      </div>

      {/* Nisab mode */}
      <div style={{ background: 'rgb(var(--card))', border: '1px solid rgba(var(--fg),0.08)', borderRadius: 16, padding: '14px 16px', marginBottom: 14 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: 'rgba(var(--fg),0.6)', textTransform: 'uppercase', marginBottom: 10 }}>
          {A('أساس النصاب', 'Nisab Basis')}
        </div>
        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
          {(['gold', 'silver'] as const).map(mode => (
            <button key={mode} onClick={() => { setNisabMode(mode); setNisabValue(mode === 'gold' ? '5270' : '476'); setCalculated(false); }}
              style={{ flex: 1, padding: '9px 0', borderRadius: 12, border: `1px solid ${nisabMode === mode ? GREEN : 'rgba(var(--fg),0.1)'}`,
                background: nisabMode === mode ? `rgba(var(--acc),0.13)` : 'transparent', color: nisabMode === mode ? 'rgb(var(--fg))' : 'rgba(var(--fg),.6)',
                fontWeight: 800, fontSize: 13, cursor: 'pointer' }}>
              {mode === 'gold' ? A('الذهب (85g)', 'Gold (85g)') : A('الفضة (595g)', 'Silver (595g)')}
            </button>
          ))}
        </div>
        <div style={{ fontSize: 12, color: 'rgba(var(--fg),0.6)', lineHeight: 1.5, marginBottom: 10 }}>
          {nisabMode === 'gold'
            ? A('معظم العلماء يستخدمون نصاب الذهب — أدخل قيمة 85g من الذهب بعملتك', 'Most scholars use the gold nisab — enter the value of 85g gold in your currency')
            : A('الأحناف يستخدمون نصاب الفضة — أدخل قيمة 595g من الفضة بعملتك', 'Hanafi school uses the silver nisab — enter the value of 595g silver in your currency')}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ flex: 1, fontSize: 12, color: 'rgba(var(--fg),0.6)', fontWeight: 600 }}>
            {A('قيمة النصاب:', 'Nisab value:')}
          </div>
          <input
            value={nisabValue}
            onChange={e => { setNisabValue(e.target.value); setCalculated(false); }}
            placeholder="0"
            inputMode="decimal"
            style={{ width: 120, background: 'rgba(var(--fg),0.06)', color: 'rgb(var(--fg))', border: '1px solid rgba(var(--fg),0.12)', borderRadius: 10, padding: '8px 12px', fontSize: 14, fontWeight: 700, textAlign: 'right' }}
          />
        </div>
      </div>

      {/* Asset fields */}
      <div style={{ fontSize: 12, fontWeight: 700, color: 'rgba(var(--fg),0.6)', textTransform: 'uppercase', marginBottom: 10 }}>
        {A('أصولك (بعملتك)', 'Your Assets (in your currency)')}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
        {FIELDS.map(f => (
          <div key={f.key} style={{ background: 'rgb(var(--card))', border: '1px solid rgba(var(--fg),0.07)', borderRadius: 14, padding: '12px 14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: 'rgb(var(--fg))' }}>{A(f.ar, f.en)}</div>
                <div style={{ fontSize: 12, color: 'rgba(var(--fg),0.6)', marginTop: 2 }}>{lang === 'ar' ? f.hintAr : f.hint}</div>
              </div>
              <input
                value={values[f.key] || ''}
                onChange={e => { setValues({ ...values, [f.key]: e.target.value }); setCalculated(false); }}
                placeholder="0"
                inputMode="decimal"
                style={{ width: 110, background: 'rgba(var(--fg),0.06)', color: 'rgb(var(--fg))', border: '1px solid rgba(var(--fg),0.12)', borderRadius: 10, padding: '8px 10px', fontSize: 14, fontWeight: 700, textAlign: 'right' }}
              />
            </div>
          </div>
        ))}

        {/* Debts to deduct */}
        <div style={{ background: 'rgba(var(--bad),0.06)', border: '1px solid rgba(var(--bad),0.20)', borderRadius: 14, padding: '12px 14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: 'rgba(var(--bad),0.9)' }}>{A(DEBTS_FIELD.ar, DEBTS_FIELD.en)}</div>
              <div style={{ fontSize: 12, color: 'rgba(var(--fg),0.6)', marginTop: 2 }}>{lang === 'ar' ? DEBTS_FIELD.hintAr : DEBTS_FIELD.hint}</div>
            </div>
            <input
              value={debtsPay}
              onChange={e => { setDebtsPay(e.target.value); setCalculated(false); }}
              placeholder="0"
              inputMode="decimal"
              style={{ width: 110, background: 'rgba(var(--bad),0.08)', color: 'rgb(var(--fg))', border: '1px solid rgba(var(--bad),0.25)', borderRadius: 10, padding: '8px 10px', fontSize: 14, fontWeight: 700, textAlign: 'right' }}
            />
          </div>
        </div>
      </div>

      {/* Calculate button */}
      <button onClick={calculate}
        style={{ width: '100%', background: `linear-gradient(135deg, ${GREEN}, rgb(var(--acc-d)))`, color: '#fff', border: 'none', borderRadius: 14, padding: '14px 0', fontSize: 15, fontWeight: 900, cursor: 'pointer', marginBottom: 16 }}>
        {A('احسب الزكاة', 'Calculate Zakat')}
      </button>

      {/* Results */}
      {calculated && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <ResultRow label={A('إجمالي الأصول', 'Total Assets')} value={totalAssets} color="rgba(var(--fg),0.8)" />
          <ResultRow label={A('الديون المخصومة', 'Debts Deducted')} value={-totalDebts} color="rgba(var(--bad),0.8)" />
          <div style={{ height: 1, background: 'rgba(var(--fg),0.1)', margin: '4px 0' }} />
          <ResultRow label={A('صافي الثروة الخاضعة', 'Net Zakatable Wealth')} value={netWealth} color="rgb(var(--fg))" bold />
          <ResultRow label={A('النصاب', 'Nisab Threshold')} value={nisab} color={GOLD} />

          <div style={{
            background: zakatDue > 0 ? `rgba(var(--acc),0.08)` : 'rgb(var(--card))',
            border: `1px solid ${zakatDue > 0 ? 'rgba(var(--acc),0.31)' : 'rgba(var(--fg),0.1)'}`,
            borderRadius: 18, padding: '18px 20px', marginTop: 4,
          }}>
            {zakatDue > 0 ? (
              <>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'rgb(var(--acc2))', textTransform: 'uppercase', letterSpacing: 1 }}>
                  {A('الزكاة الواجبة (2.5٪)', 'Zakat Due (2.5%)')}
                </div>
                <div style={{ fontSize: 34, fontWeight: 900, color: 'rgb(var(--fg))', marginTop: 4 }}>
                  {zakatDue.toLocaleString(undefined, { maximumFractionDigits: 2, minimumFractionDigits: 2 })}
                </div>
                <div style={{ fontSize: 12, color: 'rgba(var(--fg),0.6)', marginTop: 6, lineHeight: 1.5 }}>
                  {A('ثروتك بلغت النصاب — زكِّ نفسك طلباً لرضا الله', 'Your wealth meets nisab — pay Zakat to purify it for Allah\'s sake')}
                </div>
              </>
            ) : (
              <>
                <div style={{ fontSize: 14, fontWeight: 900, color: 'rgba(var(--fg),0.7)' }}>
                  {A('لا تجب عليك الزكاة', 'No Zakat Due')}
                </div>
                <div style={{ fontSize: 12, color: 'rgba(var(--fg),0.6)', marginTop: 6, lineHeight: 1.5 }}>
                  {A('صافي ثروتك أقل من النصاب', 'Your net wealth is below the nisab threshold')}
                </div>
              </>
            )}
          </div>

          <div style={{ background: 'rgb(var(--card))', border: '1px solid rgba(var(--fg),0.07)', borderRadius: 14, padding: '12px 14px', fontSize: 12, color: 'rgba(var(--fg),0.6)', lineHeight: 1.6 }}>
            ⚠️ {A('هذه الحاسبة للتوجيه فقط — استشر عالماً لتأكيد زكاتك', 'This calculator is a guide only — consult a scholar to confirm your Zakat')}
          </div>

          <button onClick={reset}
            style={{ background: 'transparent', border: '1px solid rgba(var(--fg),0.12)', borderRadius: 12, color: 'rgba(var(--fg),0.6)', padding: '10px 0', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
            {A('إعادة الحساب', 'Reset')}
          </button>
        </div>
      )}
    </div>
  );
};

const ResultRow: React.FC<{ label: string; value: number; color: string; bold?: boolean }> = ({ label, value, color, bold }) => (
  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 4px', borderBottom: '1px solid rgba(var(--fg),0.06)' }}>
    <span style={{ fontSize: 13, color: 'rgba(var(--fg),0.6)', fontWeight: bold ? 700 : 600 }}>{label}</span>
    <span style={{ fontSize: 14, color, fontWeight: bold ? 900 : 700 }}>
      {value.toLocaleString(undefined, { maximumFractionDigits: 2 })}
    </span>
  </div>
);
