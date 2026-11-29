-- The store's real contact details, supplied by the owner (Contact page,
-- store setting `store.contact`). Admins edit them later under
-- Admin › Content › Contact; this only fills them in once.
-- Email, opening hours and an English address already saved are kept.
INSERT INTO store_settings (key, value_type, value)
VALUES ('store.contact', 'json', '{}'::jsonb)
ON CONFLICT (key) DO NOTHING;

UPDATE store_settings
SET value = jsonb_build_object(
      'address', jsonb_build_object(
        'fa', 'خیابان ولی عصر، بعد از مهدیه، نبش ظهوری، پلاک ۴۴۹',
        'en', COALESCE(value #>> '{address,en}', '')),
      'hours', jsonb_build_object(
        'fa', COALESCE(value #>> '{hours,fa}', ''),
        'en', COALESCE(value #>> '{hours,en}', '')),
      'phones', '["+989126946469"]'::jsonb,
      'email', COALESCE(value ->> 'email', ''),
      'whatsapp', '+989126946469',
      'instagram', 'click_lavazem_yadaki',
      'maps', jsonb_build_object(
        'google', 'https://www.google.com/maps/search/?api=1&query=35.67163658845765,51.400088545886376',
        'balad', 'https://balad.ir/location?latitude=35.67163658845765&longitude=51.400088545886376&zoom=18',
        'neshan', 'https://neshan.org/maps/@35.671637,51.400089,18.0z,0.0p',
        'googleEmbed', 'https://www.google.com/maps/embed?pb=!1m14!1m12!1m3!1d202.5761180049421!2d51.400088545886376!3d35.67163658845765!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!5e0!3m2!1sen!2s!4v1795957762848!5m2!1sen!2s')),
    value_type = 'json',
    updated_at = now()
WHERE key = 'store.contact';
