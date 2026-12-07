-- Tabla para la clasificación mundial de Fire Rescue (pégala en Supabase → SQL Editor → Run)
create table if not exists fire_scores (
  id bigint generated always as identity primary key,
  created_at timestamptz default now(),
  name text not null,
  char text,
  level text not null,
  points int not null,
  accuracy int,
  correct int,
  total int,
  win boolean
);
create index if not exists fire_scores_level_points on fire_scores (level, points desc);
alter table fire_scores enable row level security;
create policy "read scores" on fire_scores for select using (true);
create policy "insert scores" on fire_scores for insert with check (true);
