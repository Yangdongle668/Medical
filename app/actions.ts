'use server';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { login, logout, SESSION_DAYS } from '@/lib/auth';
import { runOp, type Result } from '@/lib/ops';
import { COOKIE, me } from '@/lib/session';

const plain = (fd: FormData) => Object.fromEntries([...fd].filter((e): e is [string, string] => typeof e[1] === 'string' && !e[0].startsWith('$')));

export async function act(op: string, fd: FormData): Promise<Result> {
  const m = await me();
  if (!m) return { ok: false, msg: '登录已过期，请重新登录' };
  const r = await runOp(m, String(op), plain(fd)); // keep：结果只显示一次（初始密码），等弹窗关掉再刷新，否则那一行一消失弹窗也没了
  if (r.ok && !r.keep) revalidatePath('/', 'layout');
  return r;
}
export async function signIn(_: string, fd: FormData): Promise<string> {
  const f = plain(fd), r = await login(f.login ?? '', f.password ?? '');
  if ('err' in r) return r.err;
  (await cookies()).set(COOKIE, r.token, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: SESSION_DAYS * 86400, secure: (await headers()).get('x-forwarded-proto')?.split(',')[0] === 'https' });
  redirect('/');
}
export async function signOut() {
  const c = await cookies(), t = c.get(COOKIE)?.value;
  if (t) await logout(t);
  c.delete(COOKIE);
  redirect('/login');
}
