create table if not exists public.profiles (id uuid primary key);
create table notes (id bigint primary key, owner uuid);
alter table public.profiles enable row level security;
ALTER TABLE "notes" ENABLE ROW LEVEL SECURITY;
create policy "read" on notes for select using (true);
create policy "own" on notes for update using (auth.uid() = owner);
create policy "jobs" on notes for all to service_role using (true);
