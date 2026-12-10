// Logging out (Module 11 step 1): deletes the session on the server, so a
// copied cookie stops working too, and clears the cookie. POST only.
import type { APIRoute } from 'astro';
import { LOGIN_PATH, SESSION_COOKIE, logout } from '../../lib/auth.ts';
import { getDatabase } from '../../lib/db.ts';

export const POST: APIRoute = ({ cookies, redirect }) => {
  logout(getDatabase(), cookies.get(SESSION_COOKIE)?.value);
  cookies.delete(SESSION_COOKIE, { path: '/', secure: true, httpOnly: true, sameSite: 'strict' });
  return redirect(LOGIN_PATH, 303);
};
