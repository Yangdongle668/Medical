import Link from 'next/link';
import { Search } from '@/components/client';
import { ImportBox } from '@/components/import-box';
import { NewProject } from '@/components/new-project';
import { Bar, Dual, Head, Per, PL, Stage, Table, Tag } from '@/components/ui';
import { STAGES } from '@/lib/rules';
import { page } from '@/lib/session';
import { view } from '@/lib/view';
export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string; stage?: string }> }) {
  const s = await page('projects'), v = view(s), sp = await searchParams, q = String(sp.q ?? ''), st = String(sp.stage ?? ''), money = s.caps.money;
  const base = s.projects.filter(p => [p.name, p.sponsor, p.site, v.ownerOf(p.id)?.name].join(' ').includes(q)), l = base.filter(p => st === '' || p.stage === Number(st));
  return <><Head t="项目" s={`${l.length} 个项目${q ? `，搜索“${q}”` : ''}`}><Search value={q} stage={st} />{s.caps.admin && <ImportBox />}<NewProject s={s} v={v} /></Head>
    <div className="chips">{([['', '全部', base.length], ...STAGES.map((x, i) => [String(i), x, base.filter(p => p.stage === i).length])] as [string, string, number][]).map(([k, t, n]) => <Link key={k} className="btn" aria-current={k === st ? 'true' : undefined} href={{ pathname: '/projects', query: { ...(q && { q }), ...(k && { stage: k }) } }}>{t} {n}</Link>)}</div>
    <section><Table h={['项目', '申办方', '类型', '阶段', '入组', money ? '工作与回款' : '工作进度', '负责人']} e="没有符合条件的项目" rows={l.map(p => ({ k: p.id, c: [<div key="n"><PL p={p} /><br /><small>{p.site}</small></div>, p.sponsor, p.type === 'SMO+CRO' ? <Tag key="t" c="amb">{p.type}</Tag> : p.type, <Stage key="s" p={p} />, <div key="e" style={{ minWidth: 80 }}>{p.enrolled} / {p.target}<Bar v={p.enrolled / p.target} /></div>, <Dual key="d" p={p} v={v} money={money} />, <Per key="o" n={v.ownerOf(p.id)?.name} />] }))} /></section></>;
}
