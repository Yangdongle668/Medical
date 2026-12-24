import Link from 'next/link';
import { AccountFields, type Acc } from '@/components/account-fields';
import { Act } from '@/components/client';
import { Av, Head, Sec, Table, Tag } from '@/components/ui';
import { pool } from '@/lib/db';
import { ROLES } from '@/lib/rules';
import { page } from '@/lib/session';
type R = Acc & { active: boolean; mustChange: boolean; belong: string | null; seen: string | null; locked: boolean };
export default async function Page({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const s = await page('accounts'), off = (await searchParams).f === 'off'; // 只有老板有这个页面，page() 已经挡住其他人
  const all = (await pool().query<R>(`select p.id, p.name, p.login, p.role, p.active, p.must_change "mustChange", p.mentor_id "mentorId", p.monthly_cost cost, coalesce(to_char(p.gcp_expiry,'YYYY-MM-DD'),'') gcp,
    coalesce(s.name, m.name) belong, to_char(p.last_login at time zone 'Asia/Shanghai','YYYY-MM-DD HH24:MI') seen,
    (select count(*) from login_fail l where l.login=p.login and l.at > now() - interval '15 minutes') >= 5 locked
    from person p left join sponsor s on s.id=p.sponsor_id left join person m on m.id=p.mentor_id order by array_position(array['boss','finance','cra','crc','intern','sponsor'], p.role), p.id`)).rows;
  const sponsors = (await pool().query<{ id: number; name: string }>('select id, name from sponsor order by name')).rows.map(x => [x.id, x.name] as [number, string]);
  const list = all.filter(w => w.active !== off), nOff = all.filter(w => !w.active).length, mentors = all.filter(w => w.active && w.role === 'crc').map(w => [w.id, w.name] as [number, string]);
  return <><Head t="账号管理" s={`${all.length - nOff} 个账号在用${nOff ? `，${nOff} 个已停用` : ''}`}><Act op="person.add" label="添加账号" className="p" title="添加账号" submit="添加"><AccountFields mentors={mentors} sponsors={sponsors} /></Act></Head>
    <div className="chips">{[['', '使用中'], ['off', '已停用']].map(([k, t]) => <Link key={k} className="btn" scroll={false} aria-current={off === (k === 'off') ? 'true' : undefined} href={k ? '/accounts?f=off' : '/accounts'}>{t}</Link>)}</div>
    <Sec t={off ? '已停用' : '使用中'}><Table e={off ? '没有停用的账号' : '还没有账号'} h={['姓名', '登录名', '角色', '状态', '最近登录', '']} rows={list.map(w => ({ k: w.id, c: [
      <span className="pw" key="n"><Av n={w.name} s />{w.name}</span>, w.login, <span key="r">{ROLES[w.role]}{w.belong && <small className="mut">　{w.role === 'intern' ? `${w.belong}带教` : w.belong}</small>}</span>,
      !w.active ? <Tag key="s">已停用</Tag> : w.locked ? <Tag key="s" c="red">输错太多，暂时锁定</Tag> : w.mustChange ? <Tag key="s" c="amb">还没改初始密码</Tag> : <Tag key="s" c="pri">正常</Tag>, w.seen ?? <span key="l" className="mut">从未登录</span>,
      <div key="b" className="bar">{w.active ? <>
        <Act op="person.edit" label="修改" className="linky" title={`修改${w.name}的账号`} values={{ id: w.id }}><AccountFields acc={{ id: w.id, name: w.name, login: w.login, role: w.role, mentorId: w.mentorId, cost: w.cost, gcp: w.gcp }} mentors={mentors} self={w.id === s.me.id} /></Act>
        {w.id !== s.me.id && <><Act op="person.reset" label="重置密码" className="linky" title={`重置${w.name}的密码`} submit="确认重置" values={{ id: w.id }}><p>会生成新的初始密码，并让{w.name}在所有设备上退出登录。</p></Act>
          <Act op="person.off" label="停用" className="linky" title={`停用${w.name}的账号`} submit="确认停用" values={{ id: w.id }}><p>停用后立即不能登录，历史记录保留，以后可以重新启用。有未交接的工作时不能停用，请先到“人员派工”交接。</p></Act></>}</>
        : <Act op="person.on" label="重新启用" className="q" title={`重新启用${w.name}的账号`} submit="确认启用" values={{ id: w.id }}><p>会生成新的初始密码。之前的派工不会自动恢复，需要重新派。</p>{w.role === 'intern' && <label>带教老师<select name="mentor">{mentors.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</select></label>}</Act>}</div>] }))} /></Sec></>;
}
