// Turns numbers from products.ts into text for pages, the same way everywhere.

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

export const formatUsd = (amount: number): string => usd.format(amount);

const usdExact = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 });
/** An amount in cents, exact: "$3,100" when whole dollars, else "$217.25" (sales tax). */
export const formatCents = (cents: number): string => (cents % 100 === 0 ? usd.format(cents / 100) : usdExact.format(cents / 100));

export const formatNumber = (value: number): string => value.toLocaleString('en-US');
