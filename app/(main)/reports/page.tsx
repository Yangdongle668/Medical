import { Copy, Go } from '@/components/client';
import { Av, Head, None, PL, Row, Sec, Tag } from '@/components/ui';
import { enrollRate, pct, toIso } from '@/lib/rules';
import { weekly } from '@/lib/report';
import { page } from '@/lib/session';
import { view } from '@/lib/view';
export default async function Page({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const s = await page('reports'), v = view(s), act = s.projects.filter(p => p.stage < 5), q = Number((await searchParams).p), cur = act.find(x => x.id === q) ?? act[0], text = cur ? weekly(s, cur) : '';
  const f = s.projects.filter(x => x.stage === 2 && x.enrolled < x.target).map(x => { const r = enrollRate(x, s.T); return { x, r, m: r ? (x.target - x.enrolled) / r : Infinity }; }).sort((a, b) => b.m - a.m);
  return <><Head t="周报预测" s="周报按系统里的数据自动汇总，发出前请人工核对" /><div className="g g2 sta"><Sec t="项目周报草稿" x={cur && <div className="bar"><Go path="/reports" name="p" value={String(cur.id)} label="选择项目">{act.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</Go><Copy text={text} /></div>}>{cur ? <pre>{text}</pre> : <None>还没有在研项目。</None>}</Sec>
    <div className="col"><Sec t="新项目建议派给">{s.people.filter(w => w.active && w.role === 'crc' && (w.gcp ?? 0) > s.T + 60).sort((a, b) => v.load(a.id) - v.load(b.id)).slice(0, 3).map(w => <Row key={w.id} l={<Av n={w.name} />} t={w.name} s={`当前负荷 ${pct(v.load(w.id))}`} />)}<small>按负荷从低到高，已排除 GCP 证书没有登记或 60 天内到期的人</small></Sec>
      <Sec t="预计入组完成">{f.map(({ x, r, m }) => <Row key={x.id} t={<PL p={x} />} s={`${x.enrolled} / ${x.target}，平均 ${r.toFixed(1)} 例/月`} x={m === Infinity ? <Tag>还不能预测</Tag> : <Tag c={m > 12 ? 'red' : 'pri'}>{toIso(Math.round(s.T + m * 30)).slice(0, 7)}</Tag>} />)}<small>按签约 2 个月后至今的平均速度外推</small></Sec></div></div></>;
}
