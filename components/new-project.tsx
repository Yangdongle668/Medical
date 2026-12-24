import { Act, PlanField, TermsFields } from './client';
import { DateIn, In, Sel } from './ui';
import { pct } from '@/lib/rules';
import type { State } from '@/lib/state';
import type { View } from '@/lib/view';
export function NewProject({ s, v }: { s: State; v: View }) {
  if (!s.caps.admin) return null;
  const w = s.people.filter(x => x.active && ['crc', 'cra', 'boss'].includes(x.role)).sort((a, b) => v.load(a.id) - v.load(b.id));
  return <Act op="project.create" label="新建项目" className="p" title="新建项目" submit="创建">
    <In l="项目名称" n="name" maxLength={60} /><div className="f2"><In l="申办方" n="sponsor" maxLength={60} /><In l="中心与科室" n="site" maxLength={60} /><Sel l="类型" n="type" o={[['SMO', 'SMO：派 CRC'], ['CRO', 'CRO：做监查'], ['SMO+CRO', '两者都做']]} /><In l="目标入组数" n="target" type="number" v={20} min={1} step="1" /><DateIn T={s.T} l="签约日期" n="start" past /><span />
      <Sel l="负责人（SMO 选 CRC，CRO 选 CRA）" n="owner" o={[['', '暂不派工'], ...w.map(x => [x.id, `${x.name}（负荷 ${pct(v.load(x.id))}）`] as [number, string])]} /><In l="投入比例（%）" n="fte" type="number" v={30} min={5} max={100} step="1" /></div>
    <PlanField optional /><TermsFields /></Act>;
}
