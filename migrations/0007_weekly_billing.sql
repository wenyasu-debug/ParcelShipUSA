-- Weekly-bill customer level. Labels release onto an open statement.
-- The statement is paid once, by card, instead of at each checkout.

alter table profiles
  add column if not exists billing_level text not null default 'prepaid';

alter table orders
  add column if not exists billing_level text not null default 'prepaid',
  add column if not exists statement_id integer,
  add column if not exists settled_at timestamptz;

alter table payments
  add column if not exists method text not null default 'card';

create table if not exists statements (
  id serial primary key,
  user_id text not null,
  status text not null default 'open',
  week_start date not null,
  due_at timestamptz not null,
  total_cents integer not null default 0,
  shipment_count integer not null default 0,
  opened_at timestamptz not null default now(),
  paid_at timestamptz,
  payment_id integer
);

create index if not exists statements_user_status_idx on statements (user_id, status);
create index if not exists orders_statement_id_idx on orders (statement_id);
