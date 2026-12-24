'use client';
import { useActionState } from 'react';
import { signIn } from '../actions';
export default function Login() {
  const [err, go, busy] = useActionState(signIn, '');
  return <div className="login"><form action={go}><h1>临研项目管理</h1><label>登录名<input name="login" required autoComplete="username" autoCapitalize="none" maxLength={30} /></label><label>密码<input name="password" type="password" required autoComplete="current-password" /></label>{err && <div className="err" role="alert">{err}</div>}<button className="p" disabled={busy}>{busy ? '正在登录' : '登录'}</button></form></div>;
}
