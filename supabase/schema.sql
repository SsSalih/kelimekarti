-- Mürekkep — Supabase Kurulum Şeması (Idempotent)
-- Kurulum:
-- 1. Supabase kontrol panelinde projenizi açın -> SQL Editor -> New query.
-- 2. Bu dosyanın tamamını yapıştırıp "Run" düğmesine basın.
-- 3. Authentication -> Providers -> Email seçeneğinin aktif olduğundan emin olun.
-- 4. Project Settings -> API bölümünden "Project URL" ve "anon public" anahtarını
--    uygulamanın Ayarlar ekranına veya .env dosyasına (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY) girin.

create table if not exists public.words (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  english text not null,
  turkish text not null,
  phonetic text,
  example_sentence text,
  example_translation text,
  mnemonic text,
  level text,
  word_type text,
  image_url text,
  visual_motif text,
  tags text[] not null default '{}'::text[],
  status text not null default 'new' check (status in ('new', 'learning', 'known')),
  strength integer not null default 100,
  correct_count integer not null default 0,
  wrong_count integer not null default 0,
  streak integer not null default 0,
  last_reviewed_at timestamptz,
  next_review_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  in_notebook boolean not null default false,
  notebook_added_at timestamptz,
  mastery_count integer not null default 0,
  last_mastery_at timestamptz,
  srs_interval_days integer not null default 0,
  srs_ease_factor double precision not null default 2.5,
  srs_repetitions integer not null default 0,
  primary key (user_id, id)
);

-- Idempotent migrations for existing tables
alter table public.words add column if not exists level text;
alter table public.words add column if not exists word_type text;
alter table public.words add column if not exists image_url text;
alter table public.words add column if not exists visual_motif text;
alter table public.words add column if not exists in_notebook boolean not null default false;
alter table public.words add column if not exists notebook_added_at timestamptz;
alter table public.words add column if not exists mastery_count integer not null default 0;
alter table public.words add column if not exists last_mastery_at timestamptz;
alter table public.words add column if not exists srs_interval_days integer not null default 0;
alter table public.words add column if not exists srs_ease_factor double precision not null default 2.5;
alter table public.words add column if not exists srs_repetitions integer not null default 0;

create table if not exists public.review_logs (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  word_id text not null,
  mode text not null check (mode in ('classic', 'sticky', 'sprint', 'decay_refresh')),
  user_answer text not null default '',
  result text not null check (result in ('exact', 'close', 'wrong', 'skipped')),
  hint_count integer not null default 0,
  response_ms integer not null default 0,
  reviewed_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists words_user_updated_at_idx
  on public.words (user_id, updated_at desc);

create index if not exists review_logs_user_reviewed_at_idx
  on public.review_logs (user_id, reviewed_at desc);

create index if not exists review_logs_user_word_id_idx
  on public.review_logs (user_id, word_id);

-- Row Level Security (RLS)
alter table public.words enable row level security;
alter table public.review_logs enable row level security;

drop policy if exists "words_select_own" on public.words;
create policy "words_select_own"
  on public.words for select
  using (auth.uid() = user_id);

drop policy if exists "words_insert_own" on public.words;
create policy "words_insert_own"
  on public.words for insert
  with check (auth.uid() = user_id);

drop policy if exists "words_update_own" on public.words;
create policy "words_update_own"
  on public.words for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "words_delete_own" on public.words;
create policy "words_delete_own"
  on public.words for delete
  using (auth.uid() = user_id);

drop policy if exists "review_logs_select_own" on public.review_logs;
create policy "review_logs_select_own"
  on public.review_logs for select
  using (auth.uid() = user_id);

drop policy if exists "review_logs_insert_own" on public.review_logs;
create policy "review_logs_insert_own"
  on public.review_logs for insert
  with check (auth.uid() = user_id);

drop policy if exists "review_logs_update_own" on public.review_logs;
create policy "review_logs_update_own"
  on public.review_logs for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "review_logs_delete_own" on public.review_logs;
create policy "review_logs_delete_own"
  on public.review_logs for delete
  using (auth.uid() = user_id);

-- Grammar Progress (idempotent)
create table if not exists public.grammar_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  rule_id text not null,
  status text not null default 'new' check (status in ('new', 'learning', 'mastered')),
  strength integer not null default 100,
  correct_count integer not null default 0,
  wrong_count integer not null default 0,
  streak integer not null default 0,
  last_reviewed_at timestamptz,
  lesson_read_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, rule_id)
);

alter table public.grammar_progress enable row level security;

drop policy if exists "grammar_progress_select_own" on public.grammar_progress;
create policy "grammar_progress_select_own"
  on public.grammar_progress for select
  using (auth.uid() = user_id);

drop policy if exists "grammar_progress_insert_own" on public.grammar_progress;
create policy "grammar_progress_insert_own"
  on public.grammar_progress for insert
  with check (auth.uid() = user_id);

drop policy if exists "grammar_progress_update_own" on public.grammar_progress;
create policy "grammar_progress_update_own"
  on public.grammar_progress for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "grammar_progress_delete_own" on public.grammar_progress;
create policy "grammar_progress_delete_own"
  on public.grammar_progress for delete
  using (auth.uid() = user_id);

-- User Settings (idempotent)
create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.user_settings enable row level security;

drop policy if exists "user_settings_select_own" on public.user_settings;
create policy "user_settings_select_own"
  on public.user_settings for select
  using (auth.uid() = user_id);

drop policy if exists "user_settings_insert_own" on public.user_settings;
create policy "user_settings_insert_own"
  on public.user_settings for insert
  with check (auth.uid() = user_id);

drop policy if exists "user_settings_update_own" on public.user_settings;
create policy "user_settings_update_own"
  on public.user_settings for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "user_settings_delete_own" on public.user_settings;
create policy "user_settings_delete_own"
  on public.user_settings for delete
  using (auth.uid() = user_id);
