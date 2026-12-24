import { Bar, Figs, Head, None, Stage } from '@/components/ui';
import { page } from '@/lib/session';
import { view } from '@/lib/view';
export default async function Page() {
  const s = await page('sponsor'), v = view(s);
  return <><Head t="项目进展" s={s.projects[0]?.sponsor} />{!s.projects.length && <None>目前没有项目。</None>}<div className="g g2 sta">{s.projects.map(p => { const l = s.visits.filter(x => x.projectId === p.id), over = l.filter(x => v.vs(x) === 'over').length; return <div className="card" key={p.id}><div className="top"><div><h2>{p.name}</h2><small>{p.site}</small></div><Stage p={p} /></div><Figs a={[[`${p.enrolled} / ${p.target}`, '入组'], ...(l.length ? [[l.filter(x => x.confirmed).length, '已完成访视'], [over, '超窗未做', over ? 'red' : '']] as [number, string, string?][] : []), [v.openIssues.filter(i => i.projectId === p.id).length, '未关闭问题']]} /><div style={{ marginTop: 14 }}><Bar v={p.enrolled / p.target} /></div></div>; })}</div></>;
}
