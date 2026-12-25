/** When the review popup may ask. Kept apart from the popup so the rules can be tested. */
export interface ReviewGateState { opens: number; nextAt: number; done: boolean; laters: number }

const KEY = 'review_prompt';
const FIRST_PROMPT = 2; // never on the very first open
const MAX_LATERS = 2;

let inMemory: ReviewGateState | undefined; // still right when storage is full

export function loadReviewGate(): ReviewGateState {
  if (inMemory) return inMemory;
  const fresh = { opens: 0, nextAt: FIRST_PROMPT, done: false, laters: 0 };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    const count = (n: unknown) => Number.isSafeInteger(n) && (n as number) >= 0;
    return saved && count(saved.opens) && count(saved.nextAt) && count(saved.laters) && typeof saved.done === 'boolean'
      ? saved : fresh;
  } catch { return fresh; }
}

function save(change: Partial<ReviewGateState>) {
  inMemory = { ...loadReviewGate(), ...change };
  try { localStorage.setItem(KEY, JSON.stringify(inMemory)); } catch { /* storage full */ }
}

export function countOpen() {
  const { done, opens } = loadReviewGate();
  if (!done) save({ opens: opens + 1 });
}

export function isReviewDue(): boolean {
  const { done, opens, nextAt } = loadReviewGate();
  return !done && opens >= nextAt;
}

/** "Later" is offered twice; after that the popup waits for a rating. */
export const canDefer = () => isReviewDue() && loadReviewGate().laters < MAX_LATERS;

export function deferReview() {
  const { opens, laters } = loadReviewGate();
  save({ nextAt: opens + 1, laters: laters + 1 });
}

/** 1–4 stars is not a review: ask again on the next open, without "Later". */
export const feedbackSent = () => save({ nextAt: loadReviewGate().opens + 1, laters: MAX_LATERS });

/** Five stars: never ask again. */
export const reviewDone = () => save({ done: true });
