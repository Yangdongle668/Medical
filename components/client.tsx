'use client';
import { useRef, useState, useTransition, type FormEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { act } from '@/app/actions';
import { buildNodes, PLAN_TEMPLATES, sum, wan } from '@/lib/rules';
import { Icon } from './icon';
import { NAV, type Tab } from '@/lib/nav';

let timer: ReturnType<typeof setTimeout>;
function toast(m: string) { const e = document.getElementById('toast'); if (!e) return; e.textContent = m; clearTimeout(timer); timer = setTimeout(() => { e.textContent = ''; }, 6000); }

type P = { op: string; label: ReactNode; title?: string; submit?: string; className?: string; values?: Record<string, string | number>; children?: ReactNode; aria?: string };
/** 按钮 + 弹窗表单。没有 title 时点一下直接执行。出错时保留已填内容。 */
export function Act({ op, label, title, submit = '保存', className = '', values = {}, children, aria }: P) {
  const router = useRouter();
  const dlg = useRef<HTMLDialogElement>(null), [busy, go] = useTransition(), [open, setOpen] = useState(false), [err, setErr] = useState(''), [keep, setKeep] = useState('');
  const run = (fd: FormData) => go(async () => {
    for (const [k, v] of Object.entries(values)) if (!fd.has(k)) fd.set(k, String(v));
    let r; try { r = await act(op, fd); } catch { r = { ok: false as const, msg: '网络不通，没有保存，请重试' }; }
    if (!r.ok) { if (title) setErr(r.msg); else toast(r.msg); return; }
    if (r.keep) { setKeep(r.msg); return; }
    dlg.current?.close(); toast(r.msg);
  });
  if (!title) return <button className={className} disabled={busy} aria-label={aria} onClick={() => run(new FormData())}>{label}</button>;
  return <>
    <button type="button" className={className} aria-label={aria} onClick={() => { setErr(''); setKeep(''); setOpen(true); dlg.current?.showModal(); }}>{label}</button>
    <dialog ref={dlg} onClose={() => { setOpen(false); if (keep) router.refresh(); }}>{open && <>
      <h2>{title}</h2>
      {keep ? <><div className="okk" role="status">{keep}</div><div className="bar"><Copy text={keep} /><button className="p" onClick={() => dlg.current?.close()}>我已记下，关闭</button></div></> :
        <form onInput={() => err && setErr('')} onSubmit={(e: FormEvent<HTMLFormElement>) => { e.preventDefault(); run(new FormData(e.currentTarget)); }}>
          {children}
          {err && <div className="err" role="alert">{err}</div>}
          <div className="bar"><button className="p" disabled={busy}>{busy ? '正在保存' : submit}</button><button type="button" onClick={() => dlg.current?.close()}>取消</button></div>
        </form>}
    </>}</dialog>
  </>;
}

export function More({ items, n = 6 }: { items: ReactNode[]; n?: number }) {
  const [all, set] = useState(false);
  return <>{all ? items : items.slice(0, n)}{!all && items.length > n && <div style={{ paddingTop: 12 }}><button onClick={() => set(true)}>显示全部 {items.length} 条</button></div>}</>;
}

export function Nav({ tabs, badge }: { tabs: Tab[]; badge: number }) {
  const path = usePathname().split('/')[1];
  return <nav aria-label="主导航">{tabs.map(t => <Link key={t} href={'/' + t} aria-current={path === t ? 'page' : undefined}><Icon n={t} />{NAV[t][0]}{t === 'tasks' && badge > 0 && <em>{badge}</em>}</Link>)}</nav>;
}
export function BottomNav({ tabs }: { tabs: Tab[] }) {
  const path = usePathname().split('/')[1], dlg = useRef<HTMLDialogElement>(null), main = tabs.length > 5 ? tabs.slice(0, 4) : tabs;
  return <><div id="bot">{main.map(t => <Link key={t} href={'/' + t} aria-current={path === t ? 'page' : undefined}><Icon n={t} />{NAV[t][1]}</Link>)}{tabs.length > 5 && <button onClick={() => dlg.current?.showModal()}><Icon n="more" />更多</button>}</div>
    <dialog ref={dlg}><h2>全部功能</h2><div className="more">{tabs.map(t => <Link key={t} href={'/' + t} onClick={() => dlg.current?.close()}><Icon n={t} />{NAV[t][0]}</Link>)}</div><div style={{ marginTop: 16 }}><button onClick={() => dlg.current?.close()}>关闭</button></div></dialog></>;
}

/** 改动即提交的开关和下拉框 */
export function Toggle({ op, on, children }: { op: string; on: boolean; children: ReactNode }) {
  const [busy, go] = useTransition();
  return <label className="sw"><input type="checkbox" role="switch" checked={on} disabled={busy} onChange={() => go(async () => { const fd = new FormData(); fd.set('on', on ? '0' : '1'); toast((await act(op, fd)).msg); })} /><span>{children}</span></label>;
}
export function Pick({ op, name, values, value, label, children }: { op: string; name: string; values: Record<string, string | number>; value: string; label: string; children: ReactNode }) {
  const [busy, go] = useTransition();
  return <select style={{ flex: 1 }} aria-label={label} value={value} disabled={busy} onChange={e => { const fd = new FormData(); for (const [k, v] of Object.entries(values)) fd.set(k, String(v)); fd.set(name, e.target.value); go(async () => { toast((await act(op, fd)).msg); }); }}>{children}</select>;
}
export function Go({ path, name, value, label, children }: { path: string; name: string; value: string; label: string; children: ReactNode }) {
  const r = useRouter();
  return <select className="fit" aria-label={label} value={value} onChange={e => r.push(`${path}?${name}=${encodeURIComponent(e.target.value)}`)}>{children}</select>;
}
export function Search({ value, stage }: { value: string; stage: string }) {
  const r = useRouter();
  return <form role="search" onSubmit={e => { e.preventDefault(); const q = String(new FormData(e.currentTarget).get('q') ?? '').trim(); r.push('/projects?' + new URLSearchParams({ ...(q && { q }), ...(stage && { stage }) })); }}><input className="fit" type="search" name="q" key={value} defaultValue={value} placeholder="搜索后按回车" aria-label="搜索项目、申办方、负责人" /></form>;
}
export function Copy({ text }: { text: string }) {
  return <button className="q" onClick={async () => { try { await navigator.clipboard.writeText(text); toast('已复制'); } catch { toast('复制失败，请手动选中文字复制'); } }}>复制</button>;
}

const N = ({ k, l, v, step = 'any', min = 0 }: { k: string; l: string; v?: string; step?: string; min?: number }) => <label>{l}<input name={k} type="number" min={min} step={step} defaultValue={v} inputMode="decimal" /></label>;
/** 收款条款：三种方式可以同时填，实时算合计 */
export function TermsFields({ change }: { change?: { target: number; month: number } }) {
  const box = useRef<HTMLDivElement>(null), [info, set] = useState('0 万');
  const calc = () => {
    const g = (n: string) => Number((box.current?.closest('form')?.elements.namedItem(n) as HTMLInputElement | null)?.value || 0), target = Math.min(100000, g('target'));
    const ns = buildNodes({ signed: g('signed'), started: g('started'), full: g('full'), closed: g('closed'), casePrice: g('casePrice'), caseEvery: g('caseEvery'), rate: g('rate'), heads: g('heads'), months: Math.min(120, g('months')), cycle: g('cycle') }, target, change?.target ?? 0, change?.month ?? 0);
    set(`${wan(sum(ns, n => n.amount) + g('extra'))}，${ns.length + (g('extra') ? 1 : 0)} 个收款节点`);
  };
  return <div ref={box} onInput={calc}>
    {!change && <><p><b>收款条款（金额单位：元）</b><br /><small>三种方式可以同时填，不用的留空</small></p>
      <fieldset><b>里程碑</b><div className="f2"><N k="signed" l="合同签署时付" /><N k="started" l="启动完成时付" /><N k="full" l="入组完成时付" /><N k="closed" l="关中心时付" /></div></fieldset></>}
    <fieldset><b>{change ? '追加入组例数' : '按入组例数'}</b><div className="f2">{change && <N k="target" l={`新的目标入组数（现在 ${change.target}）`} v={String(change.target)} step="1" min={change.target} />}<N k="casePrice" l="每例单价" /><N k="caseEvery" l="每满几例结算" v="5" step="1" min={1} /></div></fieldset>
    <fieldset><b>{change ? `追加按月按人（从第 ${change.month + 1} 个月起）` : '按月按人'}</b><div className="f2"><N k="rate" l="每人每月" /><N k="heads" l="人数" v="1" /><N k="months" l="服务月数" v="12" step="1" min={1} /><label>结算周期<select name="cycle"><option value="1">每月</option><option value="3">每季度</option></select></label></div></fieldset>
    {change && <fieldset><b>追加固定款项</b><div className="f2"><label>名称<input name="extraName" maxLength={40} /></label><N k="extra" l="金额" /><label>什么时候付<select name="extraStage"><option value="0">现在</option><option value="2">启动完成</option><option value="3">入组结束</option><option value="4">随访结束</option><option value="5">关中心</option></select></label></div></fieldset>}
    <p>{change ? '本次增加' : '合同额合计'} <b>{info}</b></p>
  </div>;
}
export function PlanField({ value = '', optional }: { value?: string; optional?: boolean }) {
  const [v, set] = useState(value);
  return <><label>访视计划模板<select defaultValue="" onChange={e => set(PLAN_TEMPLATES[e.target.value] ?? '')}><option value="">{optional ? '不管理逐例访视' : '不套用模板'}</option>{Object.keys(PLAN_TEMPLATES).map(k => <option key={k}>{k}</option>)}</select></label>
    <label className={optional && !v ? 'hidden' : ''}>每行一次访视：名称,第几天,可提前天数,可推后天数<textarea name="plan" rows={8} value={v} onChange={e => set(e.target.value)} /></label></>;
}
