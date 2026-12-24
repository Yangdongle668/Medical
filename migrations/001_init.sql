-- 金额一律以元为单位，numeric(14,2)。日期用 date，“今天”由程序按北京时间传入，SQL 里不用 current_date。
create table sponsor (
  id serial primary key,
  name text not null unique
);

create table person (
  id serial primary key,
  login text not null unique check (login ~ '^[a-z0-9_.-]{2,30}$'),
  name text not null,
  role text not null check (role in ('boss','finance','crc','intern','cra','sponsor')),
  sponsor_id int references sponsor,
  lead_id int references person,
  mentor_id int references person,
  monthly_cost numeric(14,2) not null default 0 check (monthly_cost >= 0),
  gcp_expiry date,
  pw_hash text not null,
  must_change boolean not null default true,
  active boolean not null default true,
  check ((role = 'sponsor') = (sponsor_id is not null)),
  check (lead_id <> id and mentor_id <> id)
);

create table session (
  token_hash text primary key,
  person_id int not null references person on delete cascade,
  expires_at timestamptz not null
);
create table login_fail (login text not null, at timestamptz not null default now());
create index on login_fail (login, at);

create table setting (
  one boolean primary key default true check (one),
  term_days int not null default 45 check (term_days between 1 and 365),
  lead_tier boolean not null default false
);
insert into setting default values;

create table project (
  id serial primary key,
  name text not null unique,
  sponsor_id int not null references sponsor,
  site text not null,
  type text not null check (type in ('SMO','CRO','SMO+CRO')),
  stage smallint not null default 0 check (stage between 0 and 5),
  target int not null check (target > 0),
  enrolled int not null default 0 check (enrolled >= 0),
  start_on date not null
);

-- 收款节点。kind：ms 里程碑 / case 按例数 / pm 按月按人；trig：stage 到阶段 / enroll 入组满 / month 满月数
create table node (
  id serial primary key,
  project_id int not null references project,
  kind text not null check (kind in ('ms','case','pm')),
  name text not null,
  trig text not null check (trig in ('stage','enroll','month')),
  val int not null check (val >= 0),
  amount numeric(14,2) not null check (amount > 0),
  invoiced_on date,
  invoice_no text,
  voided boolean not null default false,
  check (not (voided and invoiced_on is not null))
);
create index on node (project_id);
create table receipt (
  id serial primary key,
  node_id int not null references node,
  amount numeric(14,2) not null check (amount > 0),
  received_on date not null,
  voided boolean not null default false
);
create index on receipt (node_id);

create table assignment (
  id serial primary key,
  project_id int not null references project,
  person_id int not null references person,
  fte numeric(3,2) not null check (fte > 0 and fte <= 1),
  from_on date not null,
  to_on date check (to_on >= from_on)
);
create unique index on assignment (project_id, person_id) where to_on is null;

-- 访视计划有版本：方案修订后新受试者用新版，旧受试者可以留在旧版
create table plan (
  id serial primary key,
  project_id int not null references project,
  version int not null,
  note text not null default '',
  visits jsonb not null,
  unique (project_id, version)
);
create table subject (
  id serial primary key,
  project_id int not null references project,
  plan_id int not null references plan,
  code text not null check (code ~ '^[A-Za-z0-9-]{1,20}$'),
  baseline date not null,
  withdrawn_on date,
  voided boolean not null default false
);
create unique index on subject (project_id, code) where not voided;
create table visit (
  id serial primary key,
  subject_id int not null references subject on delete cascade,
  seq int not null,
  name text not null,
  due date not null,
  win_start date not null,
  win_end date not null,
  done_on date,
  done_by int references person,
  confirmed boolean not null default false,
  reason text not null default ''
);
create index on visit (subject_id);

create table task (
  id serial primary key,
  project_id int not null references project,
  owner_id int not null references person,
  text text not null,
  due date not null,
  done_on date
);
create table issue (
  id serial primary key,
  project_id int not null references project,
  owner_id int not null references person,
  text text not null,
  source text not null,
  due date not null,
  closed_on date,
  resolution text not null default ''
);
create table monitor (
  id serial primary key,
  project_id int not null references project,
  kind text not null,
  planned_on date not null,
  report text not null default '',
  reported_by int references person
);
create table expense (
  id serial primary key,
  project_id int not null references project,
  person_id int not null references person,
  text text not null,
  amount numeric(14,2) not null check (amount > 0),
  spent_on date not null,
  advance boolean not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected','recovered')),
  check (status <> 'recovered' or advance)
);

-- 操作记录只能追加
create table audit (
  id bigserial primary key,
  at timestamptz not null default now(),
  person_id int references person,
  project_id int references project,
  text text not null
);
create function audit_append_only() returns trigger language plpgsql as $$
begin raise exception '操作记录不能修改或删除'; end $$;
create trigger audit_lock before update or delete or truncate on audit for each statement execute function audit_append_only();
