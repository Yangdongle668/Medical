import { pool, type Q } from './db.ts';
import type { Me } from './auth.ts';
import { today, toDay, type Assignment, type Person, type PlanVisit, type Project, type Visit } from './rules.ts';

export type Issue = { id: number; projectId: number; ownerId: number; text: string; source: string; due: number; closed: number | null; resolution: string };
export type Task = { id: number; projectId: number; ownerId: number; text: string; due: number };
export type Monitor = { id: number; projectId: number; kind: string; on: number; report: string };
export type Expense = { id: number; projectId: number; personId: number; text: string; amount: number; on: number; advance: boolean; status: 'pending' | 'approved' | 'rejected' | 'recovered' };
export type Subject = { id: number; projectId: number; planId: number; code: string; baseline: number; withdrawn: number | null };
export type Plan = { id: number; projectId: number; version: number; note: string; visits: PlanVisit[] };
export type Caps = { money: boolean; admin: boolean; clinical: boolean; enroll: boolean; monitor: boolean; lead: boolean };
export type State = {
  me: Me; caps: Caps; T: number; term: number; tier: boolean; team: number[];
  people: Person[]; projects: Project[]; asg: Assignment[]; plans: Plan[]; subjects: Subject[]; visits: Visit[];
  issues: Issue[]; tasks: Task[]; monitors: Monitor[]; expenses: Expense[];
};

/**
 * 权限只在这里判一次：能看哪些项目、能不能看钱。
 * 页面拿到的 State 已经裁剪过，没有权限的数据根本不会离开这个函数。
 * 写操作（ops.ts）用同一个 scope 校验目标。
 */
export async function scope(q: Q, me: Me) {
  const set = (await q.query(`select term_days, lead_tier from setting`)).rows[0];
  const reports = set.lead_tier && me.role === 'crc' ? (await q.query(`select id from person where lead_id=$1 and active`, [me.id])).rows.map(r => r.id as number) : [];
  // 实习生跟着带教走：带教自己的、组员带的，都算进小组
  const interns = me.role === 'crc' ? (await q.query(`select id from person where mentor_id = any($1) and active`, [[me.id, ...reports]])).rows.map(r => r.id as number) : [];
  const team = [me.id, ...reports, ...interns];
  const ids: number[] = me.role === 'boss' || me.role === 'finance' ? (await q.query(`select id from project`)).rows.map(r => r.id)
    : me.role === 'sponsor' ? (await q.query(`select id from project where sponsor_id=$1`, [me.sponsorId])).rows.map(r => r.id)
    : (await q.query(`select distinct project_id id from assignment where to_on is null and person_id = any($1)`, [team])).rows.map(r => r.id);
  const r = me.role, caps: Caps = {
    money: r === 'boss' || r === 'finance', admin: r === 'boss',
    clinical: r !== 'finance' && r !== 'sponsor', enroll: r === 'boss' || r === 'crc',
    monitor: r === 'boss' || r === 'cra', lead: reports.length > 0,
  };
  return { ids, team, caps, term: set.term_days as number, tier: set.lead_tier as boolean };
}
export type Scope = Awaited<ReturnType<typeof scope>>;

const d = (s: string | null) => s === null ? null : toDay(s);

export async function loadState(me: Me): Promise<State> {
  const q = pool() as unknown as Q, s = await scope(q, me), { ids, caps } = s, all = <T extends Record<string, any>>(sql: string, args: unknown[] = [ids]) => q.query<T>(sql, args).then(r => r.rows);
  const sp = me.role === 'sponsor', none = Promise.resolve([] as any[]), clin = caps.clinical || sp;
  const [pr, nd, rc, pe, as, pl, su, vi, is, ta, mo, ex] = await Promise.all([
    all(`select p.*, s.name sponsor from project p join sponsor s on s.id=p.sponsor_id where p.id = any($1) order by p.id`),
    caps.money ? all(`select * from node where project_id = any($1) and not voided order by id`) : none,
    caps.money ? all(`select r.* from receipt r join node n on n.id=r.node_id where n.project_id = any($1) and not r.voided order by r.received_on`) : none,
    sp ? none : all(`select id,login,name,role,lead_id,mentor_id,monthly_cost,gcp_expiry,active from person where role<>'sponsor' order by id`, []),
    sp ? none : all(`select * from assignment where project_id = any($1) order by project_id, from_on, id`),
    caps.clinical ? all(`select * from plan where project_id = any($1) order by version`) : none,
    caps.clinical ? all(`select * from subject where project_id = any($1) and not voided order by id`) : none,
    clin ? all(`select v.*, s.project_id, s.code from visit v join subject s on s.id=v.subject_id where s.project_id = any($1) and not s.voided and (s.withdrawn_on is null or v.done_on is not null) order by v.win_end, v.id`) : none,
    clin ? all(`select * from issue where project_id = any($1) order by due, id`) : none,
    sp ? none : all(`select * from task where project_id = any($1) and done_on is null and ($2 or owner_id = any($3)) order by due, id`, [ids, caps.admin, s.team]),
    caps.clinical ? all(`select * from monitor where project_id = any($1) order by planned_on, id`) : none,
    sp ? none : all(`select * from expense where project_id = any($1) and ($2 or person_id = $3) order by id desc`, [ids, caps.money, me.id]),
  ]);
  return {
    me, caps, T: today(), term: s.term, tier: s.tier, team: s.team,
    people: pe.map(w => ({ id: w.id, login: caps.admin ? w.login : '', name: w.name, role: w.role, leadId: w.lead_id, mentorId: w.mentor_id, cost: caps.money ? w.monthly_cost : 0, gcp: caps.admin || s.team.includes(w.id) ? d(w.gcp_expiry) : null, active: w.active })),
    projects: pr.map(p => ({
      id: p.id, name: p.name, sponsor: p.sponsor, site: p.site, type: p.type, stage: p.stage, target: p.target, enrolled: p.enrolled, start: toDay(p.start_on),
      nodes: nd.filter(n => n.project_id === p.id).map(n => ({
        id: n.id, kind: n.kind, name: n.name, trig: n.trig, val: n.val, amount: n.amount, invoiced: d(n.invoiced_on), invoiceNo: n.invoice_no ?? '',
        receipts: rc.filter(r => r.node_id === n.id).map(r => ({ id: r.id, amount: r.amount, on: toDay(r.received_on) })),
      })),
    })),
    asg: as.map(a => ({ id: a.id, projectId: a.project_id, personId: a.person_id, fte: a.fte, from: toDay(a.from_on), to: d(a.to_on) })),
    plans: pl.map(p => ({ id: p.id, projectId: p.project_id, version: p.version, note: p.note, visits: p.visits })),
    subjects: su.map(x => ({ id: x.id, projectId: x.project_id, planId: x.plan_id, code: x.code, baseline: toDay(x.baseline), withdrawn: d(x.withdrawn_on) })),
    visits: vi.map(v => ({ id: v.id, subjectId: v.subject_id, projectId: v.project_id, code: v.code, seq: v.seq, name: v.name, due: toDay(v.due), start: toDay(v.win_start), end: toDay(v.win_end), done: d(v.done_on), confirmed: v.confirmed, reason: sp ? '' : v.reason })),
    issues: is.map(i => ({ id: i.id, projectId: i.project_id, ownerId: i.owner_id, text: sp ? '' : i.text, source: i.source, due: toDay(i.due), closed: d(i.closed_on), resolution: sp ? '' : i.resolution })),
    tasks: ta.map(t => ({ id: t.id, projectId: t.project_id, ownerId: t.owner_id, text: t.text, due: toDay(t.due) })),
    monitors: mo.map(m => ({ id: m.id, projectId: m.project_id, kind: m.kind, on: toDay(m.planned_on), report: m.report })),
    expenses: ex.map(e => ({ id: e.id, projectId: e.project_id, personId: e.person_id, text: e.text, amount: e.amount, on: toDay(e.spent_on), advance: e.advance, status: e.status })),
  };
}
