-- Operator-selected 4×6 label layout and chrome.

alter table platform_settings
  add column if not exists label_template text not null default 'brand',
  add column if not exists label_footer text not null default 'Enhanced Logistics Service · prepaid',
  add column if not exists label_show_logo boolean not null default true,
  add column if not exists label_show_from boolean not null default true,
  add column if not exists label_show_maxicode boolean not null default true;
