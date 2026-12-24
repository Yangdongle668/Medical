import type { State } from './state.ts';
import { md, pct, STAGES, toIso, visitState, type Project } from './rules.ts';
export function weekly(s: State, p: Project) {
  const T = s.T, v = s.visits.filter(x => x.projectId === p.id), l = (a: typeof v) => a.length ? a.map(x => `${x.code} ${x.name}`).join('、') : '无';
  const over = v.filter(x => visitState(x, T) === 'over'), q = s.issues.filter(i => i.projectId === p.id && i.closed === null);
  return [`${p.name} 周报（${toIso(T - 6)} 至 ${toIso(T)}）`, `中心：${p.site}`, '',
    `1. 进度：${STAGES[p.stage]}阶段，累计入组 ${p.enrolled}/${p.target} 例（${pct(p.enrolled / p.target)}）。`,
    `2. 本周完成访视：${l(v.filter(x => x.done !== null && x.done >= T - 6))}。`,
    `3. 超窗未做：${over.length ? over.map(x => `${x.code} ${x.name}（超 ${T - x.end} 天）`).join('、') : '无'}。`,
    `4. 未关闭问题：${q.length ? q.map(i => `${i.text}（${md(i.due)} 前）`).join('；') : '无'}。`,
    `5. 未来 7 天可以做的访视：${l(v.filter(x => x.done === null && x.start <= T + 7 && x.end >= T))}。`].join('\n');
}
