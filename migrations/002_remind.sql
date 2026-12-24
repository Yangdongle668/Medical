-- 每天只发一次提醒：先占住当天，发送失败再放开
create table remind_log (day date primary key, at timestamptz not null default now());
