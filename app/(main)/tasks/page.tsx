import { Act, More } from '@/components/client';
import { Area, DateIn, EX, ExpenseBtn, Head, IssueRow, None, projOpts, Row, Sec, Sel, Tag, VisitRow } from '@/components/ui';
import { md, yuan } from '@/lib/rules';
import { page } from '@/lib/session';
import { view } from '@/lib/view';
export default async function Page() {
  const s = await page('tasks'), v = view(s), t = v.todo, T = s.T, n = t.visits.length + t.tasks.length + t.issues.length, ws = s.people.filter(w => w.active && (s.caps.admin || s.team.includes(w.id))), others = s.tasks.filter(x => x.ownerId !== s.me.id), ex = s.expenses.filter(x => x.personId === s.me.id);
  const TaskRow = ({ k }: { k: (typeof s.tasks)[number] }) => <Row t={<>{k.text}　{k.due < T ? <Tag c="red">逾期</Tag> : k.due === T ? <Tag c="amb">今天</Tag> : <Tag>{md(k.due)} 前</Tag>}</>} s={`${v.P(k.projectId).name}${k.ownerId !== s.me.id ? '，' + v.W(k.ownerId)?.name : ''}`} x={<Act op="task.done" label="完成" className="q" values={{ id: k.id }} />} />;
  return <><Head t={`${s.me.name}，今天有 ${n} 件事`} s="先处理标红的"><ExpenseBtn s={s} />{s.projects.length > 0 && <Act op="task.add" label="新建任务" className="p" title="新建任务" submit="创建"><Sel l="项目" n="project" o={projOpts(s.projects)} /><Area l="内容" n="text" rows={2} /><Sel l="负责人" n="owner" v={s.me.id} o={ws.map(w => [w.id, w.name])} /><DateIn T={T} l="截止日期" n="due" v={T + 3} /></Act>}</Head>
    <div className={`g sta ${s.caps.clinical && s.me.role !== 'cra' ? 'g2' : ''}`}>{s.caps.clinical && s.me.role !== 'cra' && <Sec t={`访视 ${t.visits.length}`}>{t.visits.length ? <More n={8} items={t.visits.map(x => <VisitRow key={x.id} x={x} s={s} v={v} />)} /> : <None>没有需要处理的访视。</None>}</Sec>}
      <div className="col"><Sec t={`我的任务 ${t.tasks.length}`}>{t.tasks.length ? t.tasks.map(k => <TaskRow key={k.id} k={k} />) : <None>没有任务。</None>}</Sec>
        {others.length > 0 && <Sec t={`${s.caps.admin ? '其他人' : '组员'}的任务 ${others.length}`}><More items={others.map(k => <TaskRow key={k.id} k={k} />)} /></Sec>}
        {s.caps.clinical && <Sec t={`待关闭问题 ${t.issues.length}`}>{t.issues.length ? t.issues.map(i => <IssueRow key={i.id} i={i} s={s} v={v} />) : <None>没有未关闭的问题。</None>}</Sec>}
        {!s.caps.money && ex.length > 0 && <Sec t="我登记的费用"><More items={ex.map(x => <Row key={x.id} t={<>{x.text}　<Tag c={EX[x.status][1]}>{EX[x.status][0]}</Tag></>} s={`${v.P(x.projectId).name}，${md(x.on)}，${yuan(x.amount)}`} />)} /></Sec>}</div></div></>;
}
