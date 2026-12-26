create table public.profiles (id uuid primary key, email text);

create table notes (id bigint primary key, owner uuid);
alter table notes enable row level security;
create policy "Anyone" on notes for update using (true);
