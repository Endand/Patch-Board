-- Templates people can make and edit, and a default per organization.
--
-- Until now templates were defined in code and copied into the database by
-- the seed script, which rewrote them on every run. From here the database is
-- the source of truth: the seed only creates a template that does not exist
-- yet, and never overwrites one.

alter table templates
  -- Who can edit it. Null means nobody can edit it in the app.
  add column owner_user_id uuid references auth.users(id) on delete set null,
  -- Shared templates appear in everyone's list. Private ones only to their
  -- owner, and to boards an organization creates from its default.
  add column is_public boolean not null default false,
  add column updated_at timestamptz not null default now();

create index templates_owner_idx on templates (owner_user_id);

-- The built in fighter template stays available to everyone.
update templates set is_public = true where slug = 'smash-fighter';

-- What a new board in this organization starts from. Removing the template
-- leaves the organization with no default rather than failing.
alter table organizations
  add column default_template_id uuid references templates(id) on delete set null;
