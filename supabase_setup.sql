-- ============================================================
--  AgriShop Pro — Supabase SQL Setup Script v3.0
--  รันใน Supabase SQL Editor ทีละ block
-- ============================================================

-- ════════════════════════════════════════════════════════════
--  1. USERS
-- ════════════════════════════════════════════════════════════
create table if not exists public.users (
  id         uuid primary key default gen_random_uuid(),
  username   text unique not null,
  password   text not null,
  name       text,
  role       text default 'staff',
  status     text default 'Active',
  created_at timestamptz default now()
);
alter table public.users enable row level security;
create policy "users_service_all" on public.users using (true) with check (true);
insert into public.users (username, password, name, role, status)
values ('admin','admin1234','ผู้ดูแลระบบ','admin','Active')
on conflict (username) do nothing;

-- ════════════════════════════════════════════════════════════
--  2. MEMBERS  (ข้อมูลสมาชิกเกษตรกร — ครบถ้วน)
-- ════════════════════════════════════════════════════════════
create table if not exists public.members (
  id              uuid primary key default gen_random_uuid(),
  member_code     text unique,

  -- ข้อมูลส่วนตัว
  first_name      text not null,
  last_name       text not null,
  national_id     text unique,          -- เลขบัตรประชาชน 13 หลัก
  gender          text,                 -- 'ชาย' | 'หญิง' | 'ไม่ระบุ'
  age             int,
  phone           text,
  email           text,

  -- ที่อยู่ (แยกระดับ)
  address_detail  text,                 -- บ้านเลขที่, หมู่, ถนน, ซอย
  subdistrict     text,                 -- ตำบล / แขวง
  district        text,                 -- อำเภอ / เขต
  province        text,                 -- จังหวัด

  -- ข้อมูลการเกษตร
  crop_group      text,                 -- กลุ่มพืชหลักที่ปลูก เช่น ข้าว, อ้อย, มันสำปะหลัง
  total_rai       numeric(10,2) default 0,  -- จำนวนไร่รวมทุกแปลง

  -- ระบบสมาชิก
  points          int default 0,
  level           text default 'Bronze',
  join_date       date default current_date,
  status          text default 'Active',
  created_at      timestamptz default now()
);

alter table public.members enable row level security;
create policy "members_service_all" on public.members using (true) with check (true);

create index if not exists idx_members_status      on public.members(status);
create index if not exists idx_members_province    on public.members(province);
create index if not exists idx_members_crop_group  on public.members(crop_group);
create index if not exists idx_members_national_id on public.members(national_id);

-- ════════════════════════════════════════════════════════════
--  3. FARM PLOTS  (แปลงเพาะปลูก — กี่แปลงก็ได้ต่อสมาชิก 1 คน)
-- ════════════════════════════════════════════════════════════
create table if not exists public.farm_plots (
  id           uuid primary key default gen_random_uuid(),
  member_id    uuid references public.members(id) on delete cascade,

  plot_no      int not null,            -- ลำดับแปลง เช่น 1, 2, 3
  plot_name    text,                    -- ชื่อแปลง (ตั้งเอง) เช่น "แปลงหน้าบ้าน"
  area_rai     numeric(10,2) default 0, -- ขนาดแปลงนี้ (ไร่)
  crop_type    text,                    -- พืชที่ปลูกในแปลงนี้

  -- GPS Tag
  gps_lat      double precision,        -- Latitude เช่น 14.0789
  gps_lng      double precision,        -- Longitude เช่น 100.6439
  gps_accuracy numeric(8,2),            -- ความแม่นยำ (เมตร)
  gps_label    text,                    -- Label ที่ผู้ใช้ตั้ง เช่น "มุมเหนือแปลง"

  note         text,
  created_at   timestamptz default now(),

  -- ป้องกันซ้ำ: สมาชิกคนเดียวกัน แปลงเดียวกัน
  unique (member_id, plot_no)
);

alter table public.farm_plots enable row level security;
create policy "plots_service_all" on public.farm_plots using (true) with check (true);

create index if not exists idx_plots_member_id on public.farm_plots(member_id);

-- ════════════════════════════════════════════════════════════
--  4. PRODUCTS
-- ════════════════════════════════════════════════════════════
create table if not exists public.products (
  id            uuid primary key default gen_random_uuid(),
  product_code  text unique,
  name          text not null,
  category      text,
  unit          text,
  price         numeric(10,2) default 0,
  stock         int default 0,
  description   text,
  status        text default 'Active',
  created_at    timestamptz default now()
);
alter table public.products enable row level security;
create policy "products_service_all" on public.products using (true) with check (true);
create index if not exists idx_products_status   on public.products(status);
create index if not exists idx_products_category on public.products(category);

-- ════════════════════════════════════════════════════════════
--  5. ORDERS
-- ════════════════════════════════════════════════════════════
create table if not exists public.orders (
  id            uuid primary key default gen_random_uuid(),
  order_code    text unique,
  member_id     uuid references public.members(id) on delete set null,
  member_name   text,
  order_date    timestamptz default now(),
  total         numeric(12,2) default 0,
  points_earned int default 0,
  pay_method    text default 'เงินสด',
  status        text default 'Completed',
  note          text,
  created_at    timestamptz default now()
);
alter table public.orders enable row level security;
create policy "orders_service_all" on public.orders using (true) with check (true);
create index if not exists idx_orders_member_id  on public.orders(member_id);
create index if not exists idx_orders_order_date on public.orders(order_date);

-- ════════════════════════════════════════════════════════════
--  6. ORDER ITEMS
-- ════════════════════════════════════════════════════════════
create table if not exists public.order_items (
  id           uuid primary key default gen_random_uuid(),
  order_id     uuid references public.orders(id) on delete cascade,
  product_id   uuid references public.products(id) on delete set null,
  product_name text,
  qty          int,
  price        numeric(10,2),
  subtotal     numeric(12,2)
);
alter table public.order_items enable row level security;
create policy "order_items_service_all" on public.order_items using (true) with check (true);
create index if not exists idx_order_items_order_id on public.order_items(order_id);

-- ════════════════════════════════════════════════════════════
--  7. FILE METADATA
-- ════════════════════════════════════════════════════════════
create table if not exists public.file_metadata (
  id             uuid primary key default gen_random_uuid(),
  drive_file_id  text not null,
  file_name      text not null,
  file_type      text,
  mime_type      text,
  owner_id       uuid,
  owner_type     text,
  owner_name     text,
  drive_url      text,
  file_size      bigint,
  uploaded_by    text,
  created_at     timestamptz default now()
);
alter table public.file_metadata enable row level security;
create policy "files_service_all" on public.file_metadata using (true) with check (true);
create index if not exists idx_files_owner_id on public.file_metadata(owner_id);

-- ════════════════════════════════════════════════════════════
--  8. VIEWS ที่มีประโยชน์
-- ════════════════════════════════════════════════════════════

-- สมาชิก + จำนวนแปลง + ไร่รวม
create or replace view public.member_farm_summary as
select
  m.id,
  m.member_code,
  m.first_name || ' ' || m.last_name  as full_name,
  m.national_id,
  m.gender,
  m.age,
  m.phone,
  m.province,
  m.district,
  m.subdistrict,
  m.crop_group,
  m.total_rai,
  m.status,
  m.level,
  m.points,
  count(p.id)                          as plot_count,
  coalesce(sum(p.area_rai), 0)         as plots_total_rai
from public.members m
left join public.farm_plots p on p.member_id = m.id
group by m.id;

-- แผนที่ GPS ทุกแปลง (สำหรับ export หรือ map widget)
create or replace view public.all_plots_with_member as
select
  fp.id,
  fp.member_id,
  m.first_name || ' ' || m.last_name as member_name,
  m.member_code,
  m.province,
  fp.plot_no,
  fp.plot_name,
  fp.area_rai,
  fp.crop_type,
  fp.gps_lat,
  fp.gps_lng,
  fp.gps_label,
  fp.note
from public.farm_plots fp
join public.members m on m.id = fp.member_id
where fp.gps_lat is not null and fp.gps_lng is not null;
