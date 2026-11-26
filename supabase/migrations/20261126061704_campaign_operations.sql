alter table gopsuc.receipts add column handoff_revision integer check (handoff_revision>=0);
alter table gopsuc.volunteer_bookings add column checked_in_at text check (checked_in_at is null or status='booked');

create table gopsuc.handoff_points (
  need_id integer primary key references gopsuc.needs(id),
  name text not null check (length(name) between 1 and 100),
  address text not null check (length(address) between 1 and 180),
  hours text not null check (length(hours) between 1 and 120),
  map_enabled integer not null default 0 check (map_enabled in (0,1)),
  revision integer not null default 1 check (revision>0)
);

create table gopsuc.goods_deliveries (
  id integer generated always as identity primary key,
  need_id integer not null references gopsuc.needs(id),
  quantity integer not null check (quantity between 1 and 100000),
  title text not null check (length(title) between 1 and 100),
  delivery_day text not null check (delivery_day ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  update_id integer references gopsuc.updates(id)
);
create index goods_deliveries_need on gopsuc.goods_deliveries(need_id,delivery_day desc,id desc);
create index goods_deliveries_update on gopsuc.goods_deliveries(update_id);

alter table gopsuc.handoff_points enable row level security;
alter table gopsuc.goods_deliveries enable row level security;
revoke all on gopsuc.handoff_points, gopsuc.goods_deliveries from public, anon, authenticated;
grant select, insert, update on gopsuc.handoff_points to gopsuc_runtime;
grant select, insert on gopsuc.goods_deliveries to gopsuc_runtime;
grant usage on sequence gopsuc.goods_deliveries_id_seq to gopsuc_runtime;
create policy server_only on gopsuc.handoff_points for all to gopsuc_runtime using (true) with check (true);
create policy server_read on gopsuc.goods_deliveries for select to gopsuc_runtime using (true);
create policy server_insert on gopsuc.goods_deliveries for insert to gopsuc_runtime with check (true);

insert into gopsuc.handoff_points(need_id,name,address,hours)
select n.id, split_part(n.handoff,' · ',1), c.location || ' · địa điểm minh họa (không đến trực tiếp)', split_part(n.handoff,' · ',2)
from gopsuc.needs n join gopsuc.campaigns c on c.slug=n.slug
where (n.slug='lop-hoc-sau-mua' and n.handoff='Điểm nhận demo A · Thứ bảy, 08:00–11:00')
   or (n.slug='bep-am-cuoi-tuan' and n.handoff='Điểm nhận demo B · Chủ nhật, 07:00–09:00')
   or (n.slug='vat-tu-sau-mua' and n.handoff='Điểm nhận demo C · Thứ bảy, 08:00–12:00');

-- Labeled sample only; does not change or imply anything about an existing receipt.
insert into gopsuc.goods_deliveries(need_id,quantity,title,delivery_day)
select n.id, 24, 'Đợt 1 · Bàn giao dụng cụ học tập (mô phỏng)', substr(u.created,1,10)
from gopsuc.needs n join gopsuc.updates u on u.slug=n.slug
where n.slug='lop-hoc-sau-mua' and n.name='Bộ dụng cụ học tập' and n.topic='learning'
  and u.title='Đã nhận 80 bộ dụng cụ học tập'
  and (select coalesce(sum(r.actual),0) from gopsuc.receipts r where r.needId=n.id and r.status='confirmed')>=24
order by u.id limit 1;
