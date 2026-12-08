-- Persist UPS Simple Rate box size so the label ships at the quoted rate.

alter table shipments
  add column if not exists simple_rate_code text;
