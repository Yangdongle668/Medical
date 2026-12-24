import pg from 'pg';

pg.types.setTypeParser(1082, s => s);           // date 保持 'YYYY-MM-DD'，不转成带时区的 Date
pg.types.setTypeParser(1700, s => Number(s));   // numeric(14,2) 在双精度范围内是精确的

const g = globalThis as unknown as { _pool?: pg.Pool };
export function pool() {
  if (!process.env.DATABASE_URL) throw new Error('没有设置 DATABASE_URL');
  if (!g._pool) { g._pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 10 }); g._pool.on('error', e => console.error('数据库空闲连接断开，会自动重连：', e.message)); }
  return g._pool;
}
export type Q = { query: <T extends pg.QueryResultRow = any>(sql: string, args?: unknown[]) => Promise<pg.QueryResult<T>> };

export async function tx<T>(f: (q: Q) => Promise<T>): Promise<T> {
  const c = await pool().connect();
  try {
    await c.query('begin');
    const r = await f(c as unknown as Q);
    await c.query('commit');
    return r;
  } catch (e) { await c.query('rollback').catch(() => {}); throw e; } finally { c.release(); }
}
