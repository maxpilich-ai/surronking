// Turns a bike's facts from products.ts into the text pages show, the same way
// on every page. Never type a spec into a page: use these.
import type { Product } from '../data/products.ts';
import { formatNumber as n } from './format.ts';

/** The three numbers buyers compare first: top speed, range, weight. */
export function keyNumbers(p: Product): { label: string; value: string; unit: string; note?: string }[] {
  return [
    { label: 'Top speed', value: n(p.topSpeedMph), unit: 'mph' },
    {
      label: p.rangeUpTo ? 'Range, up to' : 'Range',
      value: n(p.rangeMiles),
      unit: 'miles',
      ...(p.rangeAtMph ? { note: `at ${n(p.rangeAtMph)} mph` } : {}),
    },
    { label: 'Weight', value: n(p.weightLbs), unit: 'lbs' },
  ];
}

/** The full spec list, as label/value rows. Optional specs appear only when products.ts has them. */
export function specRows(p: Product): [string, string][] {
  const rows: [string, string][] = [
    ['Motor', `${n(p.motorKw)} kW${p.motorKwIsPeak ? ' peak' : ''}` + (p.boost ? `, up to ${n(p.boost.kw)} kW in ${p.boost.name} for about ${n(p.boost.aboutSeconds)} seconds` : '')],
  ];
  if (p.torque) rows.push(['Torque', `${n(p.torque.value)} ${p.torque.unit === 'Nm' ? 'N·m' : p.torque.unit} ${p.torque.what}`]);
  if (p.acceleration) rows.push(['Acceleration', p.acceleration.map((a) => `0 to ${n(a.toMph)} mph in ${n(a.seconds)} seconds`).join(', ')]);
  rows.push(['Top speed', `${n(p.topSpeedMph)} mph`]);
  rows.push(['Range', `${p.rangeUpTo ? 'Up to ' : ''}${n(p.rangeMiles)} miles${p.rangeAtMph ? ` at ${n(p.rangeAtMph)} mph` : ''}`]);
  rows.push(['Weight', `${n(p.weightLbs)} lbs`]);
  if (p.battery) rows.push(['Battery', 'kWh' in p.battery ? `${n(p.battery.kWh)} kWh` : `${n(p.battery.volts)} V ${n(p.battery.ampHours)} Ah`]);
  if (p.charge) rows.push(['Charging', `${n(p.charge.hours)} hours from ${p.charge.fromPercent}% to ${p.charge.toPercent}%`]);
  if (p.features.length) rows.push(['Features', p.features.join('; ')]);
  return rows;
}

/** The bike's name without the year and brand, e.g. "Ultra Bee X HP". */
export const shortName = (p: Product, brand: string) => p.name.replace(`${p.modelYear} ${brand} `, '');

/** The home page label for the bike marked isNew, e.g. "New: 2026 Light Bee X2". */
export const newLabel = (p: Product, brand: string) => `New: ${p.modelYear} ${shortName(p, brand)}`;

/** The specs /compare shows, in this order. Each value is the bike page's own text (specRows). */
export const compareLabels = ['Top speed', 'Range', 'Weight', 'Motor', 'Battery', 'Charging'] as const;

/** One row per spec, one value per bike; a spec the supplier hasn't given is "Not given". */
export function compareRows(list: Product[]): { label: string; values: string[] }[] {
  return compareLabels.map((label) => ({
    label,
    values: list.map((p) => specRows(p).find(([l]) => l === label)?.[1] ?? 'Not given'),
  }));
}
