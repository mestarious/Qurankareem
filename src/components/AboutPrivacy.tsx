// About, privacy and credits — opened from Settings. The full privacy policy
// lives in docs/privacy-policy.md; once it is published, put its web address in
// PRIVACY_POLICY_URL so this page links to it (Google Play needs a public URL).
import { arHelper } from '../i18n';
import { MINT } from './PrayerHome';

export const PRIVACY_POLICY_URL: string = '';

const card = 'p-4 rounded-2xl border border-white/10 text-[13px] leading-relaxed text-white/75';
const head = 'text-[12px] font-bold tracking-widest text-white/35 uppercase mb-2';

export function AboutPrivacy({ lang }: { lang: string }) {
  const A = arHelper(lang as any);
  const ar = lang === 'ar';
  return (
    <div className="flex flex-col gap-5 px-4 pb-16" style={{ paddingTop: 16 }} dir={ar ? 'rtl' : 'ltr'}>
      <div>
        <div className={head}>{A('الخصوصية', 'Privacy')}</div>
        <div className={card} style={{ background: 'rgba(40,62,100,0.45)' }}>
          <p>{A('لا حسابات ولا إعلانات ولا تتبّع. إعداداتك وعلاماتك وسجلّك تبقى على هاتفك.',
            'No accounts, no ads, no tracking. Your settings, bookmarks and logs stay on your phone.')}</p>
          <p className="mt-2">{A('يُستخدم موقعك لحساب مواقيت الصلاة والقبلة على الهاتف. لعرض اسم مدينتك تُرسل الإحداثيات التقريبية إلى BigDataCloud، وإذا بحثت عن مدينة يُرسل اسمها إلى Open-Meteo.',
            'Your location is used on the phone to work out prayer times and the Qibla. To show your city name, approximate coordinates are sent to BigDataCloud; a city you search for is sent to Open-Meteo.')}</p>
          <p className="mt-2">{A('التلاوات والتفاسير وصفحات المصحف تُحمَّل من الخوادم التي تستضيفها (EveryAyah وMP3Quran وjsDelivr).',
            'Recitations, tafsir and mushaf pages are downloaded from the services that host them (EveryAyah, MP3Quran, jsDelivr).')}</p>
          {PRIVACY_POLICY_URL && (
            <a href={PRIVACY_POLICY_URL} target="_blank" rel="noreferrer" className="block mt-3 font-black" style={{ color: MINT }}>
              {A('سياسة الخصوصية الكاملة ›', 'Full privacy policy ›')}
            </a>
          )}
        </div>
      </div>

      <div>
        <div className={head}>{A('المصادر والشكر', 'Credits')}</div>
        <div className={card} style={{ background: 'rgba(40,62,100,0.45)' }}>
          <ul className="flex flex-col gap-1.5">
            <li>{A('النص القرآني: risan/quran-json', 'Quran text: risan/quran-json')}</li>
            <li>{A('الترجمة الإنجليزية: صحيح إنترناشونال', 'English translation: Saheeh International')}</li>
            <li>{A('نص وخط الإندوباك: QuranWBW / Quran.com', 'IndoPak text and font: QuranWBW / Quran.com')}</li>
            <li>{A('ألوان التجويد: Quran.com', 'Tajweed colours: Quran.com')}</li>
            <li>{A('خط حفص: مجمع الملك فهد لطباعة المصحف الشريف', 'Hafs font: King Fahd Glorious Quran Printing Complex')}</li>
            <li>{A('خطوط أميري وشهرزاد ونوتو نسخ ولطيف (رخصة OFL)', 'Amiri, Scheherazade New, Noto Naskh Arabic, Lateef fonts (SIL OFL)')}</li>
            <li>{A('التلاوات: EveryAyah وMP3Quran', 'Recitations: EveryAyah, MP3Quran')}</li>
            <li>{A('التفاسير: spa5k/tafsir_api', 'Tafsir: spa5k/tafsir_api')}</li>
            <li>{A('حساب المواقيت: adhan-js (رخصة MIT)', 'Prayer times: adhan-js (MIT)')}</li>
          </ul>
        </div>
      </div>

      <div className="text-center text-[12px] text-white/30">Quran &amp; Azan · v1.0</div>
    </div>
  );
}
