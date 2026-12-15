-- Bi-weekly and monthly statements use the same statement row as weekly.
-- week_start is the first day of the period. billing_level says which cadence.

alter table statements
  add column if not exists billing_level text not null default 'weekly';
