import Link from 'next/link';
import { Av, Head, None, Row } from '@/components/ui';
import { pool } from '@/lib/db';
import { page } from '@/lib/session';
export default async function Page({ searchParams }: { searchParams: Promise<{ before?: string }> }) {
  await page('log');
  const b = Number((await searchParams).before), before = Number.isSafeInteger(b) && b > 0 ? b : null;
  const r = (await pool().query<{ id: string; text: string; name: string | null; at: string }>(`select a.id, a.text, p.name, to_char(a.at at time zone 'Asia/Shanghai','YYYY-MM-DD HH24:MI') at from audit a left join person p on p.id=a.person_id where $1::bigint is null or a.id < $1 order by a.id desc limit 51`, [before])).rows, l = r.slice(0, 50);
  return <><Head t="操作记录" s="谁、什么时候、做了什么。记录只能增加，不能修改或删除" /><section>{l.length ? l.map(x => <Row key={x.id} l={<Av n={x.name ?? '系统'} />} t={x.text} s={`${x.name ?? '系统'}，${x.at}`} />) : <None>没有更早的记录。</None>}{r.length > 50 && <p style={{ marginTop: 14 }}><Link className="btn" href={`/log?before=${l.at(-1)!.id}`}>更早的记录</Link></p>}</section></>;
}
