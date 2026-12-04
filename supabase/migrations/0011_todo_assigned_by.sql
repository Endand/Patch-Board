-- Who put a card on someone's to-do list, when an admin assigned it to them
-- rather than them taking it on themselves.
alter table todos
  add column assigned_by uuid references auth.users(id) on delete set null;
