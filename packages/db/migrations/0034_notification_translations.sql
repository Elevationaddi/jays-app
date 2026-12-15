-- Bilingual in-app notifications (audit of 15 Dec 2026). Each notification keeps its English and
-- Arabic text, so the inbox follows the language the person is using now rather than the
-- language their profile had when the event happened. Older rows have no translations and keep
-- showing the text they were stored with.
ALTER TABLE notifications
  ADD COLUMN title_i18n jsonb CHECK (title_i18n IS NULL OR jsonb_typeof(title_i18n) = 'object'),
  ADD COLUMN body_i18n jsonb CHECK (body_i18n IS NULL OR jsonb_typeof(body_i18n) = 'object');
