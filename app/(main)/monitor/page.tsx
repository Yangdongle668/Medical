import { Act, More } from '@/components/client';
import { Area, DateIn, Head, IssueBtn, IssueRow, None, projOpts, Row, Sec, Sel, Tag } from '@/components/ui';
import { md, toIso } from '@/lib/rules';
import { page } from '@/lib/session';
import { view } from '@/lib/view';
export default async function Page() {
  const s = await page('monitor'), v = view(s), T = s.T, own = s.projects.filter(p => p.type !== 'SMO'), closed = s.issues.filter(i => i.closed !== null).sort((a, b) => b.closed! - a.closed!), can = s.caps.monitor;
  return <><Head t="监查问题" s={`${v.openIssues.length} 个问题未关闭`}>{can && own.length > 0 && <Act op="monitor.add" label="安排监查" title="安排监查" submit="安排"><Sel l="项目" n="project" o={projOpts(own)} /><Sel l="类型" n="kind" o={['启动访视', '常规监查', '关中心访视'].map(x => [x, x])} /><DateIn T={T} l="日期" n="on" v={T + 7} /></Act>}{s.projects.length > 0 && <IssueBtn s={s} />}</Head>
    <div className="g g2 sta"><Sec t="监查计划与报告">{s.monitors.length ? <More n={10} items={[...s.monitors].sort((a, b) => Number(!!a.report) - Number(!!b.report) || a.on - b.on).map(m => <Row key={m.id} l={<span className="av t-mut date">{md(m.on)}</span>} t={<>{m.kind}　{m.report ? <Tag c="pri">已完成</Tag> : m.on <= T ? <Tag c="amb">待写报告</Tag> : <Tag c="blu">计划中</Tag>}</>} s={v.P(m.projectId).name}
      x={can && m.on <= T && <Act op="monitor.report" label={m.report ? '查看报告' : '写报告'} className="q" title={`${m.kind}报告`} submit={m.report ? '保存修改' : '提交报告'} values={{ id: m.id }}><p>{v.P(m.projectId).name}，{toIso(m.on)}，入组 {v.P(m.projectId).enrolled}/{v.P(m.projectId).target}，未关闭问题 {v.openIssues.filter(i => i.projectId === m.projectId).length} 个</p><Area l="监查发现与结论" n="report" v={m.report} rows={8} /></Act>} />)} /> : <None>暂无计划</None>}</Sec>
      <div className="col"><Sec t={`未关闭问题 ${v.openIssues.length}`}>{v.openIssues.length ? <More items={v.openIssues.map(i => <IssueRow key={i.id} i={i} s={s} v={v} />)} n={10} /> : <None>全部已关闭。</None>}</Sec>
        <Sec t={`已关闭问题 ${closed.length}`}>{closed.length ? <More items={closed.map(i => <Row key={i.id} t={i.text} s={`${v.P(i.projectId).name}，${toIso(i.closed!)} 关闭，${i.resolution}`} />)} /> : <None>还没有。</None>}</Sec></div></div></>;
}
