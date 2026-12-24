import Link from 'next/link';
import { BottomNav, Nav } from '@/components/client';
import { Icon } from '@/components/icon';
import { ROLES } from '@/lib/rules';
import { mustMe, state, tabsOf } from '@/lib/session';
import { view } from '@/lib/view';
import { signOut } from '../actions';

export default async function Layout({ children }: { children: React.ReactNode }) {
  const m = await mustMe(), s = m.mustChange ? null : await state(), tabs = s ? tabsOf(s) : [], t = s && view(s).todo;
  return <>
    <aside><div className="logo"><span><Icon n="logo" /></span>临研项目管理</div><Nav tabs={tabs} badge={t ? t.visits.length + t.tasks.length + t.issues.length : 0} /></aside>
    <div className="main"><div className="tb"><b>临研项目管理</b><div className="bar"><Link href="/account">{m.name}{ROLES[m.role] !== m.name && `，${s?.caps.lead ? '组长' : ROLES[m.role]}`}</Link><form action={signOut}><button className="linky">退出</button></form></div></div><main>{children}</main></div>
    {tabs.length > 1 && <BottomNav tabs={tabs} />}
  </>;
}
