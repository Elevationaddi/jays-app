-- Two more paid placements (ADR-0049 section 5, M-18; QA brief of 16 Dec 2026, section 10), at
-- the approved catalogue prices: Sponsored Recommendations (AED 159 a month) and Custom
-- Homepage Banner (AED 599 a week).
--
-- Sponsored Recommendations promote one product or service ("listing") beside other
-- businesses' product and service pages, always labelled Sponsored.
-- A Custom Homepage Banner carries the business's own headline and line of text in English and
-- Arabic. Operations reviews the words before the invoice can be paid, so nothing unreviewed
-- ever reaches the home page; a rejected banner's unpaid invoice is voided. No new uploads:
-- the banner uses text only and links to the business's store.

ALTER TABLE ad_placements DROP CONSTRAINT ad_placements_key_check;
ALTER TABLE ad_placements ADD CONSTRAINT ad_placements_key_check CHECK (key IN ('home_spotlight',
  'featured_product', 'featured_service', 'new_business', 'category_spotlight',
  'sponsored_search', 'local_area', 'sponsored_recommendations', 'home_banner'));
ALTER TABLE ad_placements DROP CONSTRAINT ad_placements_target_check;
ALTER TABLE ad_placements ADD CONSTRAINT ad_placements_target_check
  CHECK (target IN ('business', 'product', 'service', 'listing'));

INSERT INTO ad_placements (key, product_key, unit, target, scope, capacity, max_units) VALUES
  ('sponsored_recommendations', 'addon.sponsored_recommendations', 'month', 'listing', 'none', 6, 3),
  ('home_banner', 'addon.homepage_banner', 'week', 'business', 'none', 1, 4);

UPDATE billing_products SET status = 'live', updated_at = now()
  WHERE key IN ('addon.sponsored_recommendations', 'addon.homepage_banner');
UPDATE billing_features SET status = 'live', updated_at = now()
  WHERE key IN ('ads.sponsored_recommendations', 'ads.homepage_banner');

ALTER TABLE ad_bookings
  ADD COLUMN banner jsonb,
  ADD COLUMN review_status text NOT NULL DEFAULT 'not_required'
    CHECK (review_status IN ('not_required', 'awaiting', 'approved', 'rejected')),
  ADD COLUMN reviewed_by uuid REFERENCES admin_accounts (id),
  ADD COLUMN reviewed_at timestamptz,
  ADD COLUMN review_reason text CHECK (review_reason IS NULL OR length(review_reason) BETWEEN 3 AND 500),
  ADD CONSTRAINT ad_bookings_banner_check CHECK ((placement = 'home_banner') = (banner IS NOT NULL)),
  ADD CONSTRAINT ad_bookings_review_check
    CHECK ((placement = 'home_banner') = (review_status <> 'not_required')),
  -- A banner can only be paid for (booked) after review approved its words.
  ADD CONSTRAINT ad_bookings_banner_paid_check
    CHECK (status <> 'booked' OR review_status IN ('not_required', 'approved'));
