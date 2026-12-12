// GET /team/notify.csv: the Notify list as a CSV file (owner, 2026-12-11). Team only: the
// middleware sends anyone not logged in as team to the login page, and this checks again.
import type { APIRoute } from 'astro';
import { products } from '../../data/products.ts';
import { getDatabase } from '../../lib/db.ts';
import { listNotifyRequests, notifyCsv } from '../../lib/notify.ts';

export const GET: APIRoute = ({ locals }) => {
  const account = locals.account;
  if (!account || account.role !== 'team') return new Response(null, { status: 303, headers: { Location: '/team/login' } });
  const bikeName = (slug: string) => products.find((p) => p.slug === slug)?.name ?? slug;
  const day = new Date().toISOString().slice(0, 10);
  // The BOM lets Excel read the file as UTF-8.
  return new Response(`﻿${notifyCsv(listNotifyRequests(getDatabase(), 100_000), bikeName)}`, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="notify-list-${day}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
};
