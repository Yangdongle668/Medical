/** 建第一个老板账号，或重置已有老板账号的密码：npm run admin -- <登录名> <姓名> */
import { hashPw, killSessions, randomPw } from '../lib/auth.ts';
import { pool, tx } from '../lib/db.ts';

const [login, name] = process.argv.slice(2);
if (!login || !name) { console.error('用法：npm run admin -- <登录名> <姓名>'); process.exit(2); }
const pw = randomPw(), hash = await hashPw(pw);
await tx(async q => {
  const old = (await q.query('select id, role from person where login=$1', [login.toLowerCase()])).rows[0];
  if (old && old.role !== 'boss') throw new Error('这个登录名属于非老板账号，请在系统里重置密码');
  if (old) { await q.query('update person set pw_hash=$1, must_change=true, active=true where id=$2', [hash, old.id]); await killSessions(q, old.id); }
  else await q.query(`insert into person(login,name,role,pw_hash) values ($1,$2,'boss',$3)`, [login.toLowerCase(), name, hash]);
  await q.query('insert into audit(text) values ($1)', [`在服务器上${old ? '重置' : '创建'}老板账号 ${login}`]);
});
console.log(`登录名：${login.toLowerCase()}\n初始密码：${pw}\n首次登录会要求修改密码。`);
await pool().end();
