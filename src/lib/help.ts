// Every customer question and its answer, built from policies.ts so the words
// are the same on every page (home, bike pages, /help). Never type an answer
// into a page: add it here, from the data files.
import {
  about, battery, cancelling, checkoutNotify, damage, delivery, deliveryBooking, deliveryTimeText, includedWithEveryBike, pricing,
  registration, returns, salesTax, shipping, warranty,
} from '../data/policies.ts';

export interface Question { id: string; q: string; a: string }

export const included = [pricing.includesTax && 'tax', pricing.includesShipping && 'shipping'].filter(Boolean).join(' and ');
/**
 * The short line shown next to every price, e.g. "Shipping included", plus "sales tax added at
 * checkout" while tax is collected (policies.ts salesTax). Empty if there is nothing to say.
 */
const noteParts = [included && `${included} included`, salesTax.collect && salesTax.addedText].filter(Boolean) as string[];
export const includedNote = noteParts.length ? `${noteParts.join(', ').charAt(0).toUpperCase()}${noteParts.join(', ').slice(1)}` : '';
export const weeks = `${delivery.minWeeks}–${delivery.maxWeeks} weeks`;
/** The delivery time in a few words, after "usually delivered": "in 6–8 weeks (10 weeks at the latest)". */
export const deliveryShort = `in ${weeks} (${delivery.latestWeeks} weeks at the latest)`;
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

const all = {
  // Ordering opens with sales tax (checkoutOpen in lib/checkout.ts): until then, no "pay on Stripe".
  order: { q: 'How do I order?', a: salesTax.collect
    ? `Choose your bike and color, then pay on Stripe's secure checkout. The price you see includes ${included}. Sales tax, where it applies, is added at checkout.`
    : `${checkoutNotify.orderingSoonText} The price you see includes ${included}.` },
  cancel: { q: 'Can I cancel my order?', a: cancelling.text },
  where: { q: 'Where do you deliver?', a: `${shipping.destination} ${shipping.outsideArea}` },
  howLong: { q: 'How long does delivery take?', a: `${deliveryTimeText} ${deliveryBooking.text} ${shipping.noticeText}` },
  booking: { q: 'How is delivery booked?', a: deliveryBooking.text },
  arrives: { q: 'How does the bike arrive?', a: `${shipping.assembly} Every bike comes with ${includedWithEveryBike.map(lower).join(' and ')}.` },
  firstDay: { q: 'What should I do when it arrives?', a: battery.text },
  damaged: { q: 'What if my bike arrives damaged?', a: damage.text },
  returns: { q: 'Can I return my bike?', a: returns.text },
  warranty: { q: 'Is there a warranty?', a: warranty.text },
  register: { q: 'Can I register my bike?', a: registration.text },
  who: { q: 'Who is behind this shop?', a: `${about.owner} ${about.independentText}` },
} as const;

export type QuestionId = keyof typeof all;

/** The questions with these ids, in this order. */
export const questions = (...ids: QuestionId[]): Question[] => ids.map((id) => ({ id, ...all[id] }));

/** Every question, grouped, for /help. */
export const helpGroups: { title: string; items: Question[] }[] = [
  { title: 'Ordering', items: questions('order', 'cancel', 'who') },
  { title: 'Delivery', items: questions('where', 'howLong', 'booking', 'arrives', 'firstDay') },
  { title: 'Returns, damage and warranty', items: questions('damaged', 'returns', 'warranty') },
  { title: 'Owning your bike', items: questions('register') },
];

/** Every id, so a test can check /help lists each question exactly once. */
export const allQuestionIds = Object.keys(all) as QuestionId[];
