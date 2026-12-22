create table gopsuc.member_accounts (
  id text primary key check (id ~ '^[a-f0-9]{32}$'),
  username text not null unique check (username ~ '^[a-z0-9][a-z0-9_]{2,31}$'),
  display_name text not null check (length(display_name) between 2 and 60),
  area text not null default '' check (length(area)<=60),
  about text not null default '' check (length(about)<=240),
  password_hash text not null
);
create table gopsuc.member_sessions (
  token_hash text primary key check (token_hash ~ '^[a-f0-9]{64}$'),
  member_id text not null references gopsuc.member_accounts(id) on delete cascade,
  expires_at bigint not null
);
create index member_sessions_member on gopsuc.member_sessions(member_id);
create index member_sessions_expiry on gopsuc.member_sessions(expires_at);
alter table gopsuc.member_accounts enable row level security;
alter table gopsuc.member_sessions enable row level security;
revoke all on gopsuc.member_accounts,gopsuc.member_sessions from public,anon,authenticated;
grant select,insert,update on gopsuc.member_accounts to gopsuc_runtime;
grant select,insert,delete on gopsuc.member_sessions to gopsuc_runtime;
create policy member_accounts_server on gopsuc.member_accounts for all to gopsuc_runtime using (true) with check (true);
create policy member_sessions_server on gopsuc.member_sessions for all to gopsuc_runtime using (true) with check (true);
