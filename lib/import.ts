/** 从 Excel 复制粘贴导入。列用制表符分隔，和 Excel 复制出来的一样。纯解析，不碰数据库。 */
import { toDay, toIso, STAGES, type Kind, type Trig } from './rules.ts';

export type Sheet = 'projects' | 'nodes' | 'subjects';
export const SHEETS: Record<Sheet, { label: string; cols: string[]; sample: string[]; tip: string }> = {
  projects: { label: '1. 项目', cols: ['项目名称', '申办方', '中心与科室', '类型', '阶段', '目标入组', '已入组', '签约日期', '负责人', '投入%', '访视模板'], sample: ['某某 III 期', '某药业', '市一院 心内科', 'SMO', '入组', '20', '9', '2026/3/15', '张三', '30', '周访视'],
    tip: '类型填 SMO、CRO 或 SMO+CRO。负责人要先在“账号管理”里建好账号，可以留空。访视模板填 周访视、周期给药、月随访，或者留空；模板对不上方案的，导入后先到项目里修订，再导入受试者。' },
  nodes: { label: '2. 收款', cols: ['项目名称', '款项名称', '方式', '金额（元）', '收款条件', '开票日期', '已到账（元）', '到账日期'], sample: ['某某 III 期', '首付款', '里程碑', '33000', '签约', '2026/3/20', '33000', '2026/4/10'],
    tip: '方式填 里程碑、按例数、按月。收款条件填阶段名（签约、启动、入组、随访、关中心、已结束，表示进入该阶段时付），或“满10例”“满3个月”。没开票、没到账的留空。' },
  subjects: { label: '3. 受试者', cols: ['项目名称', '受试者编号', '入组日期', '已完成到哪次访视'], sample: ['某某 III 期', 'S01-001', '2026/5/6', '第 8 周'],
    tip: '编号不要填姓名。最后一列填访视计划里的名称，这一次和之前的都会记为已完成，日期按计划日期补，并注明是导入补录。留空表示只完成了入组。' },
};
export type RowIn = { line: number; c: string[] };
export function parseSheet(kind: Sheet, text: string): RowIn[] {
  const cols = SHEETS[kind].cols;
  return text.replace(/\r/g, '').split('\n').map((l, i) => ({ line: i + 1, c: l.split('\t').map(x => x.trim()) }))
    .filter(r => r.c.some(Boolean) && r.c[0].replace(/\s/g, '') !== cols[0]).map(r => ({ line: r.line, c: cols.map((_, i) => r.c[i] ?? '') }));
}
const bad = (m: string): never => { throw new Error(m); };
export function cellDate(s: string, label: string): number {
  const m = /^(20\d\d)[-/.年](\d{1,2})[-/.月](\d{1,2})日?$/.exec(s); if (!m) return bad(`${label}“${s}”不是日期，写成 2026/3/15 这样`);
  const v = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`, d = toDay(v);
  return Number.isNaN(d) || toIso(d) !== v ? bad(`${label}“${s}”不存在`) : d;
}
export function cellNum(s: string, label: string): number { const v = Number(s.replace(/[,，¥￥%元\s]/g, '')); return s && Number.isFinite(v) && v >= 0 ? v : bad(`${label}“${s}”不是数字`); }
export const cellInt = (s: string, label: string) => { const v = cellNum(s, label); return Number.isInteger(v) && v <= 100000 ? v : bad(`${label}要填整数`); };
export const cellKind = (s: string): Kind => ({ 里程碑: 'ms', 按例数: 'case', 按入组例数: 'case', 按月: 'pm', 按月按人: 'pm' } as Record<string, Kind>)[s] ?? bad(`方式“${s}”不认识`);
export const cellStage = (s: string) => { const i = STAGES.indexOf(s); return i < 0 ? bad(`阶段“${s}”不认识，应为：${STAGES.join('、')}`) : i; };
export function cellTrig(s: string): { trig: Trig; val: number } {
  const m = /^满\s*(\d{1,6})\s*(例|个月)$/.exec(s);
  if (m) return { trig: m[2] === '例' ? 'enroll' : 'month', val: Number(m[1]) };
  return STAGES.includes(s) ? { trig: 'stage', val: STAGES.indexOf(s) } : bad(`收款条件“${s}”不认识，应为阶段名、“满10例”或“满3个月”`);
}
