import { createHash, randomBytes, scrypt as _scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { pool, type Q } from './db.ts';
import type { Role } from './rules.ts';

const scrypt = promisify(_scrypt) as (p: string, s: Buffer, n: number) => Promise<Buffer>;
export const SESSION_DAYS = 14;
export type Me = { id: number; name: string; role: Role; sponsorId: number | null; mustChange: boolean };

export async function hashPw(pw: string) {
  const salt = randomBytes(16);
  return salt.toString('hex') + ':' + (await scrypt(pw, salt, 32)).toString('hex');
}
export async function checkPw(pw: string, stored: string) {
  const [s, h] = stored.split(':');
  return timingSafeEqual(await scrypt(pw, Buffer.from(s, 'hex'), 32), Buffer.from(h, 'hex'));
}
export const randomPw = () => randomBytes(9).toString('base64url');
const sha = (t: string) => createHash('sha256').update(t).digest('hex');
let dummy: Promise<string> | undefined;

/** 成功返回会话令牌。账号不存在、停用、密码错误，对外是同一个结果。 */
export async function login(name: string, pw: string): Promise<{ token: string } | { err: string }> {
  const db = pool(), id = name.trim().toLowerCase().slice(0, 30);
  const n = await db.query(`select count(*)::int n from login_fail where login=$1 and at > now() - interval '15 minutes'`, [id]);
  if (n.rows[0].n >= 5) return { err: '错误次数太多，请 15 分钟后再试' };
  const r = await db.query(`select id, pw_hash from person where login=$1 and active`, [id]);
  const ok = await checkPw(pw.slice(0, 200), r.rows[0]?.pw_hash ?? await (dummy ??= hashPw('x')));
  if (!r.rows[0] || !ok) {
    await db.query(`insert into login_fail(login) values ($1)`, [id]);
    return { err: '账号或密码不对' };
  }
  await db.query(`delete from login_fail where login=$1 or at < now() - interval '1 day'`, [id]);
  await db.query(`update person set last_login=now() where id=$1`, [r.rows[0].id]);
  await db.query(`delete from session where expires_at < now()`);
  const token = randomBytes(32).toString('base64url');
  await db.query(`insert into session values ($1,$2, now() + make_interval(days => $3))`, [sha(token), r.rows[0].id, SESSION_DAYS]);
  return { token };
}
export async function meByToken(token: string | undefined): Promise<Me | null> {
  if (!token) return null;
  const r = await pool().query(`select p.id, p.name, p.role, p.sponsor_id "sponsorId", p.must_change "mustChange"
    from session s join person p on p.id = s.person_id where s.token_hash=$1 and s.expires_at > now() and p.active`, [sha(token)]);
  return r.rows[0] ?? null;
}
export const logout = (token: string) => pool().query(`delete from session where token_hash=$1`, [sha(token)]);
export const killSessions = (q: Q, person: number) => q.query(`delete from session where person_id=$1`, [person]);
