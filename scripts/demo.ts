/** 灌一套虚构数据，只允许用在空库上。所有账号密码都是 demo-123456，绝不要用在正式环境。 */
import { pathToFileURL } from 'node:url';
import { hashPw } from '../lib/auth.ts';
import { pool, tx } from '../lib/db.ts';
import { buildNodes, parsePlan, PLAN_TEMPLATES, schedule, today, toIso, addMonths, type Terms } from '../lib/rules.ts';

const PEOPLE: [string, string, string, number, number | null, string?][] = [
  ['boss', '老板', 'boss', 0, null], ['finance', '财务', 'finance', 0, null],
  ['luyan', '陆言', 'cra', 16000, 200], ['linxiao', '林晓', 'crc', 15000, 400], ['chenhe', '陈禾', 'crc', 14000, 210], ['zhouning', '周宁', 'crc', 14000, 25], ['wutong', '吴桐', 'crc', 13000, 500], ['hejia', '何嘉', 'crc', 13000, 330], ['xunuo', '许诺', 'crc', 12000, 620], ['zhengyi', '郑一', 'crc', 12000, 150],
  ['xiaofang', '小方', 'intern', 4000, 300, 'linxiao'], ['xiaoye', '小叶', 'intern', 4000, -6, 'zhouning'], ['xiaotang', '小唐', 'intern', 4000, 480, 'hejia']];
// 名称 申办方 中心 类型 阶段 目标 入组 CRC 实习生 合同额(万) 收款 已进行月 未开票 未到账 开票天数 访视模板
const PROJECTS: [string, string, string, string, number, number, number, string, string, number, string, number, number, number, number, string][] = [
  ['降压片 III 期', '甲药业', '市一院 心内科', 'SMO', 2, 20, 9, 'linxiao', 'xiaofang', 22, 'x', 8, 0, 0, 0, '周访视'], ['胰岛素类似物 III 期', '甲药业', '省人民 内分泌科', 'SMO', 2, 24, 17, 'linxiao', '', 25, 'm', 10, 1, 0, 0, '周访视'],
  ['肺癌二线治疗 II 期', '乙生物', '肿瘤医院 胸部内科', 'SMO', 2, 12, 7, 'linxiao', 'xiaofang', 29, 'c', 11, 0, 1, 72, '周期给药'], ['心衰注册登记', '丙制药', '市一院 心内科', 'SMO', 3, 30, 30, 'chenhe', '', 17, 'm', 16, 1, 0, 0, '月随访'],
  ['哮喘吸入剂 III 期', '丙制药', '市二院 呼吸科', 'SMO', 2, 16, 6, 'chenhe', '', 18, 'c', 7, 1, 0, 0, '周访视'], ['银屑病单抗 III 期', '乙生物', '省皮肤病院', 'SMO', 2, 18, 11, 'chenhe', '', 27, 'x', 9, 1, 0, 0, '周访视'],
  ['胃癌新辅助 II 期', '丁医药', '肿瘤医院 胃肠外科', 'SMO', 2, 10, 5, 'zhouning', 'xiaoye', 23, 'm', 9, 0, 1, 20, '周期给药'], ['类风湿关节炎 III 期', '丁医药', '省人民 风湿科', 'SMO', 3, 20, 20, 'zhouning', 'xiaoye', 24, 'c', 15, 0, 1, 66, '周访视'],
  ['抗凝药上市后研究', '甲药业', '市二院 血管外科', 'SMO', 1, 40, 0, 'zhouning', '', 19, 'm', 2, 0, 0, 0, ''], ['骨质疏松 III 期', '戊生物', '市一院 骨科', 'SMO', 2, 22, 13, 'wutong', '', 20, 't', 8, 0, 1, 30, '周访视'],
  ['慢阻肺真实世界研究', '戊生物', '市二院 呼吸科', 'SMO', 2, 60, 44, 'wutong', '', 16, 'c', 10, 1, 0, 0, ''], ['抑郁症 II 期', '乙生物', '精神卫生中心', 'SMO', 4, 14, 14, 'wutong', '', 18, 'm', 19, 0, 0, 0, ''],
  ['乙肝抗病毒 III 期', '丙制药', '传染病院 肝病科', 'SMO', 3, 16, 16, 'hejia', 'xiaotang', 20, 'x', 14, 0, 1, 12, '月随访'], ['偏头痛 III 期', '甲药业', '省人民 神经内科', 'SMO', 2, 18, 4, 'hejia', '', 19, 'm', 9, 0, 0, 0, '周访视'],
  ['人工关节器械试验', '己医疗', '市一院 骨科', 'SMO', 2, 15, 8, 'hejia', 'xiaotang', 14, 'c', 7, 0, 1, 58, '月随访'], ['血糖仪比对试验', '己医疗', '市二院 检验科', 'SMO', 5, 100, 100, 'xunuo', '', 7, 'm', 10, 1, 0, 0, ''],
  ['肾病贫血 III 期', '丁医药', '省人民 肾内科', 'SMO', 2, 14, 9, 'xunuo', '', 21, 'c', 9, 0, 0, 0, '周访视'], ['带状疱疹疫苗 III 期', '戊生物', '区疾控中心', 'SMO', 1, 80, 0, 'xunuo', '', 30, 'c', 3, 0, 0, 0, ''],
  ['眼底病变 II 期', '乙生物', '眼科医院', 'SMO+CRO', 2, 12, 6, 'zhengyi', '', 26, 'x', 8, 0, 0, 0, '月随访'], ['儿童退热剂 III 期', '丙制药', '儿童医院 急诊科', 'SMO', 2, 30, 22, 'zhengyi', '', 16, 'c', 8, 0, 1, 18, ''],
  ['支架上市后随访', '己医疗', '市一院 心内科', 'CRO', 3, 50, 50, '', '', 23, 't', 13, 1, 1, 61, ''], ['伤口敷料器械试验', '己医疗', '市二院 烧伤科', 'CRO', 2, 20, 12, '', '', 16, 'c', 7, 1, 0, 0, ''],
  ['保健品功效研究', '戊生物', '社区卫生中心', 'CRO', 5, 40, 40, '', '', 10, 'm', 9, 0, 1, 25, ''], ['中成药 IV 期', '丁医药', '中医院 脾胃科', 'CRO', 0, 60, 0, '', '', 17, 'm', 1, 0, 1, 10, '']];
const terms = (k: string, w: number, target: number): Terms => { const a = w * 1e4;
  return k === 'm' ? { signed: a * .3, started: a * .2, full: a * .3, closed: a * .2 } : k === 'c' ? { started: a * .2, casePrice: a * .8 / target, caseEvery: Math.ceil(target / 4) } : k === 't' ? { rate: a / 18, heads: 1, months: 18, cycle: 3 }
    : { signed: a * .15, closed: a * .1, casePrice: a * .5 / target, caseEvery: 5, rate: a * .25 / 12, heads: 1, months: 12, cycle: 3 }; };

export async function demo() {
  const T = today(), pw = await hashPw('demo-123456');
  await tx(async q => {
    if ((await q.query('select 1 from person limit 1')).rowCount) throw new Error('库里已经有账号，演示数据只能灌进空库');
    const W: Record<string, number> = {}, P: number[] = [], one = async (sql: string, a: unknown[]) => (await q.query(sql + ' returning id', a)).rows[0].id as number;
    for (const [login, name, role, cost, g, m] of PEOPLE) W[login] = await one(`insert into person(login,name,role,monthly_cost,gcp_expiry,mentor_id,pw_hash,must_change) values ($1,$2,$3,$4,$5,$6,$7,false)`, [login, name, role, cost, g === null ? null : toIso(T + g), m ? W[m] : null, pw]);
    for (const [i, r] of PROJECTS.entries()) {
      const [name, sp, site, type, stage, target, enrolled, crc, intern, total, pay, months, un, up, age, tpl] = r, start = addMonths(T, -months) - 4;
      const s = await one(`insert into sponsor(name) values ($1) on conflict (name) do update set name=excluded.name`, [sp]);
      const id = await one(`insert into project(name,sponsor_id,site,type,stage,target,enrolled,start_on) values ($1,$2,$3,$4,$5,$6,$7,$8)`, [name, s, site, type, stage, target, enrolled, toIso(start)]); P.push(id);
      const fte = [.1, .3, .35, .25, .15, .1][stage], from = toIso(start);
      if (crc) await one(`insert into assignment(project_id,person_id,fte,from_on) values ($1,$2,$3,$4)`, [id, W[crc], fte, from]);
      if (intern) await one(`insert into assignment(project_id,person_id,fte,from_on) values ($1,$2,$3,$4)`, [id, W[intern], fte, toIso(T - 70)]);
      if (type !== 'SMO') await one(`insert into assignment(project_id,person_id,fte,from_on) values ($1,$2,$3,$4)`, [id, W.boss, .1, from]);
      const ns = buildNodes(terms(pay, total, target), target), hit = ns.filter(n => n.trig === 'stage' ? stage >= n.val : n.trig === 'enroll' ? enrolled >= n.val : addMonths(start, n.val) <= T), nInv = hit.length - un, nPaid = nInv - up;
      for (const n of ns) {
        const k = hit.indexOf(n), inv = k < 0 || k >= nInv ? null : k >= nPaid ? T - age : Math.max(start, T - 30 - (nPaid - k - 1) * 45 - i * 3);
        const nid = await one(`insert into node(project_id,kind,name,trig,val,amount,invoiced_on) values ($1,$2,$3,$4,$5,$6,$7)`, [id, n.kind, n.name, n.trig, n.val, n.amount, inv === null ? null : toIso(inv)]);
        if (k >= 0 && k < nPaid) await one(`insert into receipt(node_id,amount,received_on) values ($1,$2,$3)`, [nid, n.amount, toIso(Math.min(T, inv! + 22 + i % 7))]);
      }
      if (!tpl) continue;
      const v1 = parsePlan(PLAN_TEMPLATES[tpl]), pl = [{ id: await one(`insert into plan(project_id,version,note,visits) values ($1,1,'初版',$2)`, [id, JSON.stringify(v1)]), v: v1 }];
      if (i === 0) { const v2 = [...v1]; v2.splice(5, 0, { name: '第 16 周', day: 112, before: 7, after: 7 }); pl.push({ id: await one(`insert into plan(project_id,version,note,visits) values ($1,2,'新增第 16 周访视',$2)`, [id, JSON.stringify(v2)]), v: v2 }); }
      let miss = i === 0 || i === 6;
      for (let k = 1; k <= enrolled; k++) {
        const p = pl.length > 1 && k > enrolled - 3 ? pl[1] : pl[0], base = T - 6 - (enrolled - k) * Math.min(11, Math.floor((months * 30 - 60) / enrolled)) - (i * 5 + k * 3) % 6 - (stage === 3 ? 70 : 0);
        const sid = await one(`insert into subject(project_id,plan_id,code,baseline) values ($1,$2,$3,$4)`, [id, p.id, `S${String(i + 1).padStart(2, '0')}-${String(k).padStart(3, '0')}`, toIso(base)]);
        for (const x of schedule(p.v, base)) {
          let done = x.end < T || (x.due <= T && (k + x.seq) % 2 === 1);
          if (miss && x.seq && x.end < T && T - x.end < 12) { done = false; miss = false; }
          await q.query(`insert into visit(subject_id,seq,name,due,win_start,win_end,done_on,done_by,confirmed) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [sid, x.seq, x.name, toIso(x.due), toIso(x.start), toIso(x.end), done ? toIso(Math.min(x.due, T)) : null, done ? W[crc] : null, done]);
        }
      }
    }
    await q.query(`insert into assignment(project_id,person_id,fte,from_on) values ($1,$2,.2,$3)`, [P[20], W.luyan, toIso(T - 90)]);
    const day = (n: number) => toIso(T + n);
    for (const [p, t, w, d, s] of [[0, '2 份知情同意书缺研究者签署日期', 'linxiao', -3, '申办方监查'], [6, '药品温度记录缺 3 天', 'zhouning', 2, '申办方监查'], [18, 'AE 记录与病历描述不一致', 'zhengyi', 5, '本公司监查'], [21, '受试者日记卡未回收 4 份', 'boss', -1, '本公司监查'], [9, '实验室正常值范围未更新', 'wutong', 8, '申办方监查']] as const) await q.query(`insert into issue(project_id,text,owner_id,due,source) values ($1,$2,$3,$4,$5)`, [P[p], t, W[w], day(d), s]);
    for (const [p, k, d, r] of [[22, '关中心访视', -20, '文件夹齐全，剩余物资已回收，无未关闭问题。'], [18, '常规监查', -9, ''], [21, '常规监查', 4, ''], [20, '常规监查', 11, ''], [23, '启动访视', 18, '']] as const) await q.query(`insert into monitor(project_id,kind,planned_on,report) values ($1,$2,$3,$4)`, [P[p], k, day(d), r]);
    for (const [p, w, t, a, d, v, s] of [[0, 'linxiao', '受试者交通补贴', 6000, -40, true, 'approved'], [2, 'linxiao', '检查费代垫', 18000, -33, true, 'approved'], [6, 'zhouning', '受试者营养补贴', 9000, -12, true, 'pending'], [20, 'boss', '监查差旅', 4500, -28, false, 'approved'], [9, 'wutong', '快递与耗材', 800, -6, false, 'pending'], [7, 'zhouning', '检查费代垫', 22000, -55, true, 'recovered']] as const) await q.query(`insert into expense(project_id,person_id,text,amount,spent_on,advance,status) values ($1,$2,$3,$4,$5,$6,$7)`, [P[p], W[w], t, a, day(d), v, s]);
    for (const [p, t, w, d] of [[8, '提交伦理初审资料', 'zhouning', 3], [17, '确认冷链设备到位', 'xunuo', 6], [23, '与机构办确认立项材料', 'boss', 1], [0, '整理上周访视原始资料', 'xiaofang', 0], [12, '归档检验报告单', 'xiaotang', 2]] as const) await q.query(`insert into task(project_id,text,owner_id,due) values ($1,$2,$3,$4)`, [P[p], t, W[w], day(d)]);
    const sp = (await q.query(`select id from sponsor where name='甲药业'`)).rows[0].id;
    await q.query(`insert into person(login,name,role,sponsor_id,pw_hash,must_change) values ('jiayaoye','甲药业联系人','sponsor',$1,$2,false)`, [sp, pw]);
    await q.query(`insert into audit(text) values ('灌入演示数据')`);
  });
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) { await demo(); await pool().end(); console.log('演示数据已就绪。登录名 boss、finance、linxiao、xiaofang、jiayaoye 等，密码都是 demo-123456'); }
