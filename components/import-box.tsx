'use client';
import { useRef, useState, useTransition } from 'react';
import { act } from '@/app/actions';
import { SHEETS, type Sheet } from '@/lib/import';
/** 从 Excel 复制整块粘贴进来，先检查再导入。有一行不对就整批不导 */
export function ImportBox() {
  const dlg = useRef<HTMLDialogElement>(null), [k, setK] = useState<Sheet>('projects'), [text, setText] = useState(''), [r, setR] = useState<{ ok: boolean; msg: string; dry?: boolean } | null>(null), [busy, go] = useTransition(), sh = SHEETS[k];
  const run = (dry: boolean) => go(async () => { const fd = new FormData(); fd.set('text', text); if (dry) fd.set('dry', '1'); try { const x = await act('import.' + k, fd); setR({ ...x, dry }); if (x.ok && !dry) setText(''); } catch { setR({ ok: false, msg: '网络不通，没有保存，请重试' }); } });
  const copy = async () => { try { await navigator.clipboard.writeText([sh.cols, sh.sample].map(x => x.join('\t')).join('\n')); setR({ ok: true, msg: '表头和示例已复制，粘贴到 Excel 里照着填' }); } catch { setR({ ok: false, msg: '复制失败，请照下面的表头自己建一个表' }); } };
  return <><button type="button" onClick={() => { setR(null); dlg.current?.showModal(); }}>从 Excel 导入</button><dialog ref={dlg} style={{ width: 'min(860px, calc(100vw - 24px))' }}><h2>从 Excel 导入</h2>
    <div className="chips">{(Object.keys(SHEETS) as Sheet[]).map(x => <button type="button" key={x} aria-pressed={x === k} onClick={() => { setK(x); setText(''); setR(null); }}>{SHEETS[x].label}</button>)}</div>
    <p className="mut">在 Excel 里按下面的列顺序整理好，选中整块复制，粘贴到这里。已经存在的会自动跳过。{sh.tip}</p>
    <div className="scroll" style={{ marginBottom: 12 }}><table><thead><tr>{sh.cols.map(c => <th key={c}>{c}</th>)}</tr></thead><tbody><tr>{sh.sample.map((c, i) => <td key={i} style={{ whiteSpace: 'nowrap' }}><small>{c}</small></td>)}</tr></tbody></table></div>
    <textarea aria-label="粘贴内容" rows={7} wrap="off" value={text} onChange={e => { setText(e.target.value); setR(null); }} placeholder="在这里粘贴" />
    {r && <div className={r.ok ? 'okk' : 'err'} role="status" style={{ whiteSpace: 'pre-wrap', marginTop: 12, maxHeight: 220, overflow: 'auto' }}>{r.msg}</div>}
    <div className="bar" style={{ marginTop: 12 }}>{r?.ok && r.dry ? <button className="p" disabled={busy} onClick={() => run(false)}>{busy ? '正在导入' : '确认导入'}</button> : <button className="p" disabled={busy || !text.trim()} onClick={() => run(true)}>{busy ? '正在检查' : '检查'}</button>}<button type="button" onClick={copy}>复制表头和示例</button><button type="button" onClick={() => dlg.current?.close()}>关闭</button></div></dialog></>;
}
