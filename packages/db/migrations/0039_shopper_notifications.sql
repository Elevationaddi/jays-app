-- Personal shopper and gift notices (ADR-0049 section 7; QA brief of 16 Dec 2026, section 10).
-- In-app only. The customer hears about each quote; the shopper hears whether their quote was
-- chosen, not chosen or released by a cancellation; the florist named on a chosen gift quote
-- hears that the arrangement is confirmed. Recipients are chosen in NotificationsService.
INSERT INTO notification_templates (event_type, locale, version, title, body) VALUES
  ('shopping.quote_received', 'en', 1, 'New quote for {title}',
   'A personal shopper sent a quote for "{title}". Open the request to compare quotes.'),
  ('shopping.quote_received', 'ar', 1, 'عرض جديد لطلب {title}',
   'أرسل متسوق شخصي عرضاً لطلب "{title}". افتح الطلب لمقارنة العروض.'),
  ('shopping.quote_accepted', 'en', 1, 'Your quote was chosen',
   'The customer chose your quote for "{title}". Payment is not available yet, so nothing has been charged.'),
  ('shopping.quote_accepted', 'ar', 1, 'تم اختيار عرضك',
   'اختار العميل عرضك لطلب "{title}". الدفع غير متاح بعد، لذا لم يُخصم أي مبلغ.'),
  ('shopping.quote_declined', 'en', 1, 'Your quote was not chosen',
   'The customer chose another quote for "{title}".'),
  ('shopping.quote_declined', 'ar', 1, 'لم يتم اختيار عرضك',
   'اختار العميل عرضاً آخر لطلب "{title}".'),
  ('shopping.request_canceled', 'en', 1, 'Request canceled',
   'The customer canceled "{title}". Your quote is no longer open.'),
  ('shopping.request_canceled', 'ar', 1, 'أُلغي الطلب',
   'ألغى العميل طلب "{title}". لم يعد عرضك مفتوحاً.'),
  ('shopping.arrangement_confirmed', 'en', 1, 'Gift arrangement confirmed',
   'A customer chose a gift quote that names you for "{title}": arrangement {amount}, needed by {neededBy}.'),
  ('shopping.arrangement_confirmed', 'ar', 1, 'تأكيد تنسيق هدية',
   'اختار عميل عرض هدية يتضمن محلك لطلب "{title}": التنسيق {amount}، مطلوب قبل {neededBy}.');
