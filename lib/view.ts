/** 页面共用的派生数据 */
import type { State } from './state.ts';
import { earnedOf, left, loadOf, nodeState, overdueDays, paidOf, sum, totalOf, visitState, workProgress, type PayNode, type Project, type Visit } from './rules.ts';

export type Item = { p: Project; n: PayNode };
export function view(s: State) {
  const P = (id: number) => s.projects.find(p => p.id === id)!, W = (id: number) => s.people.find(w => w.id === id);
  const active = (pid: number) => s.asg.filter(a => a.projectId === pid && a.to === null);
  const ownerOf = (pid: number) => { const l = active(pid).map(a => W(a.personId)!).filter(w => w.role !== 'intern'); return l.find(w => w.role === 'crc') ?? l.find(w => w.role === 'cra') ?? l[0]; };
  const items: Item[] = s.projects.flatMap(p => p.nodes.map(n => ({ p, n }))), st = (x: Item) => nodeState(x.p, x.n, s.T, s.term);
  const work = (p: Project) => workProgress(p, s.visits), paid = (p: Project) => { const t = totalOf(p); return t ? paidOf(p) / t : 0; };
  const pending = s.visits.filter(v => !v.confirmed), vs = (v: Visit) => visitState(v, s.T), my = new Set(s.asg.filter(a => a.personId === s.me.id && a.to === null).map(a => a.projectId));
  return {
    P, W, active, ownerOf, items, st, work, paid, vs, gap: (p: Project) => work(p) - paid(p),
    toInvoice: items.filter(x => st(x) === '待开票'), open: items.filter(x => x.n.invoiced !== null && left(x.n) > 0),
    late: items.filter(x => st(x) === '逾期').sort((a, b) => overdueDays(b.n, s.T, s.term) - overdueDays(a.n, s.T, s.term)),
    pending, load: (id: number) => loadOf(id, s.asg, s.projects), earned: (p: Project) => earnedOf(p, s.T),
    openIssues: s.issues.filter(i => i.closed === null),
    todo: {
      visits: pending.filter(v => my.has(v.projectId) && vs(v) !== 'later' && !(s.me.role === 'intern' && vs(v) === 'confirm') && s.me.role !== 'cra'),
      tasks: s.tasks.filter(t => t.ownerId === s.me.id), issues: s.issues.filter(i => i.closed === null && i.ownerId === s.me.id),
    },
    money: { total: sum(s.projects, totalOf), paid: sum(s.projects, paidOf) },
  };
}
export type View = ReturnType<typeof view>;
