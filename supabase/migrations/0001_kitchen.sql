-- Chouksey Kitchen. Everything lives in a private schema that Supabase's public Data API
-- does not expose; only the app's own database role can reach it.
create schema kitchen;
revoke all on schema kitchen from public;

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'kitchen_app') then
    -- Login and password are set separately so no secret is stored in git.
    create role kitchen_app nologin noinherit;
  end if;
end $$;
alter role kitchen_app set search_path = kitchen;
alter role kitchen_app set statement_timeout = '15s';

create table kitchen.members (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 40),
  email       text unique check (email = lower(email) and email like '%_@_%'),
  role        text not null check (role in ('cook', 'adult', 'kid')),
  age         int  not null check (age between 1 and 110),
  sex         text check (sex in ('female', 'male')),
  diet        text not null default 'veg' check (diet in ('veg', 'egg', 'nonveg')),
  allergies   text[] not null default '{}',
  dislikes    text not null default '' check (char_length(dislikes) <= 300),
  created_at  timestamptz not null default now()
);

create table kitchen.login_codes (
  id          bigint generated always as identity primary key,
  email       text not null,
  ip          text not null,
  code_hash   text,                       -- null when the address is not in the family
  attempts    int not null default 0,
  consumed_at timestamptz,
  expires_at  timestamptz not null,
  created_at  timestamptz not null default now()
);
create index login_codes_email_idx on kitchen.login_codes (email, created_at desc);
create index login_codes_ip_idx on kitchen.login_codes (ip, created_at desc);

create table kitchen.sessions (
  token_hash  text primary key,
  member_id   uuid not null references kitchen.members on delete cascade,
  expires_at  timestamptz not null,
  created_at  timestamptz not null default now()
);
create index sessions_member_idx on kitchen.sessions (member_id);

create table kitchen.settings (
  id                   int primary key default 1 check (id = 1),
  breakfast_favourites text not null default 'Poha, upma, paratha with curd, besan chilla, idli, oats',
  priorities           text not null default 'High protein, plenty of vegetables, not too oily',
  routine              text not null default 'Quick breakfast on weekdays. More time to cook at the weekend.',
  staples              text not null default 'Salt, oil, ghee, sugar, tea, turmeric, cumin, mustard seeds, red chilli powder, coriander powder, garam masala, hing, ginger, garlic, green chilli',
  timezone             text not null default 'America/New_York',
  planning_since       timestamptz,       -- set while a plan is being made, so two can't run at once
  updated_at           timestamptz not null default now()
);
insert into kitchen.settings default values;

create table kitchen.pantry_items (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 60),
  quantity    text not null default '' check (char_length(quantity) <= 40),
  food_key    text,                       -- matching entry in the nutrition table, if any
  use_soon    boolean not null default false,
  source      text not null default 'typed' check (source in ('typed', 'photo', 'shopping')),
  added_by    uuid references kitchen.members on delete set null,
  created_at  timestamptz not null default now()
);
create unique index pantry_items_name_idx on kitchen.pantry_items (lower(name));

create table kitchen.requests (
  id          uuid primary key default gen_random_uuid(),
  member_id   uuid not null references kitchen.members on delete cascade,
  dish        text not null check (char_length(dish) between 2 and 80),
  note        text not null default '' check (char_length(note) <= 300),
  status      text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  reply       text not null default '' check (char_length(reply) <= 300),
  decided_by  uuid references kitchen.members on delete set null,
  decided_at  timestamptz,
  created_at  timestamptz not null default now(),
  check ((status = 'pending') = (decided_at is null))
);
create index requests_status_idx on kitchen.requests (status, created_at desc);
create index requests_member_idx on kitchen.requests (member_id);

create table kitchen.plans (
  id          uuid primary key default gen_random_uuid(),
  start_date  date not null,
  end_date    date not null check (end_date >= start_date and end_date - start_date < 7),
  note        text not null default '' check (char_length(note) <= 500),
  made_with   text not null,
  created_by  uuid references kitchen.members on delete set null,
  created_at  timestamptz not null default now()
);
create index plans_dates_idx on kitchen.plans (end_date, start_date);

create table kitchen.meals (
  id          uuid primary key default gen_random_uuid(),
  plan_id     uuid not null references kitchen.plans on delete cascade,
  day         date not null,
  slot        text not null check (slot in ('breakfast', 'lunch', 'snack', 'dinner')),
  title       text not null,
  why         text not null default '',
  minutes     int  not null check (minutes between 1 and 240),
  foods       jsonb not null check (jsonb_typeof(foods) = 'array'),   -- [{food, grams}] for one adult
  extras      text[] not null default '{}',
  veg_swap    text not null default '',
  request_id  uuid references kitchen.requests on delete set null,
  recipe      jsonb,                      -- written the first time someone opens the meal
  unique (day, slot)                      -- one meal per slot, ever: a new plan replaces the days it covers
);
create index meals_plan_idx on kitchen.meals (plan_id);
create index meals_request_idx on kitchen.meals (request_id) where request_id is not null;

create table kitchen.ai_calls (
  id          bigint generated always as identity primary key,
  task        text not null,
  model       text not null,
  ok          boolean not null,
  detail      text not null default '',
  ms          int not null,
  created_at  timestamptz not null default now()
);
create index ai_calls_created_idx on kitchen.ai_calls (created_at desc);

create index pantry_items_added_by_idx on kitchen.pantry_items (added_by);
create index requests_decided_by_idx on kitchen.requests (decided_by);
create index plans_created_by_idx on kitchen.plans (created_by);

-- Row level security on every table: the app role is the only one with a policy.
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'kitchen' loop
    execute format('alter table kitchen.%I enable row level security', t);
    execute format('create policy app_only on kitchen.%I for all to kitchen_app using (true) with check (true)', t);
  end loop;
end $$;
grant usage on schema kitchen to kitchen_app;
grant select, insert, update, delete on all tables in schema kitchen to kitchen_app;
grant usage on all sequences in schema kitchen to kitchen_app;
