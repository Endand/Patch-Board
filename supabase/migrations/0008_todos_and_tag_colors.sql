-- A personal to-do list per account, and colours for tags.

-- An entry is either a piece of feedback someone has taken on, or a note of
-- their own. For feedback the card's status is the truth: an entry is done
-- when its card is fixed, so changing the status anywhere keeps every list
-- that holds it in step. `done` is only used for personal entries, and for
-- feedback entries whose card has since been deleted.
create table todos (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  kind       text not null check (kind in ('card', 'custom')),
  card_id    uuid references cards(id) on delete set null,
  board_id   uuid references boards(id) on delete set null,
  -- The text of a personal entry, or the card's title when it was added, so
  -- the entry still reads sensibly if the card is later deleted.
  title      text not null check (char_length(btrim(title)) between 1 and 300),
  done       boolean not null default false,
  done_at    timestamptz,
  created_at timestamptz not null default now()
);

create index todos_user_idx on todos (user_id, created_at);
create unique index todos_one_per_card
  on todos (user_id, card_id) where card_id is not null;

alter table todos enable row level security;

-- A tag's colour, as #rrggbb. Null means one is picked from its name.
alter table tags
  add column color text check (color ~ '^#[0-9a-fA-F]{6}$');
