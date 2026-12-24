import Link from 'next/link';
import { Act } from '@/components/client';
import { Bar, EX, ExpenseBtn, Head, In, NodeTable, Per, PL, Sec, Table, Tag, type Tone } from '@/components/ui';
import { got, KINDS, left, md, sum, wan, yuan, type Kind } from '@/lib/rules';
import { page } from '@/lib/session';
import { view } from '@/lib/view';
export default async function Page({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const s = await page('cash'), v = view(s), f = (await searchParams).f ?? 'todo', T = s.T, normal = v.open.filter(x => v.st(x) !== '逾期').sort((a, b) => a.n.invoiced! - b.n.invoiced!);
  const due = (a: number, b: number) => sum(v.open.filter(x => { const d = x.n.invoiced! + s.term - T; return d >= a && d < b; }), x => left(x.n)), adv = s.expenses.filter(x => x.advance && x.status === 'approved');
  const list = f === 'todo' ? [...v.late, ...v.toInvoice, ...normal] : f === 'paid' ? v.items.filter(x => v.st(x) === '已到账') : v.items;
  const top: [string, number, Tone][] = [['已逾期', sum(v.late, x => left(x.n)), 'red'], ['30 天内到期', due(0, 31), 'blu'], ['30 天后到期', due(31, 9999), 'pri'], ['待开票', sum(v.toInvoice, x => x.n.amount), 'amb']];
  return <><Head t="合同回款" s={`开票后 ${s.term} 天未到账算逾期`}>{s.caps.admin && <Act op="term" label="修改账期" title="修改账期"><In l="开票后多少天算逾期" n="days" type="number" v={s.term} min={1} max={365} step="1" /></Act>}</Head>
    <div className="g g4">{top.map(([l, n, c]) => <div className="card" key={l}><Tag c={c}>{l}</Tag><div style={{ fontSize: 26, fontWeight: 700, marginTop: 8 }}>{wan(n)}</div></div>)}</div>
    <Sec t="按收款方式看"><div className="g g3" style={{ margin: 0 }}>{(Object.keys(KINDS) as Kind[]).map(k => { const l = v.items.filter(x => x.n.kind === k), t = sum(l, x => x.n.amount), c = sum(l, x => got(x.n)); return <div key={k}><div className="top" style={{ marginBottom: 6 }}><h3>{KINDS[k]}</h3><span className="mut">{wan(c)} / {wan(t)}</span></div><Bar v={t ? c / t : 0} c="blu" /></div>; })}</div></Sec>
    <div className="chips">{[['todo', '待处理'], ['paid', '已到账'], ['all', '全部']].map(([k, t]) => <Link key={k} className="btn" scroll={false} aria-current={f === k ? 'true' : undefined} href={`/cash?f=${k}`}>{t}</Link>)}</div>
    <Sec t={`收款节点 ${list.length}`}><NodeTable list={list} s={s} v={v} withProject /></Sec>
    <Sec t="费用与代垫" x={<ExpenseBtn s={s} />}><p className="mut">还有 {yuan(sum(adv, x => x.amount))}代垫款没向申办方收回。代垫款单独记，不算收入和回款进度。</p>
      <Table h={['项目', '内容', '经手人', '日期', '金额', '状态', '']} rows={s.expenses.map(x => ({ k: x.id, c: [<PL key="p" p={v.P(x.projectId)} />, <span key="t">{x.text} {x.advance && <Tag>代垫</Tag>}</span>, <Per key="w" n={v.W(x.personId)?.name} />, md(x.on), yuan(x.amount), <Tag key="s" c={EX[x.status][1]}>{EX[x.status][0]}</Tag>,
        <div key="b" className="bar">{x.status === 'pending' && s.caps.admin && <><Act op="expense.set" label="批准" className="q" values={{ id: x.id, to: 'approved' }} /><Act op="expense.set" label="退回" className="linky" title="退回费用" submit="确认退回" values={{ id: x.id, to: 'rejected' }}><p>{x.text}，{yuan(x.amount)}</p></Act></>}{x.advance && x.status === 'approved' && <Act op="expense.set" label="标记收回" className="q" title="代垫款已收回" submit="确认收回" values={{ id: x.id, to: 'recovered' }}><p>{x.text}，{yuan(x.amount)}</p></Act>}</div>] }))} /></Sec></>;
}
