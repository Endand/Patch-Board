-- Tags: what a piece of feedback is about (Code, Animation, Model, ...),
-- separate from its type (Praise, Bug, ...).
--
-- A tag belongs to exactly one of an organization, a board or a template:
--   organization  applies to every board in it
--   board         applies to that board alone
--   template      copied onto each new board made from it
-- One table with three possible owners keeps tags uniform everywhere they
-- are listed, picked and filtered.

create table tags (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(btrim(name)) between 1 and 30),
  org_id      uuid references organizations(id) on delete cascade,
  board_id    uuid references boards(id) on delete cascade,
  template_id uuid references templates(id) on delete cascade,
  position    integer not null default 0,
  created_at  timestamptz not null default now(),
  check (num_nonnulls(org_id, board_id, template_id) = 1)
);

create index tags_org_idx      on tags (org_id);
create index tags_board_idx    on tags (board_id);
create index tags_template_idx on tags (template_id);

-- No two tags with the same name under one owner, regardless of case.
create unique index tags_name_per_owner
  on tags (coalesce(org_id, board_id, template_id), lower(btrim(name)));

-- One tag per card. Deleting a tag leaves its cards untagged rather than
-- deleting the feedback.
alter table cards
  add column tag_id uuid references tags(id) on delete set null;

create index cards_tag_idx on cards (tag_id);

alter table tags enable row level security;
