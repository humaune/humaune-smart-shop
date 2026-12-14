-- Adds the shop's initial investment amount used by the dashboard ROI calculation.
ALTER TABLE public.shop_settings
ADD COLUMN IF NOT EXISTS initial_capital numeric(14,2) NOT NULL DEFAULT 0
CHECK (initial_capital >= 0);
