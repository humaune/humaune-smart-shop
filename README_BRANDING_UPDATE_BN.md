# দোকানের নাম ও লোগো সেটিংস আপডেট

দোকানের ডিফল্ট নাম: **হুমায়ুন স্টেশনারি অ্যান্ড ডিজিটাল কর্নার**।

## Supabase-এ একবার চালাতে হবে
`supabase/migration_shop_branding.sql` ফাইলের সম্পূর্ণ SQL Supabase → SQL Editor-এ চালান। এটি `shop_settings.logo_url` কলাম এবং `shop-logos` Storage bucket/policies তৈরি করবে।

## GitHub-এ আপলোড
ZIP extract করে ফাইলগুলো Repository-র root-এ আপলোড/replace করুন। আপনার বর্তমান `config.js` ফাইলটি অবশ্যই রেখে দেবেন; ZIP-এ সেটি নেই, তাই Supabase URL/key হারাবে না।

## লোগো বদলানো
Owner হিসেবে লগইন → সেটিংস → লোগো আপলোড/পরিবর্তন → PNG/JPG/WEBP (সর্বোচ্চ ২ MB) নির্বাচন → সেটিংস সেভ করুন। ক্লাউড মোডে লোগো Supabase Storage-এ থাকবে; লোকাল মোডে এই ডিভাইসের ব্রাউজারে থাকবে।

নোট: লোগো মুছতে সেটিংস থেকে “লোগো সরান” তারপর “সেটিংস সেভ করুন” চাপুন।
