import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { arHelper, type LangCode } from '../i18n';
import { useBackHandler } from '../hooks/useBackHandler';
import AzanNative from '../plugins/AzanNative';
import { hasBackHandlers } from '../utils/backStack';
import { canDefer, countOpen, deferReview, feedbackSent, isReviewDue, loadReviewGate, reviewDone } from '../utils/reviewGate';
import './ReviewPrompt.css';

const SUPPORT_EMAIL = 'supportdecipline360@gmail.com';
const AWAY_MS = 30 * 60_000;   // back after this long counts as a new open
const SHOW_DELAY = 2500;       // the screen has to stay free this long first
const TICK = 500;
const SELECTION_DELAY = 350;   // lets the chosen stars light up first

interface Props {
  lang: LangCode;
  /** Another full screen or popup is showing: closes this one. */
  blocked: boolean;
}

const emptyRating = { stars: 0, step: 'rate' as 'rate' | 'feedback' | 'thanks', note: '' };
const starLabelsAr = ['نجمة واحدة', 'نجمتان', 'ثلاث نجوم', 'أربع نجوم', 'خمس نجوم'];

let countedThisLaunch = false; // StrictMode replays mount effects.
let askedThisOpen = false;

// Never over the Quran, adhkar, a sheet or a prayer check-in, nor while typing.
const isBusy = () => hasBackHandlers() || !!document.querySelector('[aria-modal="true"]')
  || !!document.activeElement?.matches('input, textarea');

export function ReviewPrompt({ lang, blocked }: Props) {
  const A = arHelper(lang);
  const [show, setShow] = useState(false);
  const [rating, setRating] = useState(emptyRating);
  const dialog = useRef<HTMLDialogElement>(null);
  const noteInput = useRef<HTMLTextAreaElement>(null);
  const selection = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const hiddenAt = useRef<number | null>(null);
  const blockedRef = useRef(blocked);

  const close = () => {
    clearTimeout(selection.current);
    selection.current = undefined;
    setShow(false);
    setRating(emptyRating);
  };

  useLayoutEffect(() => {
    blockedRef.current = blocked;
    if (blocked) close();
  }, [blocked]);

  useEffect(() => {
    const count = () => { countedThisLaunch = true; askedThisOpen = false; countOpen(); };
    if (!document.hidden && !countedThisLaunch) count();

    const onVisibility = () => {
      if (loadReviewGate().done) return;
      if (document.hidden) {
        hiddenAt.current ??= Date.now();
        if (canDefer()) close();
        return;
      }
      const away = hiddenAt.current === null ? 0 : Date.now() - hiddenAt.current;
      hiddenAt.current = null;
      if (!countedThisLaunch || away >= AWAY_MS) count();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      clearTimeout(selection.current);
    };
  }, []);

  // At most once per open, and only after the screen has been free for a moment.
  useEffect(() => {
    if (blocked || loadReviewGate().done) return;
    let free = 0;
    const id = setInterval(() => {
      if (askedThisOpen || !isReviewDue()) return;
      free = document.hidden || isBusy() ? 0 : free + TICK;
      if (free < SHOW_DELAY) return;
      askedThisOpen = true;
      setShow(true);
    }, TICK);
    return () => clearInterval(id);
  }, [blocked]);

  const visible = show && !blocked;
  useLayoutEffect(() => {
    if (visible) dialog.current?.showModal();
  }, [visible]);

  useEffect(() => {
    if (rating.step === 'feedback') noteInput.current?.focus({ preventScroll: true });
  }, [rating.step]);

  const later = () => {
    if (rating.step === 'thanks') close();
    else if (canDefer()) { deferReview(); close(); }
  };
  useBackHandler(visible, later);
  if (!visible) return null;

  const pick = (stars: number) => {
    if (selection.current !== undefined) return;
    setRating({ ...emptyRating, stars });
    selection.current = setTimeout(async () => {
      selection.current = undefined;
      if (stars < 5) { setRating({ ...emptyRating, stars, step: 'feedback' }); return; }
      reviewDone();
      close();
      // Google's review card opens inside the app, and Google decides whether to show it.
      // Without it, just say thank you; never open the Play Store from here.
      const { shown } = await AzanNative.requestReview().catch(() => ({ shown: false }));
      if (shown || blockedRef.current) return;
      setRating({ ...emptyRating, step: 'thanks' });
      setShow(true);
    }, SELECTION_DELAY);
  };

  const sendFeedback = async () => {
    const { stars, note } = rating;
    feedbackSent();
    close();
    const phone = await AzanNative.getManufacturer().catch(() => null);
    const subject = `Quran & Azan feedback (${stars} star${stars === 1 ? '' : 's'})`;
    const body = [
      note.trim() || '(no message)', '', '---', `Rating: ${stars}/5`, `App version: ${phone?.appVersion ?? 'unknown'}`,
      `Phone: ${phone ? `${phone.model}, Android ${phone.androidVersion}` : 'unknown'}`,
    ].join('\n');
    window.location.href = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  };

  return createPortal(
    <dialog ref={dialog} className="review" aria-labelledby="review-title" dir={lang === 'ar' ? 'rtl' : 'ltr'}
      onClick={event => { if (event.target === event.currentTarget) later(); }}
      onCancel={event => { event.preventDefault(); later(); }}>
      <div className="review-sheet">
        <div className="review-icon" aria-hidden="true">📖</div>
        <h2 id="review-title" tabIndex={-1}>{rating.step === 'thanks' ? A('جزاك الله خيراً', 'JazakAllah khair')
          : A('هل يفيدك تطبيق القرآن والأذان؟', 'Enjoying Quran & Azan?')}</h2>
        {rating.step === 'thanks' ? <>
          <p className="review-pitch">{A('شكراً لدعمك تطبيق القرآن والأذان.', 'Thank you for supporting Quran & Azan.')}</p>
          <button type="button" className="review-send" onClick={close}>{A('إغلاق', 'Close')}</button>
        </> : <>
          <p className="review-pitch">
            {A('عندما تكتب تقييماً على Google Play، يصل تطبيق القرآن والأذان إلى مسلمين أكثر. وكل من يفتح المصحف أو يردّد أذكاره أو يصلّي في وقته لأنه وجد التطبيق، لك مثل أجره بإذن الله.',
               'When you leave a review on Google Play, Quran & Azan reaches more Muslims. Everyone who then opens the Quran, says their adhkar or prays on time because they found it, you share in that reward, insha\'Allah.')}
          </p>
          {rating.step === 'feedback' ? <>
            <h3>{A('ما الذي يمكننا تحسينه؟', 'What can we do better?')}</h3>
            <p className="review-hint">{A('يقرأ أحدنا كل رسالة تصلنا.', 'A real person reads every message.')}</p>
            <textarea ref={noteInput} value={rating.note} rows={4}
              onChange={event => setRating({ ...rating, note: event.target.value })}
              aria-label={A('ملاحظاتك', 'Your feedback')}
              placeholder={A('أخبرنا عن مشكلة في قراءة القرآن أو الأذكار أو الأذان، أو اقترح ميزة تودّ إضافتها…',
               'Tell us about a Quran reading, adhkar or adhan issue, or suggest a feature…')} />
            <button type="button" className="review-send" onClick={sendFeedback}>✉️ {A('إرسال الملاحظات', 'Send feedback')}</button>
          </> : <>
            <h3>{A('كيف تقيّم التطبيق؟', 'How would you rate Quran & Azan?')}</h3>
            <div className="review-stars" dir="ltr">
              {[1, 2, 3, 4, 5].map(stars => (
                <button key={stars} type="button" onClick={() => pick(stars)}
                  aria-label={A(starLabelsAr[stars - 1], `${stars} star${stars === 1 ? '' : 's'}`)}
                  className={stars <= rating.stars ? 'selected' : undefined}>★</button>
              ))}
            </div>
            <p className="review-hint">{A('اضغط على نجمة. يستغرق ذلك أقل من دقيقة.', 'Tap a star. It takes less than a minute.')}</p>
          </>}
          {canDefer() && <button type="button" className="review-later" onClick={later}>{A('لاحقًا', 'Later')}</button>}
        </>}
      </div>
    </dialog>,
    document.body,
  );
}
