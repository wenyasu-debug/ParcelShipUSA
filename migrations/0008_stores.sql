-- Marketplace and store connections. Orders arrive by CSV or the store ingest URL.
-- Tracking is recorded on the order after a label exists. Waybill does not call
-- the marketplace API.

create table if not exists stores (
  id serial primary key,
  user_id text not null,
  channel text not null,
  name text not null,
  domain text,
  status text not null default 'connected',
  api_key text,
  key_last4 text,
  ingest_token text not null,
  created_at timestamptz not null default now()
);

create unique index if not exists stores_ingest_token_idx on stores (ingest_token);
create index if not exists stores_user_idx on stores (user_id);

create table if not exists channel_orders (
  id serial primary key,
  user_id text not null,
  store_id integer not null references stores (id) on delete cascade,
  external_id text not null,
  buyer_name text not null,
  email text,
  ship_name text not null,
  ship_company text,
  ship_street1 text not null,
  ship_street2 text,
  ship_city text not null,
  ship_state text not null,
  ship_postal text not null,
  ship_country text not null default 'US',
  ship_phone text,
  ship_residential boolean not null default true,
  items text not null,
  weight_lb numeric not null default 1,
  length_in numeric not null default 8,
  width_in numeric not null default 6,
  height_in numeric not null default 4,
  status text not null default 'open',
  shipment_id integer,
  tracking_number text,
  pushed_at timestamptz,
  ordered_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (store_id, external_id)
);

create index if not exists channel_orders_user_idx on channel_orders (user_id, status);
