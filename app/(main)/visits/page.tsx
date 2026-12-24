import { More } from '@/components/client';
import { EnrollBtn, Head, Sec, VisitRow } from '@/components/ui';
import { md } from '@/lib/rules';
import { page } from '@/lib/session';
import { view } from '@/lib/view';
export default async function Page() {
  const s = await page('visits'), v = view(s), T = s.T, by = (k: string) => v.pending.filter(x => v.vs(x) === k), rows = (l: typeof v.pending) => l.map(x => <VisitRow key={x.id} x={x} s={s} v={v} />);
  const soon = by('later').filter(x => x.start <= T + 14).sort((a, b) => a.start - b.start), g = [['已超窗', by('over')], ['待带教确认', by('confirm')], ['14 天内开窗', soon]] as const, open = by('open'), side = g.filter(x => x[1].length);
  return <><Head t="受试者访视" s="只记录编号，不记录姓名、身份证号和病历照片">{s.caps.enroll && <EnrollBtn s={s} />}</Head>
    <Sec t="未来 14 天计划访视"><div className="days">{Array.from({ length: 14 }, (_, i) => T + i).map(d => <div key={d} className={d === T ? 'now' : ''}>{d === T ? '今天' : '周' + '日一二三四五六'[new Date(d * 864e5).getUTCDay()]}<b>{v.pending.filter(x => x.done === null && x.due === d).length || '–'}</b>{md(d)}</div>)}</div></Sec>
    {!side.length && !open.length ? <section>近期没有待办访视。</section> : <div className={`g sta ${side.length && open.length ? 'g2' : ''}`}>{side.length > 0 && <div className="col">{side.map(([t, l]) => <Sec key={t} t={`${t} ${l.length}`}><More items={rows(l)} /></Sec>)}</div>}{open.length > 0 && <Sec t={`窗口已开，可以做 ${open.length}`}><More items={rows(open)} n={10} /></Sec>}</div>}</>;
}
