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
