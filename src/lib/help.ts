// Every customer question and its answer, built from policies.ts so the words
// are the same on every page (home, bike pages, /help). Never type an answer
// into a page: add it here, from the data files.
import {
  about, battery, cancelling, damage, defectiveParts, delivery, deliveryBooking, includedWithEveryBike, pricing,
  registration, returns, shipping, warranty,
} from '../data/policies.ts';

export interface Question { id: string; q: string; a: string }

export const included = [pricing.includesTax && 'tax', pricing.includesShipping && 'shipping'].filter(Boolean).join(' and ');
/** The short line shown next to every price, e.g. "Tax and shipping included". Empty if nothing is included. */
export const includedNote = included ? `${included.charAt(0).toUpperCase()}${included.slice(1)} included` : '';
export const weeks = `${delivery.minWeeks} to ${delivery.maxWeeks} weeks`;
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

const all = {
  order: { q: 'How do I order?', a: `Choose your bike and colour, then pay on Stripe's secure checkout. The price you see includes ${included}.` },
  cancel: { q: 'Can I cancel my order?', a: cancelling.text },
  where: { q: 'Where do you deliver?', a: `${shipping.destination} ${shipping.outsideArea}` },
  howLong: { q: 'How long does delivery take?', a: `${delivery.madeToOrder ? 'Every bike is made to order. ' : ''}Delivery takes ${weeks}. ${deliveryBooking.text} ${shipping.noticeText}` },
  booking: { q: 'How is delivery booked?', a: deliveryBooking.text },
  arrives: { q: 'How does the bike arrive?', a: `${shipping.assembly} Every bike comes with ${includedWithEveryBike.map(lower).join(' and ')}.` },
  firstDay: { q: 'What should I do when it arrives?', a: battery.text },
  damaged: { q: 'What if my bike arrives damaged?', a: damage.text },
  returns: { q: 'Can I return my bike?', a: returns.text },
  warranty: { q: 'Is there a warranty?', a: `${warranty.text} ${defectiveParts.text}` },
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
