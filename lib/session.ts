import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { meByToken } from './auth.ts';
import { loadState, type State } from './state.ts';
import { TABS, type Tab } from './nav.ts';

export const COOKIE = 'linyan_session';
export const me = cache(async () => meByToken((await cookies()).get(COOKIE)?.value));
export const mustMe = cache(async () => (await me()) ?? redirect('/login'));
export const state = cache(async (): Promise<State> => loadState(await mustMe()));
/** 每个页面的第一行：没登录去登录，没改初始密码去改密码，没有这个页面的权限回自己的首页 */
export async function page(tab: Tab): Promise<State> {
  const m = await mustMe();
  if (m.mustChange) redirect('/account');
  const s = await state(), t = tabsOf(s);
  if (!t.includes(tab)) redirect('/' + t[0]);
  return s;
}
export const tabsOf = (s: State) => TABS[s.me.role].filter(t => t !== 'people' || s.caps.admin || s.caps.lead);
