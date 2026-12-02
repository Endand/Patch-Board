-- Contributors: people who work on a board's feedback without running it.
--
-- A contributor can see and post on the board, and take its feedback onto
-- their to-do list, which moves it to acknowledged and then fixed. They
-- cannot change settings, moderate or manage people; that stays with admins,
-- who are the only ones able to add or remove contributors.
--
-- As with admins, a contributor of an organization contributes to every
-- board in it.

create table board_contributors (
  board_id uuid not null references boards(id) on delete cascade,
  user_id  uuid not null references auth.users(id) on delete cascade,
  added_by uuid references auth.users(id) on delete set null,
  added_at timestamptz not null default now(),
  primary key (board_id, user_id)
);

create table org_contributors (
  org_id   uuid not null references organizations(id) on delete cascade,
  user_id  uuid not null references auth.users(id) on delete cascade,
  added_by uuid references auth.users(id) on delete set null,
  added_at timestamptz not null default now(),
  primary key (org_id, user_id)
);

create index board_contributors_user_idx on board_contributors (user_id);
create index org_contributors_user_idx   on org_contributors (user_id);

alter table board_contributors enable row level security;
alter table org_contributors   enable row level security;
