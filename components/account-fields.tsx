'use client';
import { useState } from 'react';
import { ROLES, type Role } from '@/lib/rules';
type Opt = [number, string];
export type Acc = { id: number; name: string; login: string; role: Role; mentorId: number | null; cost: number; gcp: string };
const NOTE: Record<Role, string> = {
  boss: '全部权限，包括金额和账号管理。', finance: '看全部项目的合同和回款，看不到受试者。', crc: '只看分给自己的项目，看不到金额。',
  intern: '跟着带教老师做，完成的访视要带教确认。', cra: '只看分给自己的项目，负责监查，看不到金额。', sponsor: '只读，只能看自己公司的项目进展。',
};
/** 建账号和改账号共用。只显示这个角色用得到的格子 */
export function AccountFields({ acc, mentors, sponsors = [], self }: { acc?: Acc; mentors: Opt[]; sponsors?: Opt[]; self?: boolean }) {
  const [role, set] = useState<Role>(acc?.role ?? 'crc'), fixed = self || acc?.role === 'sponsor';
  const roles = (['crc', 'intern', 'cra', 'finance', 'boss', 'sponsor'] as Role[]).filter(r => !acc || r !== 'sponsor' || acc.role === 'sponsor'), m = mentors.filter(x => x[0] !== acc?.id);
  return <><div className="f2"><label>姓名<input name="name" required maxLength={20} defaultValue={acc?.name} /></label><label>登录名（小写字母、数字）<input name="login" required minLength={2} maxLength={30} pattern="[a-z0-9_.\-]+" autoCapitalize="none" autoComplete="off" defaultValue={acc?.login} /></label></div>
    <label>角色<select name="role" value={role} disabled={fixed} onChange={e => set(e.target.value as Role)}>{roles.map(r => <option key={r} value={r}>{r === 'sponsor' ? '申办方联系人' : ROLES[r]}</option>)}</select><small className="mut">{NOTE[role]}{self && '不能修改自己的角色。'}</small></label>
    {role === 'intern' && (m.length ? <label>带教老师<select name="mentor" defaultValue={acc?.mentorId ?? undefined}>{m.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</select></label> : <p className="mut">要先有一位 CRC，才能添加实习生。</p>)}
    {role === 'sponsor' && !acc && (sponsors.length ? <label>所属申办方<select name="sponsorId">{sponsors.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</select></label> : <p className="mut">还没有申办方。新建项目时填了申办方，这里才能选。</p>)}
    {role !== 'sponsor' && <div className="f2"><label>月成本（元，选填，算毛利用）<input name="cost" type="number" min="0.01" step="0.01" defaultValue={acc?.cost || ''} /></label>{role !== 'finance' && <label>GCP 证书到期日（选填）<input name="gcp" type="date" defaultValue={acc?.gcp} /></label>}</div>}</>;
}
