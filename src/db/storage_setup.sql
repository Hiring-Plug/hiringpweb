-- Run this script in your Supabase SQL Editor to create the necessary storage buckets

-- 1. Create 'avatars' bucket
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do nothing;

-- 2. Create 'banners' bucket
insert into storage.buckets (id, name, public)
values ('banners', 'banners', true)
on conflict (id) do nothing;

-- 3. Create 'resumes' bucket
insert into storage.buckets (id, name, public)
values ('resumes', 'resumes', true)
on conflict (id) do nothing;

-- 4. Set up access policies (RLS)

-- Public Access for viewing images/files
create policy "Avatar images are publicly accessible."
  on storage.objects for select
  using ( bucket_id = 'avatars' );

create policy "Banner images are publicly accessible."
  on storage.objects for select
  using ( bucket_id = 'banners' );

create policy "Resumes are publicly accessible."
  on storage.objects for select
  using ( bucket_id = 'resumes' );

-- Upload Access (Authenticated users can upload only to their own prefix)
create policy "Authenticated users can upload their own avatar."
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "Authenticated users can upload their own banner."
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'banners'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "Authenticated users can upload their own resume."
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'resumes'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or name like 'resumes/' || auth.uid()::text || '-%'
    )
  );
