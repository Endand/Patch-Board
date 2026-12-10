-- Where an entry sits in its owner's queue. Null (never moved) sorts after
-- every placed entry, oldest first, so new work lands at the bottom.
alter table todos add column position double precision;
