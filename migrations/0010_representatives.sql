-- Sales representatives. Each customer is assigned to one rep.
-- Commission is a percent of the customer charge on a paid label.

create table if not exists representatives (
  id serial primary key,
  rep_no text not null unique,
  name text not null,
  email text,
  phone text,
  start_date date not null default current_date,
  user_id text,
  created_at timestamptz not null default now()
);

create unique index if not exists representatives_email_idx
  on representatives (lower(email))
  where email is not null;

alter table profiles
  add column if not exists rep_id integer references representatives (id),
  add column if not exists commission_percent numeric not null default 3;

create index if not exists profiles_rep_id_idx on profiles (rep_id);

alter table shipments
  add column if not exists rep_id integer references representatives (id),
  add column if not exists commission_percent numeric;
