// Turns numbers from products.ts into text for pages, the same way everywhere.

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

export const formatUsd = (amount: number): string => usd.format(amount);

export const formatNumber = (value: number): string => value.toLocaleString('en-US');
