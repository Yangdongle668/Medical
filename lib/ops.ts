import { checkPw, hashPw, killSessions, randomPw, type Me } from './auth.ts';
import { tx, type Q } from './db.ts';
import { scope, type Scope } from './state.ts';
import { cellDate, cellInt, cellKind, cellNum, cellStage, cellTrig, parseSheet, SHEETS, type Sheet } from './import.ts';
import { addMonths, buildNodes, parsePlan, PLAN_TEMPLATES, schedule, STAGES, sum, toDay, today, toIso, wan, yuan, type NewNode, type PlanVisit, type Terms, ROLES, type Role } from './rules.ts';

/** 预期内的错误，原文给用户看 */
export class Oops extends Error {}
const no = (m: string): never => { throw new Oops(m); };
export type Form = Record<string, string>;
type Ctx = { q: Q; me: Me; s: Scope; f: Form; T: number };
type Done = { msg: string; project?: number; keep?: boolean; audit?: string; dry?: boolean };
type Op = (c: Ctx) => Promise<Done>;

/* ---------- 取值与校验 ---------- */
const text = (f: Form, k: string, label: string, max = 200) => { const v = (f[k] ?? '').trim(); if (!v) no(`请填写${label}`); if (v.length > max) no(`${label}最多 ${max} 个字`); return v; };
const int = (f: Form, k: string, label: string, min = 1, max = 2147483647) => { const v = Number(f[k]); if ((f[k] ?? '').trim() === '' || !Number.isInteger(v) || v < min || v > max) no(`${label}不对`); return v; };
const amount = (f: Form, k: string, label: string) => { const v = Math.round(Number(f[k]) * 100) / 100; if (!Number.isFinite(v) || v <= 0 || v > 1e9) no(`${label}要大于 0`); return v; };
const opt = (f: Form, k: string, label: string) => (f[k] ?? '').trim() === '' ? 0 : amount(f, k, label);
const date = (f: Form, k: string, label: string) => { const v = f[k] ?? ''; if (!/^20\d\d-\d\d-\d\d$/.test(v) || Number.isNaN(toDay(v)) || toIso(toDay(v)) !== v) no(`${label}不对`); return toDay(v); };
const past = (c: Ctx, k: string, label: string) => { const d = date(c.f, k, label); if (d > c.T) no(`${label}不能晚于今天`); return d; };
const pick = <T extends string>(f: Form, k: string, label: string, o: readonly T[]) => o.includes(f[k] as T) ? f[k] as T : no(`${label}不对`) as never;
const need = (ok: boolean) => { if (!ok) no('没有权限做这个操作'); };

/** 看不到的和不存在的，对外是同一个说法 */
async function project(c: Ctx, id: number) {
  const p = c.s.ids.includes(id) ? (await c.q.query(`select * from project where id=$1 for update`, [id])).rows[0] : null;
  return p ?? no('没有找到这个项目');
}
const projectArg = (c: Ctx) => project(c, int(c.f, 'project', '项目'));
/** 按子记录的 id 取，同时锁住并校验所属项目 */
async function owned(c: Ctx, sql: string, label: string) {
  const id = int(c.f, 'id', label), get = async () => (await c.q.query(sql, [id])).rows[0] ?? no(`没有找到这条${label}`);
  const p = await project(c, (await get()).project_id);
  return { r: await get(), p }; // 拿到项目锁之后再读一次，两个人同时点也只会生效一次
}
const nodeRow = async (c: Ctx) => {
  need(c.s.caps.money);
  const { r: n, p } = await owned(c, `select * from node where id=$1 and not voided`, '收款节点');
  const paid = (await c.q.query(`select coalesce(sum(amount),0) s from receipt where node_id=$1 and not voided`, [n.id])).rows[0].s as number;
  return { n, p, paid };
};
const visitRow = async (c: Ctx) => {
  need(c.s.caps.clinical);
  const { r, p } = await owned(c, `select v.*, s.project_id, s.code, s.baseline from visit v join subject s on s.id=v.subject_id where v.id=$1 and not s.voided`, '访视');
  return { v: r, p };
};
const person = async (c: Ctx, id: number, roles?: string[]) => {
  const w = (await c.q.query(`select * from person where id=$1 and active for update`, [id])).rows[0] ?? no('没有找到这个人');
  if (roles && !roles.includes(w.role)) no(`${w.name}不能担任这个角色`);
  return w;
};

/* ---------- 共用步骤 ---------- */
const hits = async (c: Ctx, id: number) => (await c.q.query(
  `select n.id, n.name, n.amount from node n join project p on p.id=n.project_id where p.id=$1 and not n.voided and n.invoiced_on is null and (n.trig='stage' and p.stage>=n.val or n.trig='enroll' and p.enrolled>=n.val)`, [id])).rows;
/** 执行一个动作，说明它新触发了哪些可以开票的节点 */
async function billing(c: Ctx, id: number, act: () => Promise<unknown>) {
  const before = new Set((await hits(c, id)).map(n => n.id)); await act();
  const now = (await hits(c, id)).filter(n => !before.has(n.id));
  return !now.length ? '' : c.s.caps.money ? `；达到收款条件「${now.map(n => n.name).join('、')}」，可以开票 ${wan(sum(now, n => n.amount))}` : '；已达到一个收款条件，会出现在老板和财务的待开票里';
}
const terms = (f: Form): Terms => ({
  signed: opt(f, 'signed', '合同签署款'), started: opt(f, 'started', '启动完成款'), full: opt(f, 'full', '入组完成款'), closed: opt(f, 'closed', '关中心款'),
  casePrice: opt(f, 'casePrice', '每例单价'), caseEvery: Number(f.caseEvery || 1),
  rate: opt(f, 'rate', '每人每月单价'), heads: Number(f.heads || 1), months: Number(f.months || 1), cycle: Number(f.cycle || 1),
});
function checkedTerms(f: Form) {
  const t = terms(f), int1 = (n: number, max: number) => Number.isInteger(n) && n >= 1 && n <= max;
  if (t.casePrice && !int1(t.caseEvery!, 100000)) no('每满几例结算要填整数');
  if (t.rate && !(int1(t.months!, 120) && int1(t.cycle!, 12) && t.heads! > 0 && t.heads! <= 100)) no('服务月数、人数或结算周期不对');
  return t;
}
const addNodes = async (q: Q, id: number, ns: NewNode[]) => { for (const n of ns) await q.query(`insert into node(project_id,kind,name,trig,val,amount) values ($1,$2,$3,$4,$5,$6)`, [id, n.kind, n.name, n.trig, n.val, n.amount]); };
const addPlan = async (q: Q, id: number, v: PlanVisit[], note: string) =>
  (await q.query(`insert into plan(project_id,version,note,visits) select $1, coalesce(max(version),0)+1, $2, $3 from plan where project_id=$1 returning id, version`, [id, note, JSON.stringify(v)])).rows[0];
const addVisits = async (q: Q, subject: number, v: ReturnType<typeof schedule>) => { for (const x of v) await q.query(`insert into visit(subject_id,seq,name,due,win_start,win_end) values ($1,$2,$3,$4,$5,$6)`, [subject, x.seq, x.name, toIso(x.due), toIso(x.start), toIso(x.end)]); };
const plan = (raw: string) => { try { return parsePlan(raw); } catch (e) { return no((e as Error).message); } };
const DUTY: Record<string, string[]> = { crc: ['crc', 'intern'], cra: ['cra', 'boss'] };
const assign = async (c: Ctx, p: number, w: number, fte: number) => {
  const r = await c.q.query(`insert into assignment(project_id,person_id,fte,from_on) values ($1,$2,$3,$4) on conflict do nothing`, [p, w, fte, toIso(c.T)]);
  return r.rowCount === 1;
};
const fte = (f: Form, k = 'fte') => { const v = Math.round(Number(f[k])) / 100; if (!(v >= 0.05 && v <= 1)) no('投入比例要在 5% 到 100% 之间'); return v; };
/** 项目负责人：优先 CRC，其次 CRA */
const ownerOf = async (q: Q, p: number): Promise<number | null> => (await q.query(
  `select w.id from assignment a join person w on w.id=a.person_id where a.project_id=$1 and a.to_on is null and w.role in ('crc','cra','boss') order by array_position(array['crc','cra','boss'], w.role), a.id limit 1`, [p])).rows[0]?.id ?? null;

const loginName = (f: Form) => { const v = text(f, 'login', '登录名', 30).toLowerCase(); if (!/^[a-z0-9_.-]{2,30}$/.test(v)) no('登录名用 2 到 30 个小写字母、数字、点、横线或下划线'); return v; };
const openWork = async (c: Ctx, id: number) => Number((await c.q.query(`select (select count(*) from assignment a join project p on p.id=a.project_id where a.person_id=$1 and a.to_on is null and p.stage<5) + (select count(*) from issue where owner_id=$1 and closed_on is null) + (select count(*) from task where owner_id=$1 and done_on is null) n`, [id])).rows[0].n) > 0;
const hasTeam = async (c: Ctx, id: number) => !!(await c.q.query(`select 1 from person where active and (mentor_id=$1 or lead_id=$1)`, [id])).rowCount;
/** 逐行执行导入。错误攒齐一起报，有一行不对就整批回滚 */
async function importRows(c: Ctx, kind: Sheet, row: (x: string[]) => Promise<'ok' | 'skip'>): Promise<Done> {
  need(c.s.caps.admin);
  const rows = parseSheet(kind, c.f.text ?? ''), errs: string[] = []; let ok = 0, skip = 0;
  if (!rows.length) no('没有可以导入的内容'); if (rows.length > 1000) no('一次最多导入 1000 行，请分批');
  for (const r of rows) try { if (await row(r.c) === 'ok') ok++; else skip++; } catch (e) {
    if ((e as { code?: string }).code) throw e; // 数据库错误不是填写问题，直接中止
    errs.push(`第 ${r.line} 行：${(e as Error).message}`);
  }
  if (errs.length) no(`有 ${errs.length} 行需要修改，这次什么都没有导入。\n${errs.slice(0, 30).join('\n')}${errs.length > 30 ? `\n另有 ${errs.length - 30} 行` : ''}`);
  const what = SHEETS[kind].label.slice(3), tail = skip ? `，跳过已存在的 ${skip} 条` : '';
  return c.f.dry ? { msg: `检查通过：将导入 ${ok} 条${what}${tail}`, dry: true } : { msg: `导入${what} ${ok} 条${tail}` };
}
const byName = async (c: Ctx, name: string) => { if (!name) no('项目名称是空的'); const p = (await c.q.query(`select * from project where name=$1 for update`, [name])).rows[0]; return p ?? no(`没有叫“${name}”的项目，请先导入项目`); };
const cell = (v: string, label: string, max = 60) => { if (!v) no(`${label}是空的`); if (v.length > max) no(`${label}最多 ${max} 个字`); return v; };
const notFuture = (c: Ctx, v: string, label: string) => { const d = cellDate(v, label); if (d > c.T) no(`${label}不能晚于今天`); return d; };

/* ---------- 全部写操作 ---------- */
export const OPS: Record<string, Op> = {
  /* 项目与合同 */
  async 'project.create'(c) {
    need(c.s.caps.admin);
    const { q, f, T } = c, name = text(f, 'name', '项目名称', 60), sp = text(f, 'sponsor', '申办方', 60), site = text(f, 'site', '中心与科室', 60);
    const type = pick(f, 'type', '类型', ['SMO', 'CRO', 'SMO+CRO'] as const), target = int(f, 'target', '目标入组数', 1, 100000), start = past(c, 'start', '签约日期');
    const ns = buildNodes(checkedTerms(f), target); if (!ns.length) no('请至少填写一种收款方式');
    const visits = plan(f.plan ?? '');
    if ((await q.query(`select 1 from project where name=$1`, [name])).rowCount) no('已经有同名项目');
    const s = (await q.query(`insert into sponsor(name) values ($1) on conflict (name) do update set name=excluded.name returning id`, [sp])).rows[0].id;
    const id = (await q.query(`insert into project(name,sponsor_id,site,type,target,start_on) values ($1,$2,$3,$4,$5,$6) returning id`, [name, s, site, type, target, toIso(start)])).rows[0].id;
    await addNodes(q, id, ns); if (visits.length) await addPlan(q, id, visits, '初版');
    if (f.owner) { const w = await person(c, int(f, 'owner', '负责人'), type === 'CRO' ? DUTY.cra : type === 'SMO' ? DUTY.crc : [...DUTY.crc, ...DUTY.cra]); await assign(c, id, w.id, fte(f)); }
    return { msg: `新建项目「${name}」，合同额 ${wan(sum(ns, n => n.amount))}`, project: id };
  },
  async 'project.edit'(c) {
    need(c.s.caps.admin);
    const p = await projectArg(c), name = text(c.f, 'name', '项目名称', 60), site = text(c.f, 'site', '中心与科室', 60);
    if ((await c.q.query(`select 1 from project where name=$1 and id<>$2`, [name, p.id])).rowCount) no('已经有同名项目');
    await c.q.query(`update project set name=$2, site=$3 where id=$1`, [p.id, name, site]);
    return { msg: `修改项目信息：${name}，${site}`, project: p.id };
  },
  async 'project.stage'(c) {
    need(c.s.caps.enroll || c.s.caps.monitor);
    const p = await projectArg(c), to = int(c.f, 'to', '阶段', 0, 5);
    if (to !== p.stage + 1 && !(to === p.stage - 1 && c.s.caps.admin)) no('阶段已经变化，请刷新后再试');
    const why = to < p.stage ? '，原因：' + text(c.f, 'why', '退回原因') : '';
    const m = await billing(c, p.id, () => c.q.query(`update project set stage=$2 where id=$1`, [p.id, to]));
    return { msg: `「${p.name}」${to < p.stage ? '退回' : '进入'}${STAGES[to]}阶段${why}${m}`, project: p.id };
  },
  /** 合同变更：追加例数、追加服务月数或新增固定款项。已有节点不动，全程留痕 */
  async 'contract.add'(c) {
    need(c.s.caps.admin);
    const p = await projectArg(c), { f } = c, why = text(f, 'why', '变更原因'), target = int(f, 'target', '新的目标入组数', Math.max(1, p.target), 100000);
    const last = (await c.q.query(`select coalesce(max(val),0) v from node where project_id=$1 and kind='pm' and not voided`, [p.id])).rows[0].v;
    const ns = buildNodes(checkedTerms({ ...f, signed: '', started: '', full: '', closed: '' }), target, p.target, last);
    if (f.casePrice && target === p.target) no('追加例数时，新的目标入组数要大于现在的目标');
    const extra = opt(f, 'extra', '固定款项');
    if (extra) ns.push({ kind: 'ms', name: text(f, 'extraName', '固定款项名称', 40), trig: 'stage', val: int(f, 'extraStage', '付款阶段', 0, 5), amount: extra });
    if (!ns.length && target === p.target) no('没有填写任何变更');
    await c.q.query(`update project set target=$2 where id=$1`, [p.id, target]); await addNodes(c.q, p.id, ns);
    return { msg: `合同变更「${p.name}」：${ns.length ? '增加 ' + wan(sum(ns, n => n.amount)) : ''}${target !== p.target ? ` 目标入组 ${p.target} 改为 ${target}` : ''}，原因：${why}`, project: p.id };
  },
  async 'node.edit'(c) {
    const { n, p } = await nodeRow(c); need(c.s.caps.admin);
    if (n.invoiced_on) no('已开票的节点不能改，请先撤销开票');
    const why = text(c.f, 'why', '变更原因');
    if (c.f.drop) { await c.q.query(`update node set voided=true where id=$1`, [n.id]); return { msg: `合同变更「${p.name}」：取消「${n.name}」${yuan(n.amount)}，原因：${why}`, project: p.id }; }
    const a = amount(c.f, 'amount', '金额'); await c.q.query(`update node set amount=$2 where id=$1`, [n.id, a]);
    return { msg: `合同变更「${p.name}」：「${n.name}」由 ${yuan(n.amount)} 改为 ${yuan(a)}，原因：${why}`, project: p.id };
  },
  async 'node.invoice'(c) {
    const { n, p } = await nodeRow(c); if (n.invoiced_on) no('这个节点已经开过票');
    const ok = n.trig === 'stage' ? p.stage >= n.val : n.trig === 'enroll' ? p.enrolled >= n.val : addMonths(toDay(p.start_on), n.val) <= c.T;
    if (!ok) no('还没有达到收款条件');
    const d = past(c, 'on', '开票日期'), invoiceNo = (c.f.invoiceNo ?? '').trim().slice(0, 40);
    await c.q.query(`update node set invoiced_on=$2, invoice_no=$3 where id=$1`, [n.id, toIso(d), invoiceNo || null]);
    return { msg: `「${p.name}」${n.name}已开票 ${yuan(n.amount)}`, project: p.id };
  },
  async 'node.uninvoice'(c) {
    const { n, p, paid } = await nodeRow(c), why = text(c.f, 'why', '撤销原因');
    if (!n.invoiced_on) no('这个节点还没有开票'); if (paid > 0) no('已经有到账记录，请先作废到账');
    await c.q.query(`update node set invoiced_on=null, invoice_no=null where id=$1`, [n.id]);
    return { msg: `撤销「${p.name}」${n.name}的开票，原因：${why}`, project: p.id };
  },
  async 'node.pay'(c) {
    const { n, p, paid } = await nodeRow(c), a = amount(c.f, 'amount', '到账金额'), d = past(c, 'on', '到账日期');
    if (!n.invoiced_on) no('请先登记开票');
    const rest = Math.round((n.amount - paid) * 100) / 100; if (a > rest) no(`最多还能登记 ${yuan(rest)}`);
    await c.q.query(`insert into receipt(node_id,amount,received_on) values ($1,$2,$3)`, [n.id, a, toIso(d)]);
    return { msg: `「${p.name}」${n.name}到账 ${yuan(a)}${a < rest ? `，还差 ${yuan(Math.round((rest - a) * 100) / 100)}` : ''}`, project: p.id };
  },
  async 'receipt.void'(c) {
    need(c.s.caps.money);
    const { r, p } = await owned(c, `select r.*, n.project_id, n.name from receipt r join node n on n.id=r.node_id where r.id=$1 and not r.voided`, '到账记录'), why = text(c.f, 'why', '作废原因');
    await c.q.query(`update receipt set voided=true where id=$1`, [r.id]);
    return { msg: `作废「${p.name}」${r.name}的到账 ${yuan(r.amount)}，原因：${why}`, project: p.id };
  },

  /* 受试者与访视 */
  async 'enroll'(c) {
    need(c.s.caps.enroll);
    const p = await projectArg(c); if (p.stage !== 2) no('项目不在入组阶段');
    const pl = (await c.q.query(`select * from plan where project_id=$1 order by version desc limit 1`, [p.id])).rows[0];
    let n = 1, tail = '';
    if (!pl) n = int(c.f, 'count', '入组例数', 1, 1000);
    if (p.enrolled + n > p.target) no(`超过目标入组数 ${p.target}。需要追加例数时，请老板先做合同变更`);
    if (pl) {
      const base = past(c, 'baseline', '入组日期');
      let code = (c.f.code ?? '').trim();
      if (!code) for (let i = p.enrolled + 1; ; i++) { code = `P${String(p.id).padStart(2, '0')}-${String(i).padStart(3, '0')}`; if (!(await c.q.query(`select 1 from subject where project_id=$1 and code=$2 and not voided`, [p.id, code])).rowCount) break; }
      if (!/^[A-Za-z0-9-]{1,20}$/.test(code)) no('编号只能用字母、数字和横线，请不要填写姓名');
      if ((await c.q.query(`select 1 from subject where project_id=$1 and code=$2 and not voided`, [p.id, code])).rowCount) no(`编号 ${code} 已经存在`);
      const id = (await c.q.query(`insert into subject(project_id,plan_id,code,baseline) values ($1,$2,$3,$4) returning id`, [p.id, pl.id, code, toIso(base)])).rows[0].id;
      await addVisits(c.q, id, schedule(pl.visits, base));
      await c.q.query(`update visit set done_on=due, done_by=$2, confirmed=true where subject_id=$1 and seq=0`, [id, c.me.id]);
      tail = `，已为 ${code} 生成访视计划`;
    }
    const m = await billing(c, p.id, () => c.q.query(`update project set enrolled=enrolled+$2 where id=$1`, [p.id, n]));
    return { msg: `「${p.name}」入组 ${p.enrolled + n}/${p.target}${tail}${m}`, project: p.id };
  },
  async 'subject.withdraw'(c) {
    need(c.s.caps.enroll);
    const { r, p } = await owned(c, `select * from subject where id=$1 and not voided`, '受试者'), d = past(c, 'on', '退出日期'), why = text(c.f, 'why', '退出原因');
    if (r.withdrawn_on) no('已经登记过退出'); if (d < toDay(r.baseline)) no('退出日期不能早于入组日期');
    await c.q.query(`update subject set withdrawn_on=$2 where id=$1`, [r.id, toIso(d)]);
    return { msg: `「${p.name}」${r.code} 退出研究，原因：${why}`, project: p.id };
  },
  async 'subject.void'(c) {
    need(c.s.caps.admin);
    const { r, p } = await owned(c, `select * from subject where id=$1 and not voided`, '受试者'), why = text(c.f, 'why', '作废原因');
    await c.q.query(`update subject set voided=true where id=$1`, [r.id]); await c.q.query(`update project set enrolled=enrolled-1 where id=$1`, [p.id]);
    return { msg: `作废「${p.name}」误录的受试者 ${r.code}，原因：${why}`, project: p.id };
  },
  async 'enroll.fix'(c) {
    need(c.s.caps.admin);
    const p = await projectArg(c), n = int(c.f, 'count', '入组例数', 0, p.target), why = text(c.f, 'why', '更正原因');
    if ((await c.q.query(`select 1 from plan where project_id=$1`, [p.id])).rowCount) no('这个项目逐例管理受试者，请作废误录的编号');
    await c.q.query(`update project set enrolled=$2 where id=$1`, [p.id, n]);
    return { msg: `更正「${p.name}」入组数 ${p.enrolled} 为 ${n}，原因：${why}`, project: p.id };
  },
  async 'plan.save'(c) {
    need(c.s.caps.enroll);
    const p = await projectArg(c), v = plan(c.f.plan ?? ''), note = text(c.f, 'note', '修订说明', 60); if (!v.length) no('访视计划不能为空');
    const had = (await c.q.query(`select 1 from plan where project_id=$1`, [p.id])).rowCount;
    if (!had && p.enrolled > 0 && !c.s.caps.admin) no('项目已经按总数登记入组，要改为逐例管理请找老板设置');
    const pl = await addPlan(c.q, p.id, v, note); let n = 0;
    if (c.f.move) for (const s of (await c.q.query(`select * from subject where project_id=$1 and not voided and withdrawn_on is null`, [p.id])).rows) {
      // 已完成的访视原样保留，只替换没做的
      await c.q.query(`delete from visit where subject_id=$1 and done_on is null`, [s.id]);
      const done = new Set((await c.q.query(`select name from visit where subject_id=$1`, [s.id])).rows.map(r => r.name));
      const last = (await c.q.query(`select coalesce(max(due - $2::date),-1) d from visit where subject_id=$1`, [s.id, toIso(toDay(s.baseline))])).rows[0].d;
      await addVisits(c.q, s.id, schedule(v, toDay(s.baseline)).filter(x => !done.has(x.name) && x.due - toDay(s.baseline) > last));
      await c.q.query(`update subject set plan_id=$2 where id=$1`, [s.id, pl.id]); n++;
    }
    return { msg: `「${p.name}」访视计划更新为第 ${pl.version} 版（${note}）${n ? `，${n} 名在研受试者改用新版` : '，新入组的受试者使用新版'}`, project: p.id };
  },
  async 'visit.done'(c) {
    const { v, p } = await visitRow(c); need(['boss', 'crc', 'intern'].includes(c.me.role));
    if (v.done_on) no('这次访视已经登记完成');
    const d = past(c, 'on', '访视日期'); if (d < toDay(v.baseline)) no('访视日期不能早于入组日期');
    const out = d < toDay(v.win_start) || d > toDay(v.win_end), why = (c.f.why ?? '').trim().slice(0, 200), ok = c.me.role !== 'intern';
    if (out && !why) no('日期在窗口外，请填写原因');
    await c.q.query(`update visit set done_on=$2, done_by=$3, confirmed=$4, reason=$5 where id=$1`, [v.id, toIso(d), c.me.id, ok, out ? why : '']);
    return { msg: `${v.code} ${v.name}已完成${out ? '，记为方案偏离' : ''}${ok ? '' : '，等待带教确认'}`, project: p.id };
  },
  async 'visit.confirm'(c) {
    const { v, p } = await visitRow(c); need(c.s.caps.enroll); if (!v.done_on || v.confirmed) no('这次访视不需要确认');
    await c.q.query(`update visit set confirmed=true where id=$1`, [v.id]);
    return { msg: `确认 ${v.code} ${v.name}`, project: p.id };
  },
  async 'visit.undo'(c) {
    const { v, p } = await visitRow(c); need(c.s.caps.enroll); const why = text(c.f, 'why', '撤销原因'); if (!v.done_on) no('这次访视还没有登记完成');
    await c.q.query(`update visit set done_on=null, done_by=null, confirmed=false, reason='' where id=$1`, [v.id]);
    return { msg: `撤销 ${v.code} ${v.name}的完成登记（原登记 ${v.done_on}），原因：${why}`, project: p.id };
  },

  /* 任务、问题、监查 */
  async 'task.add'(c) {
    need(c.me.role !== 'sponsor');
    const p = await projectArg(c), t = text(c.f, 'text', '任务内容'), w = await person(c, int(c.f, 'owner', '负责人')), due = date(c.f, 'due', '截止日期');
    if (w.id !== c.me.id && !c.s.caps.admin && !c.s.team.includes(w.id)) no('只能给自己或组员安排任务');
    if (w.role === 'sponsor') no('不能给申办方安排任务');
    if (!['boss', 'finance'].includes(w.role) && !(await scope(c.q, w)).ids.includes(p.id)) no(`${w.name}没有参与这个项目`);
    await c.q.query(`insert into task(project_id,owner_id,text,due) values ($1,$2,$3,$4)`, [p.id, w.id, t, toIso(due)]);
    return { msg: `给${w.name}安排任务：${t}`, project: p.id };
  },
  async 'task.done'(c) {
    const { r, p } = await owned(c, `select * from task where id=$1 and done_on is null`, '任务');
    need(r.owner_id === c.me.id || c.s.caps.admin || c.s.team.includes(r.owner_id));
    await c.q.query(`update task set done_on=$2 where id=$1`, [r.id, toIso(c.T)]);
    return { msg: `完成任务：${r.text}`, project: p.id };
  },
  async 'issue.add'(c) {
    need(c.s.caps.clinical && c.me.role !== 'intern');
    const p = await projectArg(c), t = text(c.f, 'text', '问题描述'), due = date(c.f, 'due', '整改期限'), source = pick(c.f, 'source', '来源', ['申办方监查', '本公司监查', '自查', '稽查或视察'] as const);
    const w = (await ownerOf(c.q, p.id)) ?? c.me.id;
    await c.q.query(`insert into issue(project_id,owner_id,text,source,due) values ($1,$2,$3,$4,$5)`, [p.id, w, t, source, toIso(due)]);
    return { msg: `记录问题并转给${(await person(c, w)).name}：${t}`, project: p.id };
  },
  async 'issue.close'(c) {
    need(c.s.caps.clinical && c.me.role !== 'intern');
    const { r, p } = await owned(c, `select * from issue where id=$1 and closed_on is null`, '问题'), fix = text(c.f, 'resolution', '处理结果', 500);
    await c.q.query(`update issue set closed_on=$2, resolution=$3 where id=$1`, [r.id, toIso(c.T), fix]);
    return { msg: `关闭问题：${r.text}`, project: p.id };
  },
  async 'monitor.add'(c) {
    need(c.s.caps.monitor);
    const p = await projectArg(c), k = pick(c.f, 'kind', '类型', ['启动访视', '常规监查', '关中心访视'] as const), d = date(c.f, 'on', '日期'); if (p.type === 'SMO') no('这个项目不由本公司监查');
    await c.q.query(`insert into monitor(project_id,kind,planned_on) values ($1,$2,$3)`, [p.id, k, toIso(d)]);
    return { msg: `安排「${p.name}」${k}：${toIso(d)}`, project: p.id };
  },
  async 'monitor.report'(c) {
    need(c.s.caps.monitor);
    const { r, p } = await owned(c, `select * from monitor where id=$1`, '监查'), t = text(c.f, 'report', '监查发现与结论', 5000); if (toDay(r.planned_on) > c.T) no('监查日期还没到');
    await c.q.query(`update monitor set report=$2, reported_by=$3 where id=$1`, [r.id, t, c.me.id]);
    return { msg: `${r.report ? '修改' : '提交'}「${p.name}」${r.kind}报告`, project: p.id, audit: `${r.report ? '修改' : '提交'}「${p.name}」${r.kind}报告${r.report ? '，修改前：' + r.report : ''}` };
  },

  /* 费用 */
  async 'expense.add'(c) {
    need(c.me.role !== 'sponsor');
    const p = await projectArg(c), t = text(c.f, 'text', '内容', 60), a = amount(c.f, 'amount', '金额'), d = past(c, 'on', '发生日期'), adv = pick(c.f, 'nature', '性质', ['cost', 'advance'] as const) === 'advance';
    await c.q.query(`insert into expense(project_id,person_id,text,amount,spent_on,advance) values ($1,$2,$3,$4,$5,$6)`, [p.id, c.me.id, t, a, toIso(d), adv]);
    return { msg: `登记${adv ? '代垫款' : '费用'}：${t} ${yuan(a)}，等待审批`, project: p.id };
  },
  async 'expense.set'(c) {
    const { r, p } = await owned(c, `select * from expense where id=$1`, '费用'), to = pick(c.f, 'to', '状态', ['approved', 'rejected', 'recovered'] as const);
    if (to === 'recovered') { need(c.s.caps.money); if (!r.advance || r.status !== 'approved') no('只有已批准的代垫款可以标记收回'); } else { need(c.s.caps.admin); if (r.status !== 'pending') no('这笔费用已经处理过'); }
    await c.q.query(`update expense set status=$2 where id=$1`, [r.id, to]);
    return { msg: `${{ approved: '批准费用', rejected: '退回费用', recovered: '代垫款已收回' }[to]}：${r.text} ${yuan(r.amount)}`, project: p.id };
  },

  /* 人员与派工 */
  async 'person.add'(c) {
    need(c.s.caps.admin);
    const { f, q } = c, name = text(f, 'name', '姓名', 20), login = loginName(f), role = pick(f, 'role', '角色', ['crc', 'intern', 'cra', 'finance', 'boss', 'sponsor'] as const);
    if ((await q.query(`select 1 from person where login=$1`, [login])).rowCount) no('这个登录名已经有人用了');
    const mentor = role === 'intern' ? (await person(c, int(f, 'mentor', '带教老师'), ['crc'])).id : null;
    let sp: number | null = null;
    if (role === 'sponsor') { sp = int(f, 'sponsorId', '所属申办方'); if (!(await q.query(`select 1 from sponsor where id=$1`, [sp])).rowCount) no('请选择所属申办方'); }
    const pw = randomPw();
    await q.query(`insert into person(login,name,role,sponsor_id,mentor_id,monthly_cost,gcp_expiry,pw_hash) values ($1,$2,$3,$4,$5,$6,$7,$8)`, [login, name, role, sp, mentor, opt(f, 'cost', '月成本'), f.gcp ? toIso(date(f, 'gcp', 'GCP 到期日')) : null, await hashPw(pw)]);
    return { msg: `已添加${name}。登录名 ${login}，初始密码 ${pw}。密码只显示这一次，请现在交给本人。`, keep: true, audit: `添加人员：${name}（${login}）` };
  },
  async 'person.edit'(c) {
    need(c.s.caps.admin);
    const { f, q } = c, w = await person(c, int(f, 'id', '人员')), name = text(f, 'name', '姓名', 20), login = loginName(f), sp = w.role === 'sponsor';
    const role = !f.role || sp ? w.role : pick(f, 'role', '角色', ['crc', 'intern', 'cra', 'finance', 'boss'] as const);
    if ((await q.query(`select 1 from person where login=$1 and id<>$2`, [login, w.id])).rowCount) no('这个登录名已经有人用了');
    if (role !== w.role) {
      if (w.id === c.me.id) no('不能修改自己的角色');
      const g = (r: string) => Object.keys(DUTY).find(k => DUTY[k].includes(r));
      if (g(role) !== g(w.role) && await openWork(c, w.id)) no(`${w.name}还有没交接的项目、问题或任务，请先交接再改角色`);
      if (w.role === 'crc' && await hasTeam(c, w.id)) no(`${w.name}还有带教的实习生或组员，请先调整`);
    }
    const mentor = role === 'intern' ? (await person(c, int(f, 'mentor', '带教老师'), ['crc'])).id : null; if (mentor === w.id) no('不能带教自己');
    if (sp) await q.query(`update person set name=$2, login=$3 where id=$1`, [w.id, name, login]);
    else await q.query(`update person set name=$2, login=$3, role=$4, mentor_id=$5, monthly_cost=$6, gcp_expiry=$7, lead_id=case when $4='crc' then lead_id end where id=$1`, [w.id, name, login, role, mentor, opt(f, 'cost', '月成本'), f.gcp ? toIso(date(f, 'gcp', 'GCP 到期日')) : null]);
    const ch = [name !== w.name && `姓名改为${name}`, login !== w.login && `登录名改为 ${login}`, role !== w.role && `角色由${ROLES[w.role as Role]}改为${ROLES[role as Role]}`].filter(Boolean);
    return { msg: `修改${w.name}的账号${ch.length ? '：' + ch.join('，') : ''}` };
  },
  async 'person.reset'(c) {
    need(c.s.caps.admin);
    const w = await person(c, int(c.f, 'id', '人员')), pw = randomPw();
    await c.q.query(`update person set pw_hash=$2, must_change=true where id=$1`, [w.id, await hashPw(pw)]); await killSessions(c.q, w.id); await c.q.query(`delete from login_fail where login=$1`, [w.login]);
    return { msg: `${w.name}的新密码：${pw}。只显示这一次，请现在交给本人。`, keep: true, audit: `重置${w.name}的密码` };
  },
  async 'person.off'(c) {
    need(c.s.caps.admin);
    const w = await person(c, int(c.f, 'id', '人员')); if (w.id === c.me.id) no('不能停用自己');
    if (await openWork(c, w.id)) no(`${w.name}还有没交接的项目、问题或任务，请先交接`);
    if (await hasTeam(c, w.id)) no(`${w.name}还有带教的实习生或组员，请先调整`);
    await c.q.query(`update assignment set to_on=$2 where person_id=$1 and to_on is null`, [w.id, toIso(c.T)]);
    await c.q.query(`update person set active=false, lead_id=null where id=$1`, [w.id]); await killSessions(c.q, w.id);
    return { msg: `停用${w.name}的账号` };
  },
  async 'person.on'(c) {
    need(c.s.caps.admin);
    const w = (await c.q.query(`select * from person where id=$1 and not active for update`, [int(c.f, 'id', '人员')])).rows[0] ?? no('没有找到这个停用的账号'), pw = randomPw();
    const mentor = w.role === 'intern' ? (await person(c, int(c.f, 'mentor', '带教老师'), ['crc'])).id : null;
    await c.q.query(`update person set active=true, mentor_id=$2, pw_hash=$3, must_change=true where id=$1`, [w.id, mentor, await hashPw(pw)]); await c.q.query(`delete from login_fail where login=$1`, [w.login]);
    return { msg: `已重新启用${w.name}。登录名 ${w.login}，初始密码 ${pw}。密码只显示这一次，请现在交给本人。`, keep: true, audit: `重新启用${w.name}的账号` };
  },
  async 'person.lead'(c) {
    need(c.s.caps.admin); if (!c.s.tier) no('还没有启用组长层级');
    const w = await person(c, int(c.f, 'id', '人员'), ['crc']); let lead = null;
    if (c.f.lead) {
      lead = await person(c, int(c.f, 'lead', '组长'), ['crc']); if (lead.id === w.id) no('不能归自己管');
      if (lead.lead_id) no(`${lead.name}自己归别人管，不能当组长`);
      if ((await c.q.query(`select 1 from person where lead_id=$1 and active`, [w.id])).rowCount) no(`${w.name}自己是组长，请先调整组员`);
    }
    await c.q.query(`update person set lead_id=$2 where id=$1`, [w.id, lead?.id ?? null]);
    return { msg: `${w.name}改为${lead ? `归${lead.name}管` : '老板直管'}` };
  },
  async 'tier'(c) {
    need(c.s.caps.admin); const on = c.f.on === '1';
    await c.q.query(`update setting set lead_tier=$1`, [on]); if (!on) await c.q.query(`update person set lead_id=null where lead_id is not null`);
    return { msg: on ? '启用组长层级' : '关闭组长层级，全部由老板直管' };
  },
  async 'term'(c) {
    need(c.s.caps.admin); const d = int(c.f, 'days', '账期', 1, 365); await c.q.query(`update setting set term_days=$1`, [d]);
    return { msg: `账期改为 ${d} 天` };
  },
  async 'assign.add'(c) {
    need(c.s.caps.admin);
    const p = await projectArg(c), w = await person(c, int(c.f, 'person', '人员'), p.type === 'SMO' ? DUTY.crc : p.type === 'CRO' ? DUTY.cra : [...DUTY.crc, ...DUTY.cra]);
    if (!(await assign(c, p.id, w.id, fte(c.f)))) no(`${w.name}已经在这个项目上`);
    return { msg: `派${w.name}到「${p.name}」，投入 ${Math.round(fte(c.f) * 100)}%`, project: p.id };
  },
  async 'assign.fte'(c) {
    need(c.s.caps.admin);
    const { r, p } = await owned(c, `select a.*, w.name from assignment a join person w on w.id=a.person_id where a.id=$1 and a.to_on is null`, '派工'), v = fte(c.f);
    if (toDay(r.from_on) === c.T) await c.q.query(`update assignment set fte=$2 where id=$1`, [r.id, v]);
    else { await c.q.query(`update assignment set to_on=$2 where id=$1`, [r.id, toIso(c.T)]); await assign(c, p.id, r.person_id, v); } // 历史投入不覆盖
    return { msg: `${r.name}在「${p.name}」的投入改为 ${Math.round(v * 100)}%`, project: p.id };
  },
  async 'handover'(c) {
    need(c.s.caps.admin);
    const w = await person(c, int(c.f, 'id', '人员')); let n = 0; const T = toIso(c.T), out: string[] = [];
    for (const a of (await c.q.query(`select a.*, p.name from assignment a join project p on p.id=a.project_id where a.person_id=$1 and a.to_on is null order by a.id for update of a`, [w.id])).rows) {
      if (!c.f['p' + a.project_id]) continue;
      const to = await person(c, int(c.f, 'p' + a.project_id, '接手人'), w.role === 'cra' || w.role === 'boss' ? DUTY.cra : [w.role]); if (to.id === w.id) no('接手人不能是本人');
      await c.q.query(`update assignment set to_on=$2 where id=$1`, [a.id, T]); await assign(c, a.project_id, to.id, a.fte);
      await c.q.query(`update issue set owner_id=$3 where project_id=$1 and owner_id=$2 and closed_on is null`, [a.project_id, w.id, to.id]);
      await c.q.query(`update task set owner_id=$3 where project_id=$1 and owner_id=$2 and done_on is null`, [a.project_id, w.id, to.id]);
      n++; out.push(`${a.name}→${to.name}`);
    }
    if (!n) no('没有选择要交接的项目');
    return { msg: `${w.name}交接 ${n} 个项目`, audit: `${w.name}交接：${out.join('；')}` };
  },

  /* 导入 */
  'import.projects': c => importRows(c, 'projects', async ([name, sp, site, type, stage, target, enrolled, start, owner, fteText, tpl]) => {
    const { q } = c; cell(name, '项目名称'); cell(sp, '申办方'); cell(site, '中心与科室');
    if (!['SMO', 'CRO', 'SMO+CRO'].includes(type)) no(`类型“${type}”不认识`);
    const st = cellStage(stage), t = cellInt(target, '目标入组'), n = enrolled ? cellInt(enrolled, '已入组') : 0, d = notFuture(c, start, '签约日期');
    if (t < 1) no('目标入组要大于 0'); if (n > t) no('已入组比目标入组还多'); if (n && st < 2) no('还没到入组阶段，已入组应为 0');
    if (tpl && !Object.hasOwn(PLAN_TEMPLATES, tpl)) no(`访视模板“${tpl}”不认识`);
    let w = null, f = 0;
    if (owner) {
      const l = (await q.query(`select * from person where name=$1 and active and role = any($2)`, [owner, type === 'SMO' ? DUTY.crc : type === 'CRO' ? DUTY.cra : [...DUTY.crc, ...DUTY.cra]])).rows;
      if (l.length !== 1) no(l.length ? `有 ${l.length} 个人叫“${owner}”，请留空，导入后再派工` : `没有能负责这类项目的“${owner}”`);
      w = l[0]; f = fteText ? cellNum(fteText, '投入%') / 100 : 0.3; if (fteText && !fteText.includes('%') && f <= 0.01) f *= 100; if (f < 0.05 || f > 1) no('投入% 要在 5 到 100 之间');
    }
    if ((await q.query(`select 1 from project where name=$1`, [name])).rowCount) return 'skip';
    const s = (await q.query(`insert into sponsor(name) values ($1) on conflict (name) do update set name=excluded.name returning id`, [sp])).rows[0].id;
    const id = (await q.query(`insert into project(name,sponsor_id,site,type,stage,target,enrolled,start_on) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`, [name, s, site, type, st, t, n, toIso(d)])).rows[0].id;
    if (tpl) await addPlan(q, id, plan(PLAN_TEMPLATES[tpl]), '初版'); if (w) await assign(c, id, w.id, f);
    return 'ok';
  }),
  'import.nodes': c => importRows(c, 'nodes', async ([proj, name, kind, amt, cond, inv, paid, paidOn]) => {
    const p = await byName(c, proj); cell(name, '款项名称', 40);
    const k = cellKind(kind), a = Math.round(cellNum(amt, '金额') * 100) / 100, { trig, val } = cellTrig(cond), i = inv ? notFuture(c, inv, '开票日期') : null, m = paid ? Math.round(cellNum(paid, '已到账') * 100) / 100 : 0;
    if (a <= 0 || a > 1e9) no('金额要大于 0'); if (m > a) no('已到账比金额还多'); if (m && i === null) no('有到账但没有开票日期');
    if (m && !paidOn) no('有到账但没有到账日期'); const on = m ? notFuture(c, paidOn, '到账日期') : 0;
    if ((await c.q.query(`select 1 from node where project_id=$1 and name=$2 and not voided`, [p.id, name])).rowCount) return 'skip';
    const id = (await c.q.query(`insert into node(project_id,kind,name,trig,val,amount,invoiced_on) values ($1,$2,$3,$4,$5,$6,$7) returning id`, [p.id, k, name, trig, val, a, i === null ? null : toIso(i)])).rows[0].id;
    if (m) await c.q.query(`insert into receipt(node_id,amount,received_on) values ($1,$2,$3)`, [id, m, toIso(on)]);
    return 'ok';
  }),
  'import.subjects': c => importRows(c, 'subjects', async ([proj, code, base, upto]) => {
    const p = await byName(c, proj); if (!/^[A-Za-z0-9-]{1,20}$/.test(code)) no(`编号“${code}”只能用字母、数字和横线，不要填姓名`);
    const d = notFuture(c, base, '入组日期'), pl = (await c.q.query(`select * from plan where project_id=$1 order by version desc limit 1`, [p.id])).rows[0] ?? no(`“${proj}”还没有访视计划，请先到项目里设置`);
    const sch = schedule(pl.visits, d), last = upto ? sch.findIndex(x => x.name.replace(/\s/g, '') === upto.replace(/\s/g, '')) : 0; if (last < 0) no(`访视计划里没有“${upto}”`);
    if (sch[last].start > c.T) no(`“${upto}”的访视窗口还没到，不可能已经完成`);
    if ((await c.q.query(`select 1 from subject where project_id=$1 and code=$2 and not voided`, [p.id, code])).rowCount) return 'skip';
    if (p.stage < 2) no('项目还没到入组阶段');
    const id = (await c.q.query(`insert into subject(project_id,plan_id,code,baseline) values ($1,$2,$3,$4) returning id`, [p.id, pl.id, code, toIso(d)])).rows[0].id; await addVisits(c.q, id, sch);
    await c.q.query(`update visit set done_on=least(due,$2::date), done_by=$3, confirmed=true, reason=case when seq=0 then '' else '导入补录，日期为计划日期' end where subject_id=$1 and seq<=$4`, [id, toIso(c.T), c.me.id, last]);
    const n = (await c.q.query(`select count(*)::int n from subject where project_id=$1 and not voided`, [p.id])).rows[0].n; if (n > p.target) no(`超过目标入组数 ${p.target}`);
    await c.q.query(`update project set enrolled=greatest(enrolled,$2) where id=$1`, [p.id, n]); // 项目表里填过已入组数，不重复累加
    return 'ok';
  }),

  /* 本人 */
  async 'password'(c) {
    const pw = c.f.next ?? '', w = (await c.q.query(`select pw_hash from person where id=$1 for update`, [c.me.id])).rows[0];
    if (!(await checkPw(c.f.old ?? '', w.pw_hash))) no('原密码不对');
    if (pw.length < 10 || pw.length > 200) no('新密码至少 10 位'); if (pw === c.f.old) no('新密码不能和原密码一样'); if (pw !== c.f.again) no('两次输入的新密码不一样');
    await c.q.query(`update person set pw_hash=$2, must_change=false where id=$1`, [c.me.id, await hashPw(pw)]); await killSessions(c.q, c.me.id);
    return { msg: '修改了自己的密码' };
  },
};

export type Result = { ok: true; msg: string; keep?: boolean } | { ok: false; msg: string };
class Dry extends Error {}
/** 所有写操作的唯一入口：一个事务内完成权限校验、修改和留痕 */
export async function runOp(me: Me, op: string, f: Form): Promise<Result> {
  if (!Object.hasOwn(OPS, op)) return { ok: false, msg: '没有这个操作' };
  if (me.mustChange && op !== 'password') return { ok: false, msg: '请先修改初始密码' };
  try {
    const r = await tx(async q => {
      const d = await OPS[op]({ q, me, s: await scope(q, me), f, T: today() });
      if (d.dry) throw new Dry(d.msg); // 只检查：用回滚保证什么都没写
      await q.query(`insert into audit(person_id,project_id,text) values ($1,$2,$3)`, [me.id, d.project ?? null, d.audit ?? d.msg]);
      return d;
    });
    return { ok: true, msg: r.msg, keep: r.keep };
  } catch (e) {
    if (e instanceof Dry) return { ok: true, msg: e.message };
    if (e instanceof Oops) return { ok: false, msg: e.message };
    console.error('操作失败', op, e);
    return { ok: false, msg: '系统出错了，这次操作没有保存。请重试，仍然不行就联系管理员' };
  }
}
