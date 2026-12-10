-- Credit and statement charges are paid to this PayPal account.
alter table platform_settings
  add column if not exists paypal_email text;

update platform_settings
  set paypal_email = 'emgwys@enhancedmerchandise.com'
  where id = 1
    and (paypal_email is null or btrim(paypal_email) = '');
