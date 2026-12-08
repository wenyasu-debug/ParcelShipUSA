-- Waybill shipping platform schema

create table if not exists profiles (
  user_id text primary key,
  email text,
  display_name text,
  company_name text,
  role text not null default 'customer',
  markup_percent numeric not null default 15,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists platform_settings (
  id integer primary key default 1,
  default_markup_percent numeric not null default 15,
  constraint platform_settings_singleton check (id = 1)
);

insert into platform_settings (id, default_markup_percent)
  values (1, 15)
  on conflict (id) do nothing;

create table if not exists addresses (
  id serial primary key,
  user_id text not null,
  label text,
  name text not null,
  company text,
  street1 text not null,
  street2 text,
  city text not null,
  state text not null,
  postal_code text not null,
  country text not null default 'US',
  phone text,
  is_residential boolean not null default false,
  kind text not null default 'both',
  created_at timestamptz not null default now()
);
create index if not exists addresses_user_id_idx on addresses (user_id);

create table if not exists orders (
  id serial primary key,
  user_id text not null,
  status text not null default 'pending_payment',
  subtotal_cents integer not null default 0,
  markup_cents integer not null default 0,
  total_cents integer not null default 0,
  shipment_count integer not null default 0,
  payment_id integer,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists orders_user_id_idx on orders (user_id);

create table if not exists payments (
  id serial primary key,
  user_id text not null,
  order_id integer not null,
  amount_cents integer not null,
  status text not null default 'pending',
  card_last4 text,
  card_brand text,
  processor_ref text,
  failure_reason text,
  verified_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists payments_user_order_idx on payments (user_id, order_id);

create table if not exists shipments (
  id serial primary key,
  user_id text not null,
  order_id integer,
  status text not null default 'draft',
  from_name text not null,
  from_company text,
  from_street1 text not null,
  from_street2 text,
  from_city text not null,
  from_state text not null,
  from_postal text not null,
  from_country text not null default 'US',
  from_phone text,
  from_residential boolean not null default false,
  to_name text not null,
  to_company text,
  to_street1 text not null,
  to_street2 text,
  to_city text not null,
  to_state text not null,
  to_postal text not null,
  to_country text not null default 'US',
  to_phone text,
  to_residential boolean not null default true,
  weight_oz numeric not null,
  length_in numeric not null default 6,
  width_in numeric not null default 6,
  height_in numeric not null default 4,
  package_type text not null default 'customer_packaging',
  service_code text,
  service_name text,
  zone integer,
  billable_lb numeric,
  ups_rate_cents integer,
  fuel_cents integer,
  surcharge_cents integer,
  markup_percent numeric,
  markup_cents integer,
  customer_rate_cents integer,
  tracking_number text,
  label_payload text,
  labeled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists shipments_user_id_idx on shipments (user_id);
create index if not exists shipments_user_status_idx on shipments (user_id, status);
create index if not exists shipments_order_id_idx on shipments (order_id);
