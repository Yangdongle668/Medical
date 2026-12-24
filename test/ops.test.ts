/** 用真实的 PostgreSQL 测写操作与权限。TEST_DATABASE_URL 指向可以建库的管理连接。 */
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { today, toIso } from '../lib/rules.ts';

const admin = process.env.TEST_DATABASE_URL; if (!admin) throw new Error('请设置 TEST_DATABASE_URL');
const name = 'linyan_test_' + process.pid, url = new URL(admin); url.pathname = '/' + name; process.env.DATABASE_URL = url.href;
const { migrate } = await import('../scripts/migrate.ts'), { demo } = await import('../scripts/demo.ts'), { pool } = await import('../lib/db.ts'), { runOp, OPS } = await import('../lib/ops.ts'), { loadState } = await import('../lib/state.ts'), auth = await import('../lib/auth.ts');
const root = async (sql: string) => { const c = new pg.Client({ connectionString: admin }); await c.connect(); await c.query(sql); await c.end(); };
const T = today(), day = (n = 0) => toIso(T + n), one = async (sql: string, a: unknown[] = []) => (await pool().query(sql, a)).rows[0];
const as = async (login: string) => (await one(`select id, name, role, sponsor_id "sponsorId", must_change "mustChange" from person where login=$1`, [login])) as import('../lib/auth.ts').Me;
const run = async (login: string, op: string, f: Record<string, unknown> = {}) => runOp(await as(login), op, Object.fromEntries(Object.entries(f).map(([k, v]) => [k, String(v)])));
const pid = async (n: string) => (await one('select id from project where name=$1', [n])).id as number;

beforeAll(async () => { await root(`create database ${name}`); await migrate(url.href); await demo(); });
// 连接池关闭后，服务器端的连接要过一小会儿才真正断开，所以等它断开再删库，不强制踢
afterAll(async () => { await pool().end(); for (let i = 0; ; i++) try { return await root(`drop database ${name}`); } catch (e) { if (i > 50 || (e as { code?: string }).code !== '55006') throw e; await new Promise(r => setTimeout(r, 100)); } });

describe('看得到什么', () => {
  it('老板看全部；CRC 只看自己的项目，看不到金额和成本', async () => {
    const b = await loadState(await as('boss')); expect(b.projects.length).toBe(24); expect(b.projects.some(p => p.nodes.length)).toBe(true);
    const c = await loadState(await as('linxiao')); expect(c.projects.map(p => p.name)).toEqual(['降压片 III 期', '胰岛素类似物 III 期', '肺癌二线治疗 II 期']);
    expect(c.projects.every(p => p.nodes.length === 0)).toBe(true); expect(c.people.every(w => w.cost === 0)).toBe(true); expect(new Set(c.visits.map(v => v.projectId)).size).toBe(3);
  });
  it('财务看得到钱，看不到受试者', async () => { const f = await loadState(await as('finance')); expect(f.projects.length).toBe(24); expect(f.projects[0].nodes.length).toBeGreaterThan(0); expect([f.subjects.length, f.visits.length, f.issues.length]).toEqual([0, 0, 0]); });
  it('申办方只看自己的项目，没有合同、人员、问题内容', async () => {
    const s = await loadState(await as('jiayaoye')); expect(new Set(s.projects.map(p => p.sponsor))).toEqual(new Set(['甲药业']));
    expect([s.people.length, s.asg.length, s.expenses.length, s.tasks.length, s.subjects.length]).toEqual([0, 0, 0, 0, 0]); expect(s.projects.every(p => !p.nodes.length)).toBe(true); expect(s.issues.length).toBeGreaterThan(0); expect(s.issues.every(i => i.text === '')).toBe(true);
  });
});

describe('不能做什么', () => {
  it('申办方一个写操作都做不了', async () => {
    const p = await pid('降压片 III 期'), ids = { project: p, id: 1, to: 3, amount: 1, on: day(), due: day(), why: 'x', text: 'x', person: 3, owner: 3, fte: 30, count: 1, target: 99, name: 'x', site: 'x', baseline: day(), days: 30, resolution: 'x', report: 'x', note: 'x', plan: '基线,0,0,0', source: '自查', kind: '常规监查', nature: 'cost' };
    for (const op of Object.keys(OPS).filter(o => o !== 'password')) expect([op, (await run('jiayaoye', op, ids)).ok]).toEqual([op, false]);
  });
  it('CRC 不能动钱、不能派工、不能碰别人的项目', async () => {
    const n = await one(`select n.id from node n join project p on p.id=n.project_id where p.name='降压片 III 期' limit 1`);
    for (const [op, f] of [['node.pay', { id: n.id, amount: 1, on: day() }], ['node.invoice', { id: n.id, on: day() }], ['person.add', { name: 'x', login: 'xx', role: 'boss' }], ['handover', { id: 3 }], ['tier', { on: 1 }]] as const) expect(await run('linxiao', op, f)).toEqual({ ok: false, msg: '没有权限做这个操作' });
    expect(await run('linxiao', 'enroll', { project: await pid('哮喘吸入剂 III 期'), baseline: day() })).toEqual({ ok: false, msg: '没有找到这个项目' });
    const v = await one(`select v.id from visit v join subject s on s.id=v.subject_id join project p on p.id=s.project_id where p.name='哮喘吸入剂 III 期' and v.done_on is null limit 1`);
    expect((await run('linxiao', 'visit.done', { id: v.id, on: day(), why: 'x' })).msg).toBe('没有找到这个项目');
  });
  it('没改初始密码前不能做别的；原型链上的名字不是操作', async () => { const m = await as('linxiao'); expect((await runOp({ ...m, mustChange: true }, 'task.add', {})).msg).toBe('请先修改初始密码'); expect((await runOp(m, 'constructor', {})).ok).toBe(false); });
});

describe('进度带出回款', () => {
  it('入组到第 10 例触发收款节点，开票、分次到账、不能超收', async () => {
    const p = await pid('降压片 III 期'), n = await one(`select id, amount from node where project_id=$1 and name='入组满 10 例'`, [p]);
    expect((await run('boss', 'node.invoice', { id: n.id, on: day() })).msg).toBe('还没有达到收款条件');
    const e = await run('linxiao', 'enroll', { project: p, baseline: day() }); expect(e.ok).toBe(true); expect(e.msg).toContain('已达到一个收款条件'); expect(e.msg).not.toMatch(/万|元/);
    expect((await one(`select count(*)::int n from visit v join subject s on s.id=v.subject_id where s.project_id=$1 and s.baseline=$2 and s.code='P01-010'`, [p, day()])).n).toBe(7); // 用的是第 2 版计划
    expect((await run('finance', 'node.invoice', { id: n.id, on: day(1) })).msg).toBe('开票日期不能晚于今天');
    expect((await run('finance', 'node.invoice', { id: n.id, on: day() })).ok).toBe(true);
    expect((await run('finance', 'node.pay', { id: n.id, amount: n.amount + 1, on: day() })).ok).toBe(false);
    const both = await Promise.all([run('finance', 'node.pay', { id: n.id, amount: n.amount, on: day() }), run('boss', 'node.pay', { id: n.id, amount: n.amount, on: day() })]);
    expect(both.filter(r => r.ok).length).toBe(1); // 两个人同时登记同一笔，只成功一次
    expect((await run('boss', 'node.uninvoice', { id: n.id, why: 'x' })).msg).toContain('已经有到账记录');
  });
  it('两个人同时登记最后一例，不会超过目标', async () => {
    const p = await pid('慢阻肺真实世界研究'); await run('wutong', 'enroll', { project: p, count: 15 });
    const r = await Promise.all([run('wutong', 'enroll', { project: p, count: 1 }), run('boss', 'enroll', { project: p, count: 1 })]);
    expect(r.filter(x => x.ok).length).toBe(1); expect((await one('select enrolled n from project where id=$1', [p])).n).toBe(60);
  });
  it('合同变更：加例数只新增节点，原因必填并留痕', async () => {
    const p = await pid('慢阻肺真实世界研究'), before = (await one('select count(*)::int n from node where project_id=$1', [p])).n;
    expect((await run('boss', 'contract.add', { project: p, target: 70, casePrice: 2000, caseEvery: 5 })).msg).toBe('请填写变更原因');
    expect((await run('boss', 'contract.add', { project: p, target: 70, casePrice: 2000, caseEvery: 5, why: '申办方追加' })).ok).toBe(true);
    expect((await one('select count(*)::int n from node where project_id=$1', [p])).n).toBe(before + 2); expect((await one('select text from audit order by id desc limit 1')).text).toContain('申办方追加');
  });
  it('新建项目：混合条款与自定义访视计划', async () => {
    const f = { name: '新项目', sponsor: '新申办方', site: 'x', type: 'SMO', target: 10, start: day(), signed: 10000, casePrice: 1000, caseEvery: 5, rate: 5000, heads: 1, months: 6, cycle: 3, plan: '基线,0,0,0\n第 1 周,7,1,1', owner: (await as('xunuo')).id, fte: 20 };
    expect((await run('boss', 'project.create', { ...f, signed: '', casePrice: '', rate: '' })).msg).toBe('请至少填写一种收款方式');
    expect((await run('boss', 'project.create', f)).msg).toContain('合同额 5 万'); expect((await run('boss', 'project.create', f)).msg).toBe('已经有同名项目');
  });
});

describe('访视', () => {
  const open = (p: string) => one(`select v.id, v.win_end from visit v join subject s on s.id=v.subject_id join project p on p.id=s.project_id where p.name=$1 and v.done_on is null and v.win_end < $2 limit 1`, [p, day()]);
  it('超窗必须写原因；实习生完成后要带教确认', async () => {
    const v = await open('降压片 III 期'); expect((await run('xiaofang', 'visit.done', { id: v.id, on: day() })).msg).toBe('日期在窗口外，请填写原因');
    expect((await run('xiaofang', 'visit.done', { id: v.id, on: day(), why: '受试者外出' })).msg).toContain('等待带教确认');
    expect((await run('xiaofang', 'visit.confirm', { id: v.id })).ok).toBe(false); expect((await run('linxiao', 'visit.confirm', { id: v.id })).ok).toBe(true);
  });
  it('编号不能写成姓名；退出后不再提示访视；误录作废只减一次', async () => {
    const p = await pid('降压片 III 期'); expect((await run('linxiao', 'enroll', { project: p, baseline: day(), code: '张三' })).ok).toBe(false);
    expect((await run('linxiao', 'enroll', { project: p, baseline: day(), code: 'A-1' })).ok).toBe(true); const s = await one(`select id from subject where code='A-1'`), n = (await one('select enrolled n from project where id=$1', [p])).n;
    expect((await run('linxiao', 'subject.withdraw', { id: s.id, on: day(), why: '撤回同意' })).ok).toBe(true);
    expect((await loadState(await as('linxiao'))).visits.filter(v => v.subjectId === s.id && v.done === null).length).toBe(0);
    const r = await Promise.all([1, 2].map(() => run('boss', 'subject.void', { id: s.id, why: '录错' }))); expect(r.filter(x => x.ok).length).toBe(1);
    expect((await one('select enrolled n from project where id=$1', [p])).n).toBe(n - 1);
  });
  it('修订计划：已完成的保留，只替换没做的', async () => {
    const p = await pid('哮喘吸入剂 III 期'), done = `select count(*)::int n from visit v join subject s on s.id=v.subject_id where s.project_id=$1 and v.done_on is not null`, a = (await one(done, [p])).n;
    expect((await run('chenhe', 'plan.save', { project: p, plan: '基线,0,0,0\n第 2 周,14,3,3\n第 36 周,252,7,7', note: '修订', move: 1 })).ok).toBe(true);
    expect((await one(done, [p])).n).toBe(a); expect((await one(`select count(*)::int n from visit v join subject s on s.id=v.subject_id where s.project_id=$1 and v.done_on is null and v.name not in ('第 2 周','第 36 周')`, [p])).n).toBe(0);
    expect((await one(`select count(*)::int n from visit v join subject s on s.id=v.subject_id where s.project_id=$1 and v.name='第 36 周'`, [p])).n).toBe(6);
  });
});

describe('人员', () => {
  it('组长层级可选：开启后组长看得到组员的项目，关闭后收回', async () => {
    const a = await as('linxiao'), b = await as('chenhe'); expect((await run('boss', 'person.lead', { id: b.id, lead: a.id })).msg).toBe('还没有启用组长层级');
    await run('boss', 'tier', { on: 1 }); expect((await run('boss', 'person.lead', { id: b.id, lead: a.id })).ok).toBe(true); expect((await loadState(a)).projects.length).toBe(6); expect((await loadState(b)).projects.length).toBe(3);
    expect((await run('boss', 'person.lead', { id: a.id, lead: b.id })).ok).toBe(false); await run('boss', 'tier', { on: 0 }); expect((await loadState(a)).projects.length).toBe(3);
  });
  it('有工作没交接不能停用；交接后项目、问题、任务一起转走，权限立即收回', async () => {
    const w = await as('zhouning'), to = await as('zhengyi'); expect((await run('boss', 'person.off', { id: w.id })).ok).toBe(false); expect((await one('select id from person where login=$1', ['xiaoye'])).id).toBeTruthy();
    const f = Object.fromEntries((await loadState(w)).projects.map(p => ['p' + p.id, to.id])); expect((await run('boss', 'handover', { id: w.id, ...f })).msg).toBe('周宁交接 3 个项目');
    const s = await loadState(w); expect([s.projects.length, s.tasks.length]).toEqual([2, 0]); // 自己的没了，还看得到带教实习生的两个
    expect((await one('select count(*)::int n from issue where owner_id=$1 and closed_on is null', [w.id])).n).toBe(0);
    expect((await run('boss', 'person.off', { id: w.id })).msg).toContain('带教的实习生');
  });
  it('建账号、首登改密码、停用后会话失效', async () => {
    const r = await run('boss', 'person.add', { name: '新人', login: 'newbie', role: 'crc' }), pw = r.msg.match(/初始密码 (\S+?)。/)![1]; expect((await one('select text from audit order by id desc limit 1')).text).not.toContain(pw);
    const l = await auth.login('NewBie', pw) as { token: string }; expect((await auth.meByToken(l.token))?.mustChange).toBe(true);
    expect((await run('newbie', 'password', { old: pw, next: 'short', again: 'short' })).ok).toBe(false); expect((await run('newbie', 'password', { old: pw, next: 'long-enough-1', again: 'long-enough-1' })).ok).toBe(true); expect(await auth.meByToken(l.token)).toBeNull();
    const l2 = await auth.login('newbie', 'long-enough-1') as { token: string }; expect(await auth.meByToken(l2.token)).toBeTruthy(); await run('boss', 'person.off', { id: (await as('newbie')).id }); expect(await auth.meByToken(l2.token)).toBeNull(); expect(await auth.login('newbie', 'long-enough-1')).toHaveProperty('err');
  });
  it('账号可以改名改登录名、实习生转正、重新启用；不合规的改动会被拦住', async () => {
    const add = async (login: string, role: string, x = {}) => { expect((await run('boss', 'person.add', { name: login, login, role, ...x })).ok).toBe(true); return as(login); }, c1 = await add('acc1', 'crc'), i1 = await add('acc2', 'intern', { mentor: c1.id });
    const edit = (id: number, f: Record<string, unknown>) => run('boss', 'person.edit', { id, ...f });
    expect((await run('finance', 'person.edit', { id: c1.id, name: 'x', login: 'xx' })).ok).toBe(false); expect((await edit(i1.id, { name: '某人', login: 'boss', role: 'intern', mentor: c1.id })).msg).toBe('这个登录名已经有人用了');
    expect((await edit(c1.id, { name: 'acc1', login: 'acc1', role: 'finance' })).msg).toContain('带教的实习生'); expect((await edit((await as('boss')).id, { name: '老板', login: 'boss', role: 'crc' })).msg).toBe('不能修改自己的角色');
    expect((await edit((await as('linxiao')).id, { name: '林晓', login: 'linxiao', role: 'cra' })).msg).toContain('没交接'); expect((await edit(i1.id, { name: '转正', login: 'acc3', role: 'crc', cost: 9000 })).msg).toBe('修改acc2的账号：姓名改为转正，登录名改为 acc3，角色由实习生改为CRC');
    expect(await one('select role, mentor_id m, monthly_cost c from person where id=$1', [i1.id])).toEqual({ role: 'crc', m: null, c: 9000 });
    expect((await edit((await as('jiayaoye')).id, { name: '新联系人', login: 'jiayaoye', role: 'boss' })).ok).toBe(true); expect((await as('jiayaoye')).role).toBe('sponsor');
    expect((await run('boss', 'person.on', { id: c1.id })).ok).toBe(false); expect((await run('boss', 'person.off', { id: c1.id })).ok).toBe(true); expect((await run('finance', 'person.on', { id: c1.id })).ok).toBe(false);
    const r = await run('boss', 'person.on', { id: c1.id }), pw = r.msg.match(/初始密码 (\S+?)。/)![1]; expect(await auth.login('acc1', pw)).toHaveProperty('token'); expect((await one('select last_login t from person where id=$1', [c1.id])).t).toBeTruthy(); expect((await one('select text from audit order by id desc limit 1')).text).toBe('重新启用acc1的账号');
  });
  it('连续输错 5 次锁定，账号不存在时说法相同', async () => { for (let i = 0; i < 5; i++) expect(await auth.login('hejia', 'bad')).toEqual({ err: '账号或密码不对' }); expect(await auth.login('hejia', 'demo-123456')).toEqual({ err: '错误次数太多，请 15 分钟后再试' }); expect(await auth.login('nobody', 'x')).toEqual({ err: '账号或密码不对' }); });
});
describe('从 Excel 导入', () => {
  const tsv = (...r: string[][]) => r.map(x => x.join('\t')).join('\r\n'), imp = (k: string, text: string, dry = '') => run('boss', 'import.' + k, { text, dry }), us = (n: number) => day(n).replace(/-0?/g, '/');
  const P1 = ['导入甲', '导入申办方', '市一院', 'SMO', '入组', '20', '2', us(-100), '许诺', '30%', '周访视'];
  it('只有老板能导；先检查不写入；重复导入会跳过', async () => {
    expect((await run('finance', 'import.projects', { text: tsv(P1) })).ok).toBe(false);
    expect((await imp('projects', tsv(['项目名称'], P1), '1')).msg).toBe('检查通过：将导入 1 条项目'); expect(await one(`select 1 from project where name='导入甲'`)).toBeUndefined();
    expect((await imp('projects', tsv(P1))).msg).toBe('导入项目 1 条'); expect((await imp('projects', tsv(P1))).msg).toBe('导入项目 0 条，跳过已存在的 1 条');
    expect((await one(`select fte from assignment where project_id=$1`, [await pid('导入甲')])).fte).toBe(0.3);
  });
  it('有一行不对就整批不导，并指出每一行', async () => {
    const r = await imp('projects', tsv(['导入乙', ...P1.slice(1)], ['导入丙', ...P1.slice(1, 7), '3月5日', '', '', ''], ['导入丁', ...P1.slice(1, 8), '查无此人', '', '']));
    expect(r.ok).toBe(false); expect(r.msg).toContain('第 2 行'); expect(r.msg).toContain('第 3 行：没有能负责这类项目的“查无此人”'); expect(await one(`select 1 from project where name='导入乙'`)).toBeUndefined();
  });
  it('收款带开票和到账', async () => {
    expect((await imp('nodes', tsv(['导入甲', '首付款', '里程碑', '33,000', '签约', us(-90), '33000', us(-60)], ['导入甲', '第二笔', '按例数', '10000', '满3例', '', '', '']))).msg).toBe('导入收款 2 条');
    const p = (await loadState(await as('boss'))).projects.find(x => x.name === '导入甲')!; expect(p.nodes.map(n => [n.amount, n.receipts.length, n.trig, n.val])).toEqual([[33000, 1, 'stage', 0], [10000, 0, 'enroll', 3]]);
    expect((await imp('nodes', tsv(['导入甲', '坏', '里程碑', '100', '签约', '', '50', us(-1)]))).msg).toContain('没有开票日期');
  });
  it('受试者补录：不重复累计入组数，补录的访视有注明，姓名会被拒绝', async () => {
    expect((await imp('subjects', tsv(['导入甲', '张三', us(-60), '']))).msg).toContain('不要填姓名'); expect((await imp('subjects', tsv(['导入甲', 'X-1', us(-10), '第 24 周']))).msg).toContain('不可能已经完成');
    expect((await imp('subjects', tsv(['导入甲', 'X-1', us(-60), '第4周'], ['导入甲', 'X-2', us(-50), '']))).ok).toBe(true);
    const p = await pid('导入甲'); expect((await one('select enrolled n from project where id=$1', [p])).n).toBe(2);
    expect((await pool().query(`select v.reason from visit v join subject s on s.id=v.subject_id where s.code='X-1' and v.done_on is not null order by seq`)).rows.map(r => r.reason)).toEqual(['', '导入补录，日期为计划日期', '导入补录，日期为计划日期']);
    const e = await run('xunuo', 'enroll', { project: p, baseline: day() }); expect(e.msg).toContain('入组 3/20'); expect(e.msg).toContain('已达到一个收款条件');
  });
});
it('企业微信提醒：不含金额，一天一次，失败可重试，地址受限', async () => {
  const { remindOnce, remindText } = await import('../scripts/remind.ts'), hook = 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=k', sent: string[] = [];
  const ok = (async (_: string, o: RequestInit) => { sent.push(String(o.body)); return Response.json({ errcode: 0, errmsg: 'ok' }); }) as unknown as typeof fetch, down = (async () => { throw new Error('断网'); }) as unknown as typeof fetch;
  const t = (await remindText())!; expect(t).toContain('待办提醒'); expect(t).not.toMatch(/元|\d 万|催款|开票/); expect(Buffer.byteLength(t)).toBeLessThan(2048);
  await expect(remindOnce('https://evil.example/cgi-bin/webhook/send?key=k', ok)).rejects.toThrow('不是企业微信'); await expect(remindOnce(hook, down)).rejects.toThrow('断网');
  expect(await remindOnce(hook, ok)).toBe('已发送'); expect(await remindOnce(hook, ok)).toBe('今天已经发过'); expect(sent.length).toBe(1);
});
it('CRA 只看分给自己的项目，能监查，不能登记入组和看金额', async () => {
  const s = await loadState(await as('luyan')); expect(s.projects.map(p => p.name)).toEqual(['支架上市后随访']); expect(s.projects[0].nodes).toEqual([]); const p = s.projects[0].id;
  expect((await run('luyan', 'monitor.add', { project: p, kind: '常规监查', on: day() })).ok).toBe(true); const m = await one('select max(id) id from monitor'); expect((await run('luyan', 'monitor.report', { id: m.id, report: '无异常' })).ok).toBe(true);
  expect((await run('luyan', 'issue.add', { project: p, text: '缺签名', due: day(7), source: '本公司监查' })).msg).toContain('转给陆言'); expect((await run('luyan', 'enroll', { project: p, count: 1 })).msg).toBe('没有权限做这个操作'); expect((await run('luyan', 'monitor.add', { project: await pid('眼底病变 II 期'), kind: '常规监查', on: day() })).msg).toBe('没有找到这个项目');
});
it('费用审批与代垫收回', async () => {
  const p = await pid('降压片 III 期'); await run('linxiao', 'expense.add', { project: p, text: '交通', amount: 50, on: day(), nature: 'cost' }); const x = await one(`select id from expense where text='交通'`);
  expect((await run('finance', 'expense.set', { id: x.id, to: 'approved' })).ok).toBe(false); expect((await run('boss', 'expense.set', { id: x.id, to: 'approved' })).ok).toBe(true); expect((await run('boss', 'expense.set', { id: x.id, to: 'recovered' })).ok).toBe(false);
});
it('操作记录改不了也删不掉', async () => { for (const q of ['delete from audit', `update audit set text='x'`, 'truncate audit']) await expect(pool().query(q)).rejects.toThrow('不能修改或删除'); });
it('重复执行迁移没有副作用；演示数据拒绝灌进非空库', async () => { expect(await migrate(url.href)).toEqual([]); await expect(demo()).rejects.toThrow('空库'); });
