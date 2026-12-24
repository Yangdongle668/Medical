import Link from 'next/link';
import { More } from '@/components/client';
import { Icon } from '@/components/icon';
import { NewProject } from '@/components/new-project';
import { Av, Bar, Dual, Head, Ico, InvoiceBtn, None, PayBtn, Per, PL, Row, Sec, Stage, Table, type Tone } from '@/components/ui';
import { left, overdueDays, pct, sum, toIso, wan } from '@/lib/rules';
import { page } from '@/lib/session';
import { view } from '@/lib/view';

export default async function Page({ searchParams }: { searchParams: Promise<{ all?: string }> }) {
  const s = await page('home'), v = view(s), all = (await searchParams).all, T = s.T;
  const inv = sum(v.toInvoice, x => x.n.amount), wait = sum(v.open, x => left(x.n)), rest = v.money.total - v.money.paid - inv - wait, late = sum(v.late, x => left(x.n));
  const over = v.pending.filter(x => v.vs(x) === 'over'), ex = s.expenses.filter(x => x.status === 'pending'), list = s.projects.filter(p => p.stage < 5).sort((a, b) => v.gap(b) - v.gap(a));
  const [y, m, d] = toIso(T).split('-').map(Number), hour = Number(new Intl.DateTimeFormat('en', { timeZone: 'Asia/Shanghai', hour: 'numeric', hourCycle: 'h23' }).format(new Date()));
  const recs = v.items.flatMap(x => x.n.receipts), months = [5, 4, 3, 2, 1, 0].map(k => { const a = Date.UTC(y, m - 1 - k, 1) / 864e5, b = Date.UTC(y, m - k, 1) / 864e5; return { n: new Date(a * 864e5).getUTCMonth() + 1, v: sum(recs.filter(r => r.on >= a && r.on < b), r => r.amount) }; }), max = Math.max(1, ...months.map(x => x.v));
  const seg: [string, number, string][] = [['已到账', v.money.paid, '#8fe6d6'], ['已开票，等到账', wait, '#ffd27a'], ['可以开票', inv, '#ff9478'], ['条件未达成', rest, '#ffffff38']];
  const todo = [
    ...over.map(x => <Row key={'v' + x.id} l={<Ico n="visits" c="red" />} t={`${x.code} ${x.name}超窗 ${T - x.end} 天`} s={`${v.P(x.projectId).name}，${v.ownerOf(x.projectId)?.name ?? '未派工'}`} x={<Link className="l" href="/visits">查看</Link>} />),
    ...v.late.map(x => <Row key={'l' + x.n.id} l={<Ico n="cash" c="red" />} t={`催款 ${wan(left(x.n))}`} s={`${x.p.name}，逾期 ${overdueDays(x.n, T, s.term)} 天`} x={<PayBtn x={x} T={T} label="到账" />} />),
    ...v.toInvoice.map(x => <Row key={'i' + x.n.id} l={<Ico n="cash" c="amb" />} t={`开票 ${wan(x.n.amount)}`} s={`${x.p.name}，${x.n.name}`} x={<InvoiceBtn x={x} T={T} label="开票" />} />),
    ...(ex.length ? [<Row key="e" l={<Ico n="monitor" c="blu" />} t={`${ex.length} 笔费用待审批`} s={`共 ${wan(sum(ex, x => x.amount))}`} x={<Link className="l" href="/cash">审批</Link>} />] : [])];
  const Tile = ({ i, c, h, b, t }: { i: string; c: Tone; h: string; b: string; t: string }) => <Link className="card tile" href={h}><span className={`ic t-${c}`}><Icon n={i} /></span><span><small>{t}</small><b>{b}</b></span></Link>;
  return <>
    <Head t={`${hour < 11 ? '早上好' : hour < 14 ? '中午好' : hour < 18 ? '下午好' : '晚上好'}，${s.me.name}`} s={`${m} 月 ${d} 日，${list.length} 个在研项目，${todo.length} 件事等你处理`}><NewProject s={s} v={v} /></Head>
    <div className="g g21"><div className="card hero"><span className="mut">做完了还没收到的钱</span><div className="big">{wan(inv + wait).replace(' 万', '')} <span>万元</span></div>
      <div className="seg">{v.money.total > 0 && seg.map(([l, n, c]) => <i key={l} style={{ width: `${n / v.money.total * 100}%`, background: c }} />)}</div>
      <div className="lg">{seg.map(([l, n, c]) => <div key={l} style={{ '--c': c } as React.CSSProperties}><span>{l}</span><b>{wan(n)}</b></div>)}</div></div>
      <div className="card"><div className="top"><h2>每月到账</h2><small>万元</small></div><div className="cols">{months.map(x => <div key={x.n}>{Math.round(x.v / 1000) / 10}<i style={{ height: x.v / max * 88 }} />{x.n} 月</div>)}</div></div></div>
    <div className="g g4"><Tile i="cash" c="amb" h="/cash" b={wan(inv)} t={`${v.toInvoice.length} 笔可以开票`} /><Tile i="alert" c="red" h="/cash" b={wan(late)} t={`${v.late.length} 笔逾期未到账`} /><Tile i="visits" c="red" h="/visits" b={`${over.length} 次`} t="访视已超窗" /><Tile i="monitor" c="blu" h="/monitor" b={`${v.openIssues.length} 个`} t="未关闭问题" /></div>
    <div className="g g21 sta"><Sec t="项目进度" x={list.length > 13 && <Link className="l" href={all ? '/home' : '/home?all=1'} scroll={false}>{all ? '收起' : `全部 ${list.length} 个`}</Link>}>
      <Table h={['项目', '阶段', '入组', '工作与回款', '负责人']} e="还没有项目，点右上角“新建项目”开始" rows={(all ? list : list.slice(0, 13)).map(p => ({ k: p.id, c: [<div key="n"><PL p={p} /><br /><small>{p.sponsor}</small></div>, <Stage key="s" p={p} />, `${p.enrolled} / ${p.target}`, <Dual key="d" p={p} v={v} money />, <Per key="o" n={v.ownerOf(p.id)?.name} />] }))} />
      <p style={{ margin: '12px 0 0' }}><small>回款比工作落后 20 个百分点以上时标红，排在最前</small></p></Sec>
      <div className="col"><Sec t="待你处理">{todo.length ? <More items={todo} n={7} /> : <None>今天没有待处理事项。</None>}</Sec>
        <Sec t="团队负荷" x={<Link className="l" href="/people">调整派工</Link>}>{s.people.filter(w => w.active && w.role === 'crc').map(w => { const l = v.load(w.id); return <div className="row" key={w.id}><Av n={w.name} /><div className="f"><div className="top" style={{ margin: '0 0 5px' }}><span>{w.name}</span><span className={l > 1 ? 'red' : 'mut'}>{pct(l)}</span></div><Bar v={l} c={l > 1 ? 'red' : ''} /></div></div>; })}</Sec></div></div>
  </>;
}
