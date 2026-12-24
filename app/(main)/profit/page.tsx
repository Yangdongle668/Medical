import { Bar, Figs, Head, PL, Sec, Table } from '@/components/ui';
import { labourOf, pct, sum, wan } from '@/lib/rules';
import { page } from '@/lib/session';
import { view } from '@/lib/view';
export default async function Page() {
  const s = await page('profit'), v = view(s);
  const r = s.projects.map(p => { const inc = v.earned(p), lab = labourOf(p.id, s.asg, s.people, s.T), oth = sum(s.expenses.filter(x => x.projectId === p.id && !x.advance && x.status === 'approved'), x => x.amount), g = inc - lab - oth; return { p, inc, lab, oth, g, m: inc ? g / inc : -9 }; }).sort((a, b) => a.m - b.m);
  const inc = sum(r, x => x.inc), lab = sum(r, x => x.lab), oth = sum(r, x => x.oth), g = inc - lab - oth;
  return <><Head t="毛利" s="收入按已达成的收款节点计。成本是派工投入比例乘月成本，加已批准的项目费用，不含房租等公共成本和代垫款" />
    <section><Figs a={[[wan(inc), '已达成收入'], [wan(lab), '人力成本'], [wan(oth), '其他项目费用'], [wan(g), '毛利'], [inc ? pct(g / inc) : '–', '毛利率']]} /></section>
    <Sec t="各项目毛利率，从低到高"><Table h={['项目', '毛利率', '毛利', '已达成收入', '人力', '其他费用']} rows={r.map(x => ({ k: x.p.id, c: [<PL key="p" p={x.p} />, x.inc ? <div key="m" style={{ minWidth: 120 }}><span className={x.m < 0.3 ? 'red' : ''}>{pct(x.m)}</span><Bar v={x.m} c={x.m < 0.3 ? 'red' : ''} /></div> : <span key="m" className="mut">还没有收入</span>, <b key="g" className={x.g < 0 ? 'red' : ''}>{wan(x.g)}</b>, wan(x.inc), wan(x.lab), wan(x.oth)] }))} /></Sec></>;
}
