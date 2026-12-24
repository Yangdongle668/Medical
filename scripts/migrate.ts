/** 按文件名顺序执行 migrations/*.sql，每个文件只执行一次。 */
import { readdirSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import pg from 'pg';

export async function migrate(url: string) {
  const c = new pg.Client({ connectionString: url }), dir = new URL('../migrations/', import.meta.url);
  await c.connect();
  try {
    await c.query('select pg_advisory_lock(727001)');
    await c.query('create table if not exists schema_migration (name text primary key, at timestamptz default now())');
    const done = new Set((await c.query('select name from schema_migration')).rows.map(r => r.name)), ran: string[] = [];
    for (const f of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) {
      if (done.has(f)) continue;
      await c.query('begin');
      try {
        await c.query(readFileSync(new URL(f, dir), 'utf8'));
        await c.query('insert into schema_migration(name) values ($1)', [f]);
        await c.query('commit');
      } catch (e) { await c.query('rollback'); throw new Error(`${f} 执行失败：${(e as Error).message}`); }
      ran.push(f);
    }
    return ran;
  } finally { await c.end(); }
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  if (!process.env.DATABASE_URL) throw new Error('没有设置 DATABASE_URL');
  const r = await migrate(process.env.DATABASE_URL);
  console.log(r.length ? '已执行：' + r.join('、') : '数据库已是最新');
}
