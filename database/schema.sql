-- My Personal Cloud: chạy toàn bộ file này trong Supabase > SQL Editor
create extension if not exists pgcrypto;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text, display_name text,
  is_admin boolean not null default false,
  created_at timestamptz not null default now());

create table public.albums (
  id uuid primary key default gen_random_uuid(),
  title text not null, description text,
  cover_photo_id uuid,
  created_at timestamptz not null default now());

create table public.photos (
  id uuid primary key default gen_random_uuid(),
  title text not null, description text,
  storage_path text not null unique,
  size_bytes bigint not null default 0, mime_type text,
  width int, height int,
  album_id uuid references public.albums(id) on delete set null,
  is_public boolean not null default true,
  is_featured boolean not null default false,
  uploaded_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now());

alter table public.albums add constraint albums_cover_fk
  foreign key (cover_photo_id) references public.photos(id) on delete set null;

create table public.tags (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now());

create table public.photo_tags (
  photo_id uuid not null references public.photos(id) on delete cascade,
  tag_id uuid not null references public.tags(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (photo_id, tag_id));

create index on public.photos (created_at desc);
create index on public.photos (album_id);
create index on public.photo_tags (tag_id);

-- Kiểm tra quyền admin ngay tại database
create or replace function public.is_admin() returns boolean
language sql security definer stable set search_path = public as
$$ select exists (select 1 from public.profiles where id = auth.uid() and is_admin) $$;

-- Tự tạo profile (is_admin = false) cho mỗi user mới
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as
$$ begin insert into public.profiles (id, email) values (new.id, new.email) on conflict do nothing; return new; end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
insert into public.profiles (id, email) select id, email from auth.users on conflict do nothing;

-- Row Level Security
alter table public.profiles enable row level security;
alter table public.albums enable row level security;
alter table public.photos enable row level security;
alter table public.tags enable row level security;
alter table public.photo_tags enable row level security;

-- profiles: chỉ đọc hồ sơ của mình; không ai tự sửa is_admin qua API
create policy profiles_read on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());

create policy photos_read on public.photos for select using (is_public or public.is_admin());
create policy photos_write on public.photos for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy albums_read on public.albums for select using (true);
create policy albums_write on public.albums for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy tags_read on public.tags for select using (true);
create policy tags_write on public.tags for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy photo_tags_read on public.photo_tags for select using (
  exists (select 1 from public.photos p where p.id = photo_id and (p.is_public or public.is_admin())));
create policy photo_tags_write on public.photo_tags for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- GRANT: project Supabase mới (từ 30/05/2026) KHÔNG tự cấp quyền Data API cho bảng mới.
-- Thiếu phần này, mọi truy vấn từ trình duyệt sẽ bị "permission denied". RLS vẫn là lớp bảo vệ chính.
grant usage on schema public to anon, authenticated;
grant select on public.photos, public.albums, public.tags, public.photo_tags to anon;
grant select, insert, update, delete on public.photos, public.albums, public.tags, public.photo_tags to authenticated;
grant select on public.profiles to authenticated;
grant execute on function public.is_admin() to anon, authenticated;

-- Storage: bucket công khai (đọc qua URL), chỉ admin được ghi
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', true, 10485760, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create policy photos_obj_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and public.is_admin());
create policy photos_obj_update on storage.objects for update to authenticated
  using (bucket_id = 'photos' and public.is_admin());
create policy photos_obj_delete on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and public.is_admin());

-- BƯỚC CUỐI: sau khi tạo tài khoản trong Authentication > Users, chạy (thay email của bạn):
-- update public.profiles set is_admin = true where email = 'ban@example.com';