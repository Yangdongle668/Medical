import { describe, expect, it } from 'vitest';
import { addMonths, buildNodes, earnedOf, labourOf, left, nodeState, paidOf, parsePlan, PLAN_TEMPLATES, schedule, sum, toDay, today, toIso, visitState, type PayNode, type Project, type Visit } from '../lib/rules.ts';

const D = toDay('2026-03-10');
const node = (o: Partial<PayNode>): PayNode => ({ id: 1, kind: 'ms', name: 'x', trig: 'stage', val: 0, amount: 100, invoiced: null, invoiceNo: '', receipts: [], ...o });
const proj = (o: Partial<Project>): Project => ({ id: 1, name: 'p', sponsor: 's', site: 'c', type: 'SMO', stage: 2, target: 20, enrolled: 9, start: D - 100, nodes: [], ...o });

describe('日期', () => {
  it('今天按北京时间算', () => { expect(toIso(today(new Date('2026-03-09T16:30:00Z')))).toBe('2026-03-10'); expect(toIso(today(new Date('2026-03-09T15:59:00Z')))).toBe('2026-03-09'); });
  it('加月份遇到月底不溢出', () => { expect(toIso(addMonths(toDay('2026-01-31'), 1))).toBe('2026-02-28'); expect(toIso(addMonths(toDay('2026-11-30'), 3))).toBe('2027-02-28'); });
});
describe('收款条款', () => {
  it('三种方式可以混用，合计正确', () => {
    const n = buildNodes({ signed: 30000, closed: 20000, casePrice: 5000, caseEvery: 5, rate: 10000, heads: 2, months: 12, cycle: 3 }, 12);
    expect(new Set(n.map(x => x.kind))).toEqual(new Set(['ms', 'case', 'pm']));
    expect(sum(n, x => x.amount)).toBe(50000 + 60000 + 240000);
    expect(n.filter(x => x.kind === 'case').map(x => [x.val, x.amount])).toEqual([[5, 25000], [10, 25000], [12, 10000]]);
    expect(n.filter(x => x.kind === 'pm').map(x => x.val)).toEqual([3, 6, 9, 12]);
  });
  it('追加条款从已有的例数和月数之后接着算', () => {
    const n = buildNodes({ casePrice: 5000, caseEvery: 5, rate: 100, months: 2, cycle: 1 }, 30, 20, 12);
    expect(n.map(x => [x.kind, x.val])).toEqual([['case', 25], ['case', 30], ['pm', 13], ['pm', 14]]);
  });
  it('节点状态', () => {
    const p = proj({}), T = D;
    expect(nodeState(p, node({ trig: 'enroll', val: 10 }), T, 45)).toBe('未达成');
    expect(nodeState(proj({ enrolled: 10 }), node({ trig: 'enroll', val: 10 }), T, 45)).toBe('待开票');
    expect(nodeState(p, node({ invoiced: T - 45 }), T, 45)).toBe('已开票');
    expect(nodeState(p, node({ invoiced: T - 46 }), T, 45)).toBe('逾期');
    expect(nodeState(p, node({ invoiced: T, receipts: [{ id: 1, amount: 40, on: T }] }), T, 45)).toBe('部分到账');
    expect(nodeState(p, node({ invoiced: T - 90, receipts: [{ id: 1, amount: 100, on: T }] }), T, 45)).toBe('已到账');
    expect(nodeState(p, node({ trig: 'month', val: 4 }), T, 45)).toBe('未达成'); expect(nodeState(p, node({ trig: 'month', val: 3 }), T, 45)).toBe('待开票');
  });
  it('分币相加没有误差', () => { const n = node({ amount: 0.3, receipts: [{ id: 1, amount: 0.1, on: D }, { id: 2, amount: 0.2, on: D }] }); expect(left(n)).toBe(0); expect(paidOf(proj({ nodes: [n] }))).toBe(0.3); });
  it('退回阶段后，已开票的仍算收入', () => expect(earnedOf(proj({ stage: 1, nodes: [node({ val: 2, invoiced: D })] }), D)).toBe(100));
});
describe('访视', () => {
  it('窗口边界', () => {
    const [, w2] = schedule(parsePlan(PLAN_TEMPLATES['周访视']), D), v = { ...w2, id: 1, subjectId: 1, projectId: 1, code: '', done: null, confirmed: false, reason: '' } as Visit;
    expect([v.start - D, v.end - D]).toEqual([11, 17]);
    expect([10, 11, 17, 18].map(n => visitState(v, D + n))).toEqual(['later', 'open', 'open', 'over']);
  });
  it('拒绝写错的计划', () => { for (const t of ['基线,0', '基线,1,0,0', '基线,0,0,0\n周 2,14,a,3', '基线,0,0,0\n甲,14,1,1\n乙,14,1,1', '基线,0,0,0\n基线,14,1,1']) expect(() => parsePlan(t)).toThrow(); });
});
it('人力成本按投入比例和时长分摊', () => {
  const w = (id: number, cost: number) => ({ id, cost, login: '', name: '', role: 'crc' as const, leadId: null, mentorId: null, gcp: null, active: true });
  expect(labourOf(1, [{ id: 1, projectId: 1, personId: 1, fte: .5, from: D - 60, to: D - 30 }, { id: 2, projectId: 1, personId: 2, fte: .3, from: D - 30, to: null }], [w(1, 12000), w(2, 10000)], D)).toBe(9000);
});
