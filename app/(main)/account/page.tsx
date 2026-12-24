import { Act } from '@/components/client';
import { Head, In } from '@/components/ui';
import { mustMe } from '@/lib/session';
export default async function Page() {
  const m = await mustMe();
  return <><Head t="我的账号" s={m.name} /><section>{m.mustChange && <div className="note"><b>请先修改初始密码</b><br />改完会要求重新登录，然后就能正常使用。</div>}
    <Act op="password" label="修改密码" className="p" title="修改密码" submit="确认修改"><In l="原密码" n="old" type="password" autoComplete="current-password" /><In l="新密码（至少 10 位）" n="next" type="password" autoComplete="new-password" /><In l="再输一次新密码" n="again" type="password" autoComplete="new-password" /><p className="mut">修改后所有设备都要重新登录。</p></Act></section></>;
}
