-- New boards ask for a name on every piece of feedback unless an admin
-- relaxes it. (Every existing board was switched over separately.)
alter table boards alter column author_name_mode set default 'required';

-- A history of what admins and contributors did, so a shared board has a
-- record of who changed a status, removed someone or deleted feedback.
--
-- The summary is written out when the event happens, so the history still
-- reads correctly after a card is deleted or a tag renamed. card_id has no
-- foreign key for the same reason: the record outlives the card.
create table activity (
  id         bigint generated always as identity primary key,
  board_id   uuid references boards(id) on delete cascade,
  org_id     uuid references organizations(id) on delete cascade,
  actor_id   uuid references auth.users(id) on delete set null,
  action     text not null,
  summary    text not null,
  card_id    uuid,
  created_at timestamptz not null default now(),
  check (board_id is not null or org_id is not null)
);

create index activity_board_idx on activity (board_id, created_at desc);
create index activity_org_idx   on activity (org_id, created_at desc);

alter table activity enable row level security;
