-- Pickup method and negotiated-rate flag for UPS Web Services.

alter table platform_settings
  add column if not exists ups_pickup_type text not null default '01',
  add column if not exists ups_negotiated_rates boolean not null default true;
