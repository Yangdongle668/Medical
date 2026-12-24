import Link from 'next/link';
import { Act, Pick, Toggle } from '@/components/client';
import { Av, Bar, Head, Row, Sec, Sel, Tag } from '@/components/ui';
import { pct, ROLES, type Person } from '@/lib/rules';
import { page } from '@/lib/session';
import { view } from '@/lib/view';
export default async function Page() {
  const s = await page('people'), v = view(s), T = s.T, admin = s.caps.admin, act = s.people.filter(w => w.active), crc = act.filter(w => w.role === 'crc' && (admin || s.team.includes(w.id))), interns = act.filter(w => w.role === 'intern' && (admin || s.team.includes(w.id)));
  const isLead = (id: number) => s.tier && act.some(w => w.leadId === id);
  const Gcp = ({ w }: { w: Person }) => w.gcp === null ? null : w.gcp < T ? <Tag c="red">GCP 已过期</Tag> : w.gcp - T < 60 ? <Tag c="amb">GCP 剩 {w.gcp - T} 天</Tag> : null;
  const mine = (id: number) => s.asg.filter(a => a.personId === id && a.to === null && v.P(a.projectId).stage < 5);
  const Tools = ({ w }: { w: Person }) => { const l = mine(w.id), to = act.filter(x => x.id !== w.id && (w.role === 'cra' || w.role === 'boss' ? ['cra', 'boss'].includes(x.role) : x.role === w.role)).sort((a, b) => v.load(a.id) - v.load(b.id)); return <>
    {l.length > 0 && to.length > 0 && <Act op="handover" label="交接" className="q" title={`交接${w.name}的工作`} submit="确认交接" values={{ id: w.id }}><p>未来 14 天有 {v.pending.filter(x => l.some(a => a.projectId === x.projectId) && x.done === null && x.start <= T + 14).length} 次访视，{v.openIssues.filter(i => i.ownerId === w.id).length} 个未关闭问题。未完成的任务和问题会随项目一起转交。</p>{l.map(a => <Sel key={a.id} l={v.P(a.projectId).name} n={'p' + a.projectId} v={to[0].id} o={[['', '不交接'], ...to.map(x => [x.id, `${x.name}（负荷 ${pct(v.load(x.id))}）`] as [number, string])]} />)}</Act>}</>; };
  const Card = ({ w }: { w: Person }) => { const L = v.load(w.id); return <div className="pc"><div className="bar" style={{ flexWrap: 'nowrap' }}><Av n={w.name} /><div style={{ flex: 1 }}><h3>{w.name}</h3><small>{isLead(w.id) ? '组长，CRC' : ROLES[w.role]}</small></div><Gcp w={w} /></div>
    <div><div className="top" style={{ margin: '0 0 5px' }}><small>负荷</small><small className={L > 1 ? 'red' : ''}>{pct(L)}</small></div><Bar v={L} c={L > 1 ? 'red' : ''} /></div><ul>{mine(w.id).map(a => <li key={a.id}>{v.P(a.projectId).name}，{pct(a.fte)}</li>)}{!mine(w.id).length && <li>暂无项目</li>}</ul>
    {interns.filter(i => i.mentorId === w.id).map(i => <div className="bar in" key={i.id}><Av n={i.name} s /><span style={{ flex: 1 }}>{i.name} <small>实习生</small></span><Gcp w={i} />{admin && <div className="bar" style={{ flexBasis: '100%' }}><Tools w={i} /></div>}</div>)}
    {admin && <div style={{ marginTop: 'auto', display: 'grid', gap: 8 }}>{s.tier && w.role === 'crc' && <Pick op="person.lead" name="lead" values={{ id: w.id }} value={String(w.leadId ?? '')} label={`${w.name}的上级`}><option value="">老板直管</option>{crc.filter(c => c.id !== w.id && !c.leadId).map(c => <option key={c.id} value={c.id}>归{c.name}管</option>)}</Pick>}<div className="bar"><Tools w={w} /></div></div>}</div>; };
  const leads = crc.filter(c => isLead(c.id)), rest = crc.filter(c => !leads.includes(c) && !leads.some(l => l.id === c.leadId)), other = admin ? act.filter(w => ['boss', 'finance', 'cra'].includes(w.role)) : [], Grid = ({ l }: { l: Person[] }) => <div className="g g3" style={{ margin: 0 }}>{l.map(w => <Card key={w.id} w={w} />)}</div>;
  return <><Head t={admin ? '人员派工' : '我的小组'} s={`${crc.length} 名 CRC，${interns.length} 名实习生。负荷是在研项目投入比例的合计，超过 100% 建议调整`}>{admin && <Link className="btn" href="/accounts">管理账号</Link>}</Head>
    {admin && <section><Toggle op="tier" on={s.tier}><b>启用组长层级</b><br /><small>关闭时全部由老板直管。开启后可以只给一部分人设组长，其余仍归老板。关闭会清空已有分组。</small></Toggle></section>}
    {leads.map(l => <Sec key={l.id} t={`${l.name}的小组`}><Grid l={[l, ...crc.filter(c => c.leadId === l.id)]} /></Sec>)}
    {rest.length > 0 && <Sec t={leads.length || admin ? '老板直管' : '组员'}><Grid l={rest} /></Sec>}
    {other.length > 0 && <Sec t="管理与监查">{other.map(w => <Row key={w.id} l={<Av n={w.name} />} t={w.name} s={ROLES[w.role]} x={<Tools w={w} />} />)}</Sec>}</>;
}
