# হুমায়ুন স্মার্ট শপ ম্যানেজমেন্ট

বাংলা-ভিত্তিক দোকান ব্যবস্থাপনা অ্যাপ: ড্যাশবোর্ড, POS/ক্যাশ মেমো, কাস্টমার বাকি, পণ্য ও স্টক, আয়-ব্যয় খাতা, CSV/JSON ব্যাকআপ, WhatsApp রিমাইন্ডার, PIN লক, ডার্ক মোড এবং PWA অফলাইন অ্যাপ-শেল।

## ফাইলসমূহ

- `index.html` — মূল অ্যাপ ও বিদ্যমান ব্যবসায়িক লজিক
- `manifest.json` — PWA ইনস্টল কনফিগারেশন
- `sw.js` — অ্যাপ শেল ক্যাশ ও অফলাইন fallback
- `icon-192.png`, `icon-512.png` — PWA আইকন
- `logo.png` — ডিফল্ট দোকান লোগো
- `netlify.toml`, `_headers` — Netlify publish ও নিরাপত্তা/ক্যাশ হেডার

## GitHub-এ প্রকাশ

1. GitHub repository খুলুন।
2. এই প্যাকেজের সব ফাইল ও ফোল্ডার repository-র root-এ upload করুন (শুধু `index.html` নয়)।
3. Commit changes করুন।
4. চাইলে Repository → Settings → Pages → Deploy from a branch → `main` → `/ (root)` নির্বাচন করে GitHub Pages চালু করুন।

## Netlify-এ প্রকাশ

1. Netlify-তে লগইন করে **Add new project → Import an existing project** নির্বাচন করুন।
2. GitHub account অনুমোদন করে এই repository নির্বাচন করুন।
3. Build command ফাঁকা রাখুন; Publish directory `.` দিন। `netlify.toml`-এও এই সেটিং আছে।
4. Deploy করুন। ভবিষ্যতে GitHub-এ commit করলে Netlify স্বয়ংক্রিয়ভাবে redeploy করবে।

## প্রথমবার ব্যবহারের আগে

- নতুন ব্রাউজার প্রোফাইলে অ্যাপটি খালি পণ্য/কাস্টমার/লেনদেন দিয়ে শুরু হবে; আগের ইনস্টলেশনের localStorage ডেটা থাকলে সেটি লোড হবে।
- প্রথমে দোকানের নাম, ঠিকানা, ফোন ও অন্যান্য সেটিংস যাচাই করুন।
- বাস্তব হিসাব এন্ট্রি করার আগে JSON ব্যাকআপ নিন এবং নিয়মিত ব্যাকআপ রাখুন। Browser data/cache মুছে গেলে localStorage-এ থাকা ডেটা হারাতে পারে।
- প্রথমবার অনলাইনে অ্যাপ খুলুন; এরপর একই origin-এ অ্যাপ-শেল অফলাইনে খুলতে পারবে। Google Fonts, Tailwind CDN ও Font Awesome CDN-এর জন্য প্রথম লোডে ইন্টারনেট প্রয়োজন।
- PIN লকটি একই ব্রাউজারে স্থানীয় গোপনীয়তা/স্ক্রিন-লক সুবিধা; এটি সার্ভার লগইন বা এনক্রিপ্টেড ডেটা স্টোরেজ নয়। HTTPS-এ ব্যবহার করুন।

## ডেটা ও নিরাপত্তা সতর্কতা

বর্তমান Google Apps Script sync একটি সম্পূর্ণ `appState` JSON পে-লোড পড়া/লেখা করে। মূল HTML-এ দেখানো পুরোনো নির্দেশনার মতো Web App-এ `Anyone` access চালু করলে লিংক পাওয়া অন্য ব্যক্তি ডেটা পড়তে বা overwrite করতে পারে। সংবেদনশীল বা বাস্তব আর্থিক ডেটা ব্যবহারের আগে এই endpoint-এ authentication/authorization, per-user access control, server-side validation এবং conflict/version control যোগ না করে public endpoint হিসেবে প্রকাশ করবেন না। Netlify-র static hosting নিজে থেকে এই ডেটা-API নিরাপত্তা দেয় না।

এই সংস্করণটি static-site deployment-এর জন্য প্রস্তুত; এতে Netlify-তে server/database তৈরি হয় না। ব্রাউজারের localStorage-ই লোকাল ডেটার মূল জায়গা। একাধিক ডিভাইসে নিরাপদ shared data, staff accounts, audit trail এবং automatic cloud backup-এর জন্য পরবর্তী ধাপে authenticated backend (যেমন Supabase/Postgres বা নিজস্ব API) যুক্ত করতে হবে।

## গুরুত্বপূর্ণ

এটি একটি client-side business app; আর্থিক রিপোর্ট ব্যবহারের আগে আপনার বাস্তব ডেটা দিয়ে বিক্রয়, বাকি আদায়, স্টক, খরচ ও ব্যাকআপ/রিস্টোর পরীক্ষা করুন।
