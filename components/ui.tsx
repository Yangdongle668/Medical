import type { ReactNode } from 'react';
import Link from 'next/link';
import { Act } from './client';
import { Icon } from './icon';
import type { Issue, State } from '@/lib/state';
import type { Item, View } from '@/lib/view';
import { got, KINDS, left, md, overdueDays, pct, STAGES, toIso, wan, yuan, type Project, type Visit } from '@/lib/rules';

export type Tone = 'pri' | 'blu' | 'amb' | 'red' | 'mut';
export const Tag = ({ c = 'mut', children }: { c?: Tone; children: ReactNode }) => <span className={`tag t-${c}`}>{children}</span>;
export const hue = (s: string) => (['pri', 'blu', 'amb'] as const)[[...s].reduce((a, c) => a + c.charCodeAt(0), 0) % 3];
export const Av = ({ n, s }: { n: string; s?: boolean }) => <span className={`av ${s ? 's' : ''} t-${hue(n)}`} aria-hidden="true">{[...n].at(-1)}</span>;
export const Per = ({ n }: { n?: string }) => n ? <span className="pw"><Av n={n} s />{n}</span> : <span className="mut">未派工</span>;
export const Sec = ({ t, x, children }: { t: ReactNode; x?: ReactNode; children: ReactNode }) => <section><div className="top"><h2>{t}</h2>{x}</div>{children}</section>;
export const Head = ({ t, s, children }: { t: ReactNode; s?: ReactNode; children?: ReactNode }) => <div className="hd"><div><h1>{t}</h1>{s && <p className="mut">{s}</p>}</div><div className="bar">{children}</div></div>;
export const None = ({ children }: { children: ReactNode }) => <p className="mut">{children}</p>;
export const Bar = ({ v, c = '' }: { v: number; c?: string }) => <div className="pb"><i className={c} style={{ width: `${Math.max(0, Math.min(100, v * 100))}%` }} /></div>;
export const Row = ({ t, s, x, l }: { t: ReactNode; s: ReactNode; x?: ReactNode; l?: ReactNode }) => <div className="row">{l}<div className="f"><h3>{t}</h3><small>{s}</small></div>{x && <div className="bar">{x}</div>}</div>;
export const Figs = ({ a }: { a: [ReactNode, string, string?][] }) => <div className="k4">{a.map(([v, l, c]) => <div key={l}><small>{l}</small><b className={c}>{v}</b></div>)}</div>;
export const Stage = ({ p }: { p: Project }) => <Tag c={(['mut', 'amb', 'pri', 'blu', 'amb', 'mut'] as const)[p.stage]}>{STAGES[p.stage]}</Tag>;
export const PL = ({ p }: { p: Project }) => <Link href={`/projects/${p.id}`}><b style={{ fontWeight: 500 }}>{p.name}</b></Link>;
export function Table({ h, rows, e = '暂无记录' }: { h: string[]; rows: { k: string | number; c: ReactNode[] }[]; e?: string }) {
  if (!rows.length) return <None>{e}</None>;
  return <table className="stack"><thead><tr>{h.map((x, i) => <th key={i}>{x}</th>)}</tr></thead><tbody>{rows.map(r => <tr key={r.k}>{r.c.map((c, i) => <td key={i} data-l={h[i]}>{c}</td>)}</tr>)}</tbody></table>;
}
export function Dual({ p, v, money }: { p: Project; v: View; money: boolean }) {
  const w = v.work(p), c = v.paid(p), bad = w - c > 0.2;
  return <div className="du"><div><span>工作</span><Bar v={w} /><span>{pct(w)}</span></div>{money && <div><span>回款</span><Bar v={c} c={bad ? 'red' : 'blu'} /><span className={bad ? 'red' : ''}>{pct(c)}</span></div>}</div>;
}

/* ---------- 表单字段 ---------- */
export const In = ({ l, n, type = 'text', v, req = true, ...r }: { l: string; n: string; type?: string; v?: string | number; req?: boolean; min?: string | number; max?: string | number; step?: string; maxLength?: number; pattern?: string; autoComplete?: string }) => <label>{l}<input name={n} type={type} defaultValue={v} required={req} {...r} /></label>;
export const Area = ({ l, n, v, rows = 5 }: { l: string; n: string; v?: string; rows?: number }) => <label>{l}<textarea name={n} rows={rows} defaultValue={v} required /></label>;
export const Sel = ({ l, n, o, v }: { l: string; n: string; o: [string | number, string][]; v?: string | number }) => <label>{l}<select name={n} defaultValue={v}>{o.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</select></label>;
export const DateIn = ({ T, l, n, past, v }: { T: number; l: string; n: string; past?: boolean; v?: number }) => <In l={l} n={n} type="date" v={toIso(v ?? T)} max={past ? toIso(T) : undefined} />;
export const Why = ({ l = '原因' }: { l?: string }) => <In l={l} n="why" maxLength={200} />;
export const projOpts = (l: Project[]): [number, string][] => l.map(p => [p.id, p.name]);

/* ---------- 业务组件 ---------- */
export const InvoiceBtn = ({ x, T, label = '登记开票' }: { x: Item; T: number; label?: string }) => <Act op="node.invoice" label={label} className="q" title="登记开票" submit="确认开票" values={{ id: x.n.id }}><p>{x.p.name}，{x.n.name}，{yuan(x.n.amount)}</p><DateIn T={T} l="开票日期" n="on" past /><In l="发票号（可不填）" n="invoiceNo" req={false} maxLength={40} /></Act>;
export const PayBtn = ({ x, T, label = '登记到账' }: { x: Item; T: number; label?: string }) => <Act op="node.pay" label={label} className="q" title="登记到账" submit="确认到账" values={{ id: x.n.id }}><p>{x.p.name}，{x.n.name}，还差 {yuan(left(x.n))}</p><In l="到账金额（元），可以分次登记" n="amount" type="number" v={left(x.n)} min="0.01" max={left(x.n)} step="0.01" /><DateIn T={T} l="到账日期" n="on" past /></Act>;
export function NodeTable({ list, s, v, withProject }: { list: Item[]; s: State; v: View; withProject?: boolean }) {
  const KT = { ms: 'pri', case: 'blu', pm: 'amb' } as const, ST = { 逾期: 'red', 待开票: 'amb', 已到账: 'pri', 已开票: 'blu', 部分到账: 'blu', 未达成: 'mut' } as const;
  return <Table h={[...(withProject ? ['项目'] : []), '收款节点', '方式', '金额', '状态', '']} e="没有这类收款节点" rows={list.map(x => {
    const st = v.st(x), n = x.n;
    return { k: n.id, c: [...(withProject ? [<div key="p"><PL p={x.p} /><br /><small>{x.p.sponsor}</small></div>] : []), n.name, <Tag key="k" c={KT[n.kind]}>{KINDS[n.kind]}</Tag>,
      <div key="a"><b>{wan(n.amount)}</b>{got(n) > 0 && left(n) > 0 && <><br /><small>已到 {wan(got(n))}</small></>}</div>,
      <div key="s"><Tag c={ST[st]}>{st === '逾期' ? `逾期 ${overdueDays(n, s.T, s.term)} 天` : st}</Tag>{n.invoiced !== null && st !== '已到账' && <small> {md(n.invoiced)} 开票</small>}{n.receipts.map(r => <span key={r.id} style={{ display: 'block' }}><small>{md(r.on)} 到账 {wan(r.amount)}</small>{!withProject && <Act op="receipt.void" label="作废" className="linky" title="作废到账记录" submit="确认作废" values={{ id: r.id }}><p>{n.name}，{yuan(r.amount)}</p><Why /></Act>}</span>)}</div>,
      <div key="b" className="bar">{st === '待开票' && <InvoiceBtn x={x} T={s.T} />}{n.invoiced !== null && left(n) > 0 && <PayBtn x={x} T={s.T} />}
        {!withProject && n.invoiced !== null && !n.receipts.length && <Act op="node.uninvoice" label="撤销开票" className="linky" title="撤销开票" submit="确认撤销" values={{ id: n.id }}><Why /></Act>}
        {!withProject && n.invoiced === null && s.caps.admin && <Act op="node.edit" label="变更" className="linky" title="合同变更" submit="确认变更" values={{ id: n.id }}><p>{n.name}，现在是 {yuan(n.amount)}</p><In l="新金额（元）" n="amount" type="number" v={n.amount} min="0.01" step="0.01" /><label className="ck"><input type="checkbox" name="drop" value="1" />取消这个收款节点</label><Why l="变更原因" /></Act>}</div>] };
  })} />;
}
export const doneForm = (x: Visit, T: number) => <><p>窗口 {toIso(x.start)} 至 {toIso(x.end)}</p><DateIn T={T} l="实际访视日期" n="on" past /><In l="窗口外的原因（日期在窗口外时必填，会记为方案偏离）" n="why" req={false} maxLength={200} /></>;
export function VisitRow({ x, s, v }: { x: Visit; s: State; v: View }) {
  const st = v.vs(x), T = s.T, rest = x.end - T, canDo = ['boss', 'crc', 'intern'].includes(s.me.role);
  return <Row t={<>{x.code} {x.name}　{st === 'confirm' ? <Tag c="blu">待带教确认</Tag> : st === 'over' ? <Tag c="red">超窗 {-rest} 天</Tag> : st === 'open' ? <Tag c={rest < 3 ? 'amb' : 'pri'}>{rest === 0 ? '今天截止' : `还剩 ${rest} 天`}</Tag> : <Tag>{x.start - T} 天后开始</Tag>}</>}
    s={<>{v.P(x.projectId).name}，窗口 {md(x.start)} 至 {md(x.end)}{x.reason && `，窗口外原因：${x.reason}`}</>}
    x={st === 'confirm' ? s.caps.enroll && <Act op="visit.confirm" label="确认" className="q" values={{ id: x.id }} /> : st !== 'later' && canDo && <Act op="visit.done" label="完成" className="q" title={`完成 ${x.code} ${x.name}`} submit="确认完成" values={{ id: x.id }}>{doneForm(x, T)}</Act>} />;
}
export const IssueRow = ({ i, s, v }: { i: Issue; s: State; v: View }) => <Row t={<>{i.text}　{i.due < s.T ? <Tag c="red">逾期 {s.T - i.due} 天</Tag> : <Tag>{md(i.due)} 前</Tag>}</>} s={`${v.P(i.projectId).name}，${v.W(i.ownerId)?.name}负责，来自${i.source}`} x={s.me.role !== 'intern' && <Act op="issue.close" label="关闭" className="q" title="关闭问题" submit="确认关闭" values={{ id: i.id }}><p>{i.text}</p><Area l="处理结果" n="resolution" rows={3} /></Act>} />;
export function EnrollBtn({ s, p }: { s: State; p?: Project }) {
  const l = p ? [p] : s.projects.filter(x => x.stage === 2 && x.enrolled < x.target && s.plans.some(k => k.projectId === x.id));
  if (!l.length) return null;
  const each = s.plans.some(k => k.projectId === l[0].id);
  return <Act op="enroll" label="登记入组" className="p" title="登记入组" submit="登记">{p ? <input type="hidden" name="project" value={p.id} /> : <Sel l="项目" n="project" o={projOpts(l)} />}
    {each ? <><DateIn T={s.T} l="入组或基线日期" n="baseline" past /><In l="受试者编号（留空自动生成，不要填姓名）" n="code" req={false} maxLength={20} pattern="[A-Za-z0-9\-]+" /></> : <In l="新增入组例数" n="count" type="number" v={1} min={1} step="1" />}</Act>;
}
export const ExpenseBtn = ({ s }: { s: State }) => s.projects.length ? <Act op="expense.add" label="登记费用" title="登记费用" submit="提交"><Sel l="项目" n="project" o={projOpts(s.projects)} /><In l="内容" n="text" maxLength={60} /><In l="金额（元）" n="amount" type="number" min="0.01" step="0.01" /><DateIn T={s.T} l="发生日期" n="on" past /><Sel l="性质" n="nature" o={[['cost', '项目成本，如差旅'], ['advance', '代垫款，之后向申办方收回']]} /></Act> : null;
export const IssueBtn = ({ s, p }: { s: State; p?: Project }) => <Act op="issue.add" label="记录问题" className={p ? '' : 'p'} title="记录问题" submit="记录">{p ? <input type="hidden" name="project" value={p.id} /> : <Sel l="项目" n="project" o={projOpts(s.projects)} />}<Area l="问题描述" n="text" rows={3} /><Sel l="来源" n="source" o={['申办方监查', '本公司监查', '自查', '稽查或视察'].map(x => [x, x])} /><DateIn T={s.T} l="整改期限" n="due" v={s.T + 7} /><p className="mut">会自动进入该项目负责人的待办。</p></Act>;
export const Ico = ({ n, c }: { n: string; c: Tone }) => <span className={`av t-${c}`}><Icon n={n} /></span>;
export const EX: Record<string, [string, Tone]> = { pending: ['待审批', 'amb'], approved: ['已批准', 'blu'], rejected: ['已退回', 'red'], recovered: ['已收回', 'pri'] };
