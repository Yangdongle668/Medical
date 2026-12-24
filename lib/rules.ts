/** 业务规则：全部是纯函数，日期用“天数”（1970-01-01 起）计算，金额单位是元。 */
export type Role = 'boss' | 'finance' | 'crc' | 'intern' | 'cra' | 'sponsor';
export type Kind = 'ms' | 'case' | 'pm';
export type Trig = 'stage' | 'enroll' | 'month';
export type NewNode = { kind: Kind; name: string; trig: Trig; val: number; amount: number };
export type Receipt = { id: number; amount: number; on: number };
export type PayNode = NewNode & { id: number; invoiced: number | null; invoiceNo: string; receipts: Receipt[] };
export type Project = { id: number; name: string; sponsor: string; site: string; type: 'SMO' | 'CRO' | 'SMO+CRO'; stage: number; target: number; enrolled: number; start: number; nodes: PayNode[] };
export type Person = { id: number; login: string; name: string; role: Role; leadId: number | null; mentorId: number | null; cost: number; gcp: number | null; active: boolean };
export type Assignment = { id: number; projectId: number; personId: number; fte: number; from: number; to: number | null };
export type Visit = { id: number; subjectId: number; projectId: number; code: string; seq: number; name: string; due: number; start: number; end: number; done: number | null; confirmed: boolean; reason: string };
export type PlanVisit = { name: string; day: number; before: number; after: number };

export const STAGES = ['签约', '启动', '入组', '随访', '关中心', '已结束'];
export const KINDS: Record<Kind, string> = { ms: '里程碑', case: '按入组例数', pm: '按月按人' };
export const ROLES: Record<Role, string> = { boss: '老板', finance: '财务', crc: 'CRC', intern: '实习生', cra: 'CRA', sponsor: '申办方' };

/* ---------- 日期 ---------- */
export const toDay = (iso: string) => Date.parse(iso + 'T00:00:00Z') / 864e5;
export const toIso = (d: number) => new Date(d * 864e5).toISOString().slice(0, 10);
export const md = (d: number) => toIso(d).slice(5).replace('-', '/');
/** 今天，按北京时间，不受服务器时区影响 */
export const today = (now = new Date()) => toDay(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(now));
export function addMonths(d: number, n: number) {
  const t = new Date(d * 864e5), y = t.getUTCFullYear(), m = t.getUTCMonth() + n;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return Date.UTC(y, m, Math.min(t.getUTCDate(), last)) / 864e5;
}

/* ---------- 金额 ---------- */
export const sum = <T>(a: T[], f: (x: T) => number) => Math.round(a.reduce((s, x) => s + f(x) * 100, 0)) / 100;
export const wan = (yuan: number) => (Math.round(yuan / 1000) / 10).toLocaleString('zh-CN') + ' 万';
export const yuan = (n: number) => n.toLocaleString('zh-CN', { maximumFractionDigits: 2 }) + ' 元';
export const pct = (n: number) => Math.round(n * 100) + '%';

/* ---------- 收款条款：一份合同可以混用三种方式 ---------- */
export type Terms = {
  signed?: number; started?: number; full?: number; closed?: number;
  casePrice?: number; caseEvery?: number;
  rate?: number; heads?: number; months?: number; cycle?: number;
};
/** 追加条款时，fromCase / fromMonth 表示从第几例、第几个月之后开始算 */
export function buildNodes(t: Terms, target: number, fromCase = 0, fromMonth = 0): NewNode[] {
  const out: NewNode[] = [], cent = (n: number) => Math.round(n * 100) / 100;
  const add = (kind: Kind, name: string, trig: Trig, val: number, amount: number) => { if (amount > 0) out.push({ kind, name, trig, val, amount: cent(amount) }); };
  add('ms', '合同签署', 'stage', 0, t.signed || 0);
  add('ms', '启动完成', 'stage', 2, t.started || 0);
  add('ms', '入组完成', 'enroll', target, t.full || 0);
  add('ms', '关中心', 'stage', 5, t.closed || 0);
  if (t.casePrice) {
    const every = Math.max(1, Math.floor(t.caseEvery || 1));
    for (let a = fromCase; a < target;) { const b = Math.min(target, a + every); add('case', `入组满 ${b} 例`, 'enroll', b, t.casePrice * (b - a)); a = b; }
  }
  if (t.rate) {
    const end = fromMonth + Math.max(1, Math.floor(t.months || 1)), cycle = Math.max(1, Math.floor(t.cycle || 1));
    for (let a = fromMonth; a < end;) { const b = Math.min(end, a + cycle); add('pm', b - a > 1 ? `第 ${a + 1} 至 ${b} 个月服务费` : `第 ${b} 个月服务费`, 'month', b, t.rate * (t.heads || 1) * (b - a)); a = b; }
  }
  return out;
}

export type NodeState = '未达成' | '待开票' | '已开票' | '部分到账' | '逾期' | '已到账';
export const reached = (p: Project, n: NewNode, T: number) =>
  n.trig === 'stage' ? p.stage >= n.val : n.trig === 'enroll' ? p.enrolled >= n.val : addMonths(p.start, n.val) <= T;
export const got = (n: PayNode) => sum(n.receipts, r => r.amount);
export const left = (n: PayNode) => Math.round((n.amount - got(n)) * 100) / 100;
export const overdueDays = (n: PayNode, T: number, term: number) => n.invoiced === null || left(n) <= 0 ? 0 : Math.max(0, T - n.invoiced - term);
export function nodeState(p: Project, n: PayNode, T: number, term: number): NodeState {
  if (n.invoiced === null) return reached(p, n, T) ? '待开票' : '未达成';
  if (left(n) <= 0) return '已到账';
  return overdueDays(n, T, term) > 0 ? '逾期' : got(n) > 0 ? '部分到账' : '已开票';
}
export const totalOf = (p: Project) => sum(p.nodes, n => n.amount);
export const paidOf = (p: Project) => sum(p.nodes, got);
/** 已达成收入。提前开了票的也算，否则“做完未收”会是负数 */
export const earnedOf = (p: Project, T: number) => sum(p.nodes.filter(n => n.invoiced !== null || reached(p, n, T)), n => n.amount);

/* ---------- 进度 ---------- */
export function workProgress(p: Project, visits: Visit[]) {
  const v = visits.filter(x => x.projectId === p.id), follow = v.length ? v.filter(x => x.done !== null).length / v.length : 0.5;
  return [0.05, 0.12, 0.15 + 0.5 * Math.min(1, p.enrolled / p.target), 0.65 + 0.2 * follow, 0.92, 1][p.stage];
}
/** 平均每月入组例数：从签约 2 个月后算起 */
export const enrollRate = (p: Project, T: number) => p.enrolled / Math.max(1, (T - p.start) / 30 - 2);

/* ---------- 访视 ---------- */
export type VisitState = 'done' | 'confirm' | 'over' | 'open' | 'later';
export const visitState = (v: Visit, T: number): VisitState =>
  v.done !== null ? (v.confirmed ? 'done' : 'confirm') : v.end < T ? 'over' : v.start <= T ? 'open' : 'later';
export const schedule = (plan: PlanVisit[], baseline: number) =>
  plan.map((v, seq) => ({ seq, name: v.name, due: baseline + v.day, start: baseline + v.day - v.before, end: baseline + v.day + v.after }));
export const PLAN_TEMPLATES: Record<string, string> = {
  '周访视': '基线,0,0,0\n第 2 周,14,3,3\n第 4 周,28,3,3\n第 8 周,56,5,5\n第 12 周,84,7,7\n第 24 周,168,7,7',
  '周期给药': '首次给药,0,0,0\n第 2 周期,21,3,3\n第 3 周期,42,3,3\n第 4 周期,63,3,3\n第 5 周期,84,3,3\n第 6 周期,105,3,3\n末次随访,135,7,7',
  '月随访': '入组,0,0,0\n1 个月,30,5,5\n3 个月,90,7,7\n6 个月,180,14,14\n12 个月,365,14,14',
};
export const planText = (v: PlanVisit[]) => v.map(x => [x.name, x.day, x.before, x.after].join(',')).join('\n');
export function parsePlan(text: string): PlanVisit[] {
  const rows = text.split('\n').map(l => l.trim()).filter(Boolean).map((l, i) => {
    const [name, ...n] = l.split(/[,，\t]/).map(x => x.trim()), [day, before, after] = n.map(Number);
    if (!name || n.length !== 3 || n.some(x => !/^\d{1,4}$/.test(x))) throw new Error(`访视计划第 ${i + 1} 行格式不对，应为：名称,第几天,可提前天数,可推后天数`);
    return { name: name.slice(0, 30), day, before, after };
  });
  if (rows.length > 60) throw new Error('访视计划最多 60 行');
  if (rows.length && rows[0].day !== 0) throw new Error('访视计划第一行应为第 0 天，也就是入组或基线');
  rows.forEach((r, i) => { if (i && r.day <= rows[i - 1].day) throw new Error(`访视计划第 ${i + 1} 行的天数要比上一行大`); });
  if (new Set(rows.map(r => r.name)).size !== rows.length) throw new Error('访视名称不能重复');
  return rows;
}

/* ---------- 人员 ---------- */
export const loadOf = (id: number, asg: Assignment[], projects: Project[]) =>
  sum(asg.filter(a => a.personId === id && a.to === null && (projects.find(p => p.id === a.projectId)?.stage ?? 5) < 5), a => a.fte);
export const labourOf = (id: number, asg: Assignment[], people: Person[], T: number) =>
  sum(asg.filter(a => a.projectId === id), a => (people.find(w => w.id === a.personId)?.cost ?? 0) * a.fte * Math.max(0, (a.to ?? T) - a.from) / 30);
