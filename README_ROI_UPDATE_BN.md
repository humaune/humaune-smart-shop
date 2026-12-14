# ROI ও Dashboard UI আপডেট

## কী যুক্ত হয়েছে
- ড্যাশবোর্ডে ROI / বিনিয়োগ ও লাভের হার কার্ড।
- প্রাথমিক বিনিয়োগ `shop_settings.initial_capital` থেকে পড়বে।
- প্রাথমিক বিনিয়োগ ০ হলে বর্তমান স্টকের ক্রয়মূল্য ROI denominator হবে।
- ROI সূত্র: (মোট বিক্রয় − বিক্রীত পণ্যের ক্রয়মূল্য + অন্যান্য আয় − পরিচালন ব্যয়) ÷ বিনিয়োগ × ১০০।
- সেটিংসে প্রাথমিক বিনিয়োগ সম্পাদনার ঘর।
- Dashboard, navigation, cards, buttons ও ROI panel-এর responsive visual polish।

## Supabase migration
Supabase SQL Editor-এ `supabase/migration_roi_capital.sql` চালান। আগের `schema.sql` আবার চালাবেন না।

## GitHub update
ZIP extract করে ফাইলগুলো repository root-এ upload/replace করুন। `config.js` ZIP-এ নেই; আপনার বর্তমান `config.js` অক্ষত রাখুন।
