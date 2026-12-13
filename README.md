# হুমায়ুন স্মার্ট শপ ERP

বাংলা ইন্টারফেসে দোকানের বিক্রয়, POS, পণ্য-স্টক, কাস্টমার বাকি, পণ্য ক্রয়, আয়-ব্যয়, রিপোর্ট ও ব্যাকআপ ব্যবস্থাপনার একটি আধুনিক ওয়েব অ্যাপ। পুরোনো `index.html` রাখা হয়েছে `legacy/index-legacy.html`-এ; পুরোনো JSON ব্যাকআপ নতুন ফরম্যাটে রূপান্তর করে ইমপোর্ট করার ব্যবস্থা রয়েছে।

## বর্তমান সংস্করণের মডিউল

- ড্যাশবোর্ড: আজকের বিক্রয়/আদায়/বাকি, আনুমানিক লাভ, ৭ দিনের বিক্রয় চার্ট
- POS: পণ্য সার্চ, কার্ট, কাস্টমার নির্বাচন, পেমেন্ট মাধ্যম, স্টক যাচাই, বিক্রয় সম্পন্ন
- পণ্য: SKU, ক্যাটাগরি, ক্রয়/বিক্রয় মূল্য, স্টক ও কম-স্টক সতর্কতা
- কাস্টমার: ফোন/ঠিকানা, বকেয়া, বাকি আদায়
- ক্রয়: সরবরাহকারী, পরিমাণ ও ক্রয়মূল্য; স্টক বৃদ্ধি
- হিসাব: অন্যান্য আয়, পরিচালন ব্যয়, বিক্রয় আদায় ও বাকি আদায়ের খাতা
- রিপোর্ট: বিক্রয় ও আনুমানিক লাভের সারাংশ; CSV এক্সপোর্ট
- JSON ব্যাকআপ/রিস্টোর; পুরোনো অ্যাপের JSON ব্যাকআপ রূপান্তর
- PWA অ্যাপ-শেল ক্যাশ; মোবাইল রেসপন্সিভ UI

## দ্রুত পরীক্ষা (লোকাল মোড)

`config.js`-এ Supabase তথ্য ফাঁকা থাকলে অ্যাপ লোকাল মোডে চলবে। `index.html` সরাসরি `file://` দিয়ে নয়, একটি static server দিয়ে চালান। উদাহরণ:

```bash
python -m http.server 8080
```

তারপর `http://localhost:8080` খুলুন। লোকাল মোডে ডেটা ওই ব্রাউজারের `localStorage`-এ থাকে; এটি একাধিক ডিভাইসে শেয়ার হয় না। বাস্তব আর্থিক তথ্যের জন্য Cloud Mode কনফিগার করুন।

## Supabase Cloud Mode সেটআপ

1. Supabase-এ একটি নতুন project তৈরি করুন।
2. SQL Editor-এ `supabase/schema.sql`-এর সম্পূর্ণ SQL চালান।
3. Authentication → Providers-এ Email চালু রাখুন। Production ব্যবহারের আগে Email confirmation ও শক্তিশালী password policy কনফিগার করুন।
4. Authentication → Users থেকে প্রথম Owner ব্যবহারকারী তৈরি করুন। `handle_new_user` trigger স্বয়ংক্রিয়ভাবে তার জন্য নতুন Shop ও Owner profile তৈরি করবে।
5. `config.example.js` কপি করে `config.js` রাখুন। Supabase Project URL এবং anon/publishable key বসান। **Service Role Key বা database password কখনো `config.js`-এ দেবেন না।**
6. অ্যাপ পুনরায় Deploy করুন। লগইন স্ক্রিনে তৈরি করা Owner ইমেইল/পাসওয়ার্ড দিয়ে প্রবেশ করুন।

### কর্মচারী অ্যাকাউন্ট

এই প্রথম সংস্করণে কর্মচারী Invite/Staff UI নেই। Supabase Dashboard থেকে Auth user তৈরি করার পর SQL Editor-এ Owner-এর `org_id` নিয়ে কর্মচারীর profile-এ সেট করুন এবং `role` দিন `manager` অথবা `cashier`। উদাহরণ (UUID-গুলো নিজের Project-এর প্রকৃত মান দিয়ে বদলাবেন):

```sql
-- Owner-এর org_id খুঁজুন
select user_id, org_id, role from public.profiles;

-- নতুন কর্মচারীকে একই দোকানের সাথে যুক্ত করুন
update public.profiles
set org_id = 'OWNER_SHOP_UUID', role = 'cashier'
where user_id = 'STAFF_AUTH_USER_UUID';
```

Database RLS role অনুযায়ী ডেটা সীমাবদ্ধ করে। Owner/Manager পণ্য, কাস্টমার, ক্রয় ও আয়-ব্যয় পরিচালনা করতে পারেন; Cashier বিক্রয় এবং বাকি আদায়ের নির্দিষ্ট কার্যক্রম করতে পারেন। কর্মচারী ব্যবস্থাপনার UI পরবর্তী উন্নয়ন ধাপ।

## পুরোনো ডেটা স্থানান্তর

1. পুরোনো অ্যাপ খুলে Settings/Backup থেকে JSON Backup ডাউনলোড করুন।
2. নতুন অ্যাপের Settings → Backup Import থেকে JSON ফাইল নির্বাচন করুন।
3. Cloud Mode-এ ইমপোর্ট করলে আগে নিশ্চিত করুন নতুন Shop-এ কোনো ডেটা নেই। Import বিদ্যমান ডেটা মুছে না দিয়ে যোগ করে; একই ফাইল দ্বিতীয়বার ইমপোর্ট করলে ডুপ্লিকেট হতে পারে।
4. পুরোনো `sale`, `expense`, `income`, `purchase` ও `due_collection` লেনদেনগুলো নতুন উপযুক্ত টেবিলে রূপান্তরিত হয়। সমর্থিত নয় এমন পুরোনো লেনদেন `legacy_history`-এ সংরক্ষিত থাকে। ইমপোর্টের পর পণ্য, কাস্টমার, বিক্রয়, বাকি ও স্টক হাতে মিলিয়ে নিন।

## Netlify Deploy

- GitHub repository-র root-এ এই ফোল্ডারের সব ফাইল আপলোড করুন।
- Netlify → Add new project → Import an existing project → GitHub → repository নির্বাচন করুন।
- Build command ফাঁকা রাখুন; Publish directory `.`। `netlify.toml` এই সেটিং নির্ধারণ করে।
- Supabase Cloud Mode ব্যবহার করলে Deploy-এর আগে `config.js`-এ Project URL ও anon/publishable key বসিয়ে commit করুন। এই key browser-এ দৃশ্যমান হওয়াই স্বাভাবিক; নিরাপত্তা আসে Supabase RLS থেকে।

## নিরাপত্তা ও হিসাব সংক্রান্ত গুরুত্বপূর্ণ সীমা

- Supabase RLS tenant isolation এবং Owner/Manager/Cashier-ভিত্তিক server-side access policy দেয়। POS বিক্রয় ও স্টক কর্তন `complete_sale` PostgreSQL function-এ এক transaction হিসেবে হয়; stock lock/validation থাকে।
- বাকি আদায় `collect_customer_due` function-এ atomic ভাবে customer due কমায় এবং collection record তৈরি করে। বিক্রয়/আদায় audit log লেখা হয়। সব ধরনের data mutation-এর audit trail এখনো সম্পূর্ণ নয়।
- Local Mode-এ login/RLS নেই; browser storage-এ ডেটা থাকে। এটি শুধু পরীক্ষা বা একক-ডিভাইস ব্যবহারের জন্য।
- Cloud Mode-এ অফলাইন বিক্রয় queue/sync এখনো নেই; নেটওয়ার্ক না থাকলে cloud operation করা যাবে না।
- লাভের রিপোর্ট প্রাথমিক হিসাব: বিক্রয় + অন্যান্য আয় − বিক্রীত পণ্যের সংরক্ষিত ক্রয়মূল্য − রেকর্ডকৃত পরিচালন ব্যয়। VAT/Tax, মালিকের উত্তোলন, অবচয়, supplier payable, purchase returns, partial refunds এবং পূর্ণ double-entry accounting এখনো অন্তর্ভুক্ত নয়। কর/নিয়ন্ত্রক রিপোর্টের বিকল্প নয়।
- এই প্যাকেজ একটি কার্যকর MVP ভিত্তি। Production-এ বাস্তব হিসাব চালুর আগে Supabase RLS, Auth, backup/restore, legacy import এবং প্রতিটি business workflow আপনার বাস্তব ডেটা দিয়ে staging environment-এ পরীক্ষা করুন।

## ফোল্ডার কাঠামো

```text
index.html
config.js
config.example.js
src/app.js
src/styles.css
supabase/schema.sql
legacy/index-legacy.html
manifest.webmanifest
sw.js
netlify.toml
_headers
_redirects
icon-192.png
icon-512.png
```
