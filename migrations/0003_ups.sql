-- UPS API credentials (operator-only) and post-payment label fields.

alter table platform_settings
  add column if not exists ups_client_id text,
  add column if not exists ups_client_secret text,
  add column if not exists ups_account_number text,
  add column if not exists ups_environment text not null default 'sandbox',
  add column if not exists ups_access_token text,
  add column if not exists ups_token_expires_at timestamptz,
  add column if not exists ups_connected_at timestamptz,
  add column if not exists ups_last_error text;

alter table shipments
  add column if not exists ups_shipment_id text,
  add column if not exists label_error text;
