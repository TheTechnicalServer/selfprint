-- ============================================================
-- SelfPrint Supabase setup
-- Admin (ARIPH) ko ye poori file Supabase Dashboard ->
-- SQL Editor me paste karke Run karni hai. Ek baar hi chalana hai.
-- Phir config.js me supabaseUrl + supabaseAnonKey bhar do.
-- Dukaan login ke liye Supabase Authentication me dukaan ka
-- email/password user banao (public sign-up band rakho).
-- ============================================================

-- Har shopkeeper ka apna account (Supabase Auth) aur apni dukaan.
-- Password Auth sambhalta hai — is table me password kabhi nahi.
create table if not exists public.shops (
  id text primary key,                 -- slug, customer link me aata hai
  slug text unique not null,
  owner_id uuid references auth.users(id),
  owner_name text,
  shop_name text not null,
  email text,
  mobile text check (mobile ~ '^[6-9][0-9]{9}$'),
  rate_bw numeric default 5,
  rate_colour numeric default 10,
  upi_id text,
  created_at timestamptz default now()
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  shop_id text references public.shops(id),
  tracking_token text not null unique,   -- lamba random, customer ki pehchan
  customer_name text,
  colour text check (colour in ('bw','colour')),
  copies int default 1,
  sides text check (sides in ('single','double')),
  paper_size text default 'A4',
  pages int default 1,
  amount numeric default 0,
  note text,
  status text default 'new' check (status in ('new','printing','ready','finished','cancelled')),
  file_paths text[] default '{}',        -- private bucket ke path, public link kabhi nahi
  file_names text[] default '{}',
  payment_screenshot text,               -- private bucket me screenshot ka path
  payment_status text default 'pending' check (payment_status in ('pending','paid','cash')),
  finished_at timestamptz,
  created_at timestamptz default now()
);

alter table public.shops enable row level security;
alter table public.orders enable row level security;

-- Customer (anon) sirf naya order daal sakta hai, dusro ke order nahi dekh sakta.
-- Apna status tracking_token se dekhna ho to alag RPC banao; seedha select band hai.
drop policy if exists "anon insert order" on public.orders;
create policy "anon insert order" on public.orders
  for insert to anon with check (status = 'new');
-- Customer ko sirf rate/UPI/naam dikhe, email/mobile nahi: public view.
create or replace view public.public_shops as
  select id, slug, shop_name, rate_bw, rate_colour, upi_id from public.shops;
grant select on public.public_shops to anon, authenticated;

-- Dukaan owner (authenticated) sab order dekh/badle sakta hai.
-- Har shopkeeper SIRF apni dukaan aur apne order dekhega, dusre ke nahi.
drop policy if exists "owner all orders" on public.orders;
create policy "owner all orders" on public.orders
  for all to authenticated
  using (shop_id in (select id from public.shops where owner_id = auth.uid()))
  with check (shop_id in (select id from public.shops where owner_id = auth.uid()));
drop policy if exists "owner shops" on public.shops;
create policy "owner shops" on public.shops
  for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- Private storage bucket: file ka public link kabhi nahi banta,
-- dukaan signed URL (10 minute) se kholti hai.
insert into storage.buckets (id, name, public)
values ('print-files', 'print-files', false)
on conflict (id) do update set public = false;

-- Customer file upload kar sakta hai (sirf is bucket me), padh nahi sakta.
drop policy if exists "anon upload print file" on storage.objects;
create policy "anon upload print file" on storage.objects
  for insert to anon with check (bucket_id = 'print-files');
-- Owner file padh sakta hai aur delete kar sakta hai (Finish par delete).
drop policy if exists "owner read print file" on storage.objects;
create policy "owner read print file" on storage.objects
  for select to authenticated using (bucket_id = 'print-files' and (storage.foldername(name))[1] in (select id from public.shops where owner_id = auth.uid()));
drop policy if exists "owner delete print file" on storage.objects;
create policy "owner delete print file" on storage.objects
  for delete to authenticated using (bucket_id = 'print-files' and (storage.foldername(name))[1] in (select id from public.shops where owner_id = auth.uid()));

-- ============================================================
-- Auto-delete safety net:
-- finished/cancelled order ki file 2 ghante baad,
-- baaki sab order ki file 24 ghante baad delete.
-- Note: storage file asal me hatane ke liye ye function
-- storage.objects se row hatata hai; Supabase isse file saaf
-- karta hai. pg_cron extension on karke schedule karo:
--   select cron.schedule('selfprint-cleanup', '*/30 * * * *',
--     'select public.selfprint_cleanup()');
-- pg_cron na ho to function haath se / print agent se chalao.
-- ============================================================
create or replace function public.selfprint_cleanup()
returns void language plpgsql security definer as $$
declare o record; p text;
begin
  for o in
    select * from public.orders
    where (status in ('finished','cancelled')
             and coalesce(finished_at, created_at) < now() - interval '2 hours')
       or created_at < now() - interval '24 hours'
  loop
    foreach p in array coalesce(o.file_paths, '{}') loop
      delete from storage.objects where bucket_id = 'print-files' and name = p;
    end loop;
    if o.payment_screenshot is not null then
      delete from storage.objects where bucket_id = 'print-files' and name = o.payment_screenshot;
    end if;
    update public.orders
       set file_paths = '{}', payment_screenshot = null,
           status = case when status in ('finished','cancelled') then status else 'cancelled' end
     where id = o.id;
  end loop;
end $$;

-- Table grants (31 Dec 2026 test me pata chala: bina iske customer order 401 deta hai)
grant insert on public.orders to anon;
grant select, insert, update, delete on public.shops to authenticated;
grant select, insert, update, delete on public.orders to authenticated;


-- Payment screenshot columns (31 Dec 2026, purane project par alag se chalao):
alter table public.orders add column if not exists payment_screenshot text;
alter table public.orders add column if not exists payment_status text default 'pending'
  check (payment_status in ('pending','paid','cash'));

-- ============================================================
-- PRO UPGRADE 31 Dec 2026: admin, notifications, password reset
-- ============================================================
alter table public.shops add column if not exists is_admin boolean default false;
alter table public.shops add column if not exists must_change_password boolean default false;

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  shop_id text references public.shops(id),   -- null = bulk, sab dukaanon ko
  title text not null,
  message text not null,
  read_by text[] default '{}',
  created_at timestamptz default now()
);
create table if not exists public.reset_requests (
  id uuid primary key default gen_random_uuid(),
  shop_name text, owner_name text, email text, mobile text, reason text,
  status text default 'pending' check (status in ('pending','done')),
  created_at timestamptz default now()
);
alter table public.notifications enable row level security;
alter table public.reset_requests enable row level security;

create or replace function public.is_admin()
returns boolean language sql security definer stable as $$
  select exists (select 1 from public.shops where owner_id = auth.uid() and is_admin = true);
$$;

-- Admin sab dekhe/badle
drop policy if exists "admin shops" on public.shops;
create policy "admin shops" on public.shops for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admin orders" on public.orders;
create policy "admin orders" on public.orders for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admin notifications" on public.notifications;
create policy "admin notifications" on public.notifications for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admin reset requests" on public.reset_requests;
create policy "admin reset requests" on public.reset_requests for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Dukaan apni + bulk notification padhe aur padha mark kare
drop policy if exists "shop read notifications" on public.notifications;
create policy "shop read notifications" on public.notifications for select to authenticated
  using (shop_id is null or shop_id in (select id from public.shops where owner_id = auth.uid()));
drop policy if exists "shop mark read notifications" on public.notifications;
create policy "shop mark read notifications" on public.notifications for update to authenticated
  using (shop_id is null or shop_id in (select id from public.shops where owner_id = auth.uid()))
  with check (shop_id is null or shop_id in (select id from public.shops where owner_id = auth.uid()));

-- Password reset request: koi bhi bhej sakta hai, padh sirf admin sakta hai
drop policy if exists "anon insert reset request" on public.reset_requests;
create policy "anon insert reset request" on public.reset_requests
  for insert to anon with check (status = 'pending');

grant select, update on public.notifications to authenticated;
grant insert, update, delete on public.notifications to authenticated;
grant insert on public.reset_requests to anon;
grant select, update, delete on public.reset_requests to authenticated;

-- Suraksha trigger: dukaan khud ko admin nahi bana sakti,
-- owner naam + mobile lock rahenge (sirf admin badal sakta hai)
create or replace function public.protect_shop_fields()
returns trigger language plpgsql security definer as $$
begin
  if not public.is_admin() then
    if new.is_admin is distinct from old.is_admin then
      raise exception 'is_admin sirf admin badal sakta hai';
    end if;
    if new.owner_name is distinct from old.owner_name or new.mobile is distinct from old.mobile then
      raise exception 'Owner naam aur mobile lock hain';
    end if;
    if new.owner_id is distinct from old.owner_id then
      raise exception 'Owner badalna band hai';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists protect_shop_fields on public.shops;
create trigger protect_shop_fields before update on public.shops
  for each row execute function public.protect_shop_fields();

-- Suraksha trigger: dukaan notification ka sirf read_by badal sakti hai
create or replace function public.protect_notification_fields()
returns trigger language plpgsql security definer as $$
begin
  if not public.is_admin() and (new.title is distinct from old.title
      or new.message is distinct from old.message or new.shop_id is distinct from old.shop_id) then
    raise exception 'Notification sirf admin badal sakta hai';
  end if;
  return new;
end $$;
drop trigger if exists protect_notification_fields on public.notifications;
create trigger protect_notification_fields before update on public.notifications
  for each row execute function public.protect_notification_fields();

-- Order tracking RPC: token wala sirf apna status dekhe, file/naam nahi
create or replace function public.track_order(p_token text)
returns table(status text, amount numeric, payment_status text)
language sql security definer stable as $$
  select o.status, o.amount, o.payment_status from public.orders o
  where o.tracking_token = p_token limit 1;
$$;
grant execute on function public.track_order(text) to anon, authenticated;

-- Admin banana (email badal kar ek baar chalao):
-- update public.shops set is_admin = true where email = 'xyz@example.com';
