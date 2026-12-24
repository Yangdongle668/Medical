/**
 * 企业微信群机器人每日提醒：npm run remind（立即发一次）或 npm run remind -- --loop（每天 8:30 后发）。
 * 群里有全体成员，所以只发项目名和受试者编号，不发任何金额。
 */
import { pathToFileURL } from 'node:url';
import { pool } from '../lib/db.ts';
import { loadState } from '../lib/state.ts';
import type { Me } from '../lib/auth.ts';
import { today, toIso, visitState } from '../lib/rules.ts';
import { view } from '../lib/view.ts';

const MAX = 1900; // 文本消息上限 2048 字节
export async function remindText(): Promise<string | null> {
  const boss = (await pool().query(`select id, name, role, null "sponsorId", false "mustChange" from person where role='boss' and active order by id limit 1`)).rows[0] as Me | undefined;
  if (!boss) return null;
  const s = await loadState(boss), v = view(s), T = s.T, by = new Map<string, string[]>();
  const add = (who: string | undefined, t: string) => { const k = who ?? '未派工'; by.set(k, [...(by.get(k) ?? []), t]); };
  for (const x of v.pending) { const st = visitState(x, T), p = v.P(x.projectId).name, w = v.ownerOf(x.projectId)?.name;
    if (st === 'over') add(w, `${p} ${x.code} ${x.name}，已超窗 ${T - x.end} 天`); else if (st === 'open' && x.end - T <= 3) add(w, `${p} ${x.code} ${x.name}，${x.end === T ? '今天截止' : `还剩 ${x.end - T} 天`}`); }
  for (const t of s.tasks) if (t.due <= T) add(v.W(t.ownerId)?.name, `${v.P(t.projectId).name}，任务：${t.text}`);
  for (const i of v.openIssues) if (i.due <= T) add(v.W(i.ownerId)?.name, `${v.P(i.projectId).name}，问题到期：${i.text}`);
  if (!by.size) return null;
  const lines = [`${toIso(T)} 待办提醒`, ...[...by].flatMap(([w, l]) => ['', `${w}（${l.length}）`, ...l.slice(0, 5), ...(l.length > 5 ? [`另有 ${l.length - 5} 项`] : [])])], end = '\n更多内容请登录系统查看';
  let out = ''; for (const l of lines) { if (Buffer.byteLength(out + l + '\n' + end) > MAX) break; out += l + '\n'; }
  return out + end;
}
export function checkHook(u: string) { const x = new URL(u); if (x.origin !== 'https://qyapi.weixin.qq.com' || x.pathname !== '/cgi-bin/webhook/send' || !x.searchParams.get('key')) throw new Error('WECOM_WEBHOOK 不是企业微信群机器人的地址'); return x.href; }
/** 当天已经发过就不再发。失败会放开当天，下次重试 */
export async function remindOnce(hook: string, post: typeof fetch = fetch) {
  const url = checkHook(hook), day = toIso(today());
  if (!(await pool().query('insert into remind_log(day) values ($1) on conflict do nothing', [day])).rowCount) return '今天已经发过';
  try {
    const content = await remindText(); if (!content) return '今天没有需要提醒的事项';
    const r = await post(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ msgtype: 'text', text: { content } }), signal: AbortSignal.timeout(15000) }), j = await r.json() as { errcode: number; errmsg: string };
    if (!r.ok || j.errcode !== 0) throw new Error(`企业微信返回 ${j.errcode} ${j.errmsg}`);
    return '已发送';
  } catch (e) { await pool().query('delete from remind_log where day=$1', [day]); throw e; }
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const hook = process.env.WECOM_WEBHOOK ?? '', loop = process.argv.includes('--loop');
  if (!hook) { console.log('没有设置 WECOM_WEBHOOK，不发送提醒'); if (loop) setInterval(() => {}, 2 ** 30); }
  else if (!loop) { console.log(await remindOnce(hook)); await pool().end(); }
  else { checkHook(hook); let last = '';
    const tick = async () => { const hm = new Date(Date.now() + 8 * 3600e3).toISOString().slice(11, 16); if (hm < '08:30' || hm > '11:59') return;
      try { const r = await remindOnce(hook); if (r !== last && r !== '今天已经发过') console.log(toIso(today()), r); last = r; } catch (e) { console.error('提醒发送失败，5 分钟后重试：', (e as Error).message.replaceAll(hook, '***')); } };
    await tick(); setInterval(tick, 300e3); }
}
