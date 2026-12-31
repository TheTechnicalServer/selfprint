# SelfPrint — QR Print Website

Customer dukaan ka QR scan karke phone se PDF/photo bhejta hai, print detail
chunta hai, UPI se paise deta hai. Dukaan dashboard par order dekhti hai,
print karti hai, aur **Finish dabate hi customer ki file auto-delete** ho jati hai.

## Pages
- `index.html` — SelfPrint kya hai (Hindi + English)
- `order.html` — customer order page (file upload, rate se total, UPI)
- `signup.html` — shopkeeper account (naam, dukaan, email, mobile, password, rate, UPI)
- `dashboard.html` — dukaan dashboard PRO (sidebar: overview, orders, date-wise payments, notifications, print program, settings; naam/mobile lock)
- Admin dashboard ek hi hai: https://thetechnicalserver.github.io/zdmin/ (sab dukaan info, orders, date-wise payment, bulk/selected notification, password reset)
- `reset.html` — password reset request form (admin ko milta hai)
- `track.html` — customer order status (tracking token se)
- `poster.html` — counter par lagane wala bada QR poster (print karo)
- `config.js` — **saari setting sirf is file me** (code shift karna ho to bas ye badlo)
- `supabase-setup.sql` — Supabase me ek baar chalana hai
- `agent/` — Windows print agent (untested on Windows)

## Demo mode vs asli mode
- `config.js` me Supabase khaali hai to **demo mode**: order sirf usi
  phone/computer ke localStorage me rehta hai, page par saaf likha aata hai.
- Asli chalane ke liye: Supabase project banao → `supabase-setup.sql` SQL
  Editor me chalao → Authentication me email sign-up on rakho (shopkeeper khud signup karega) →
  `config.js` me `supabaseUrl`, `supabaseAnonKey`, `upiId`, rates bhar do.

## Data delete rule
Finish = file turant delete. Safety: finished/cancelled 2 ghante baad,
baaki order 24 ghante baad auto-saaf (`selfprint_cleanup()` + pg_cron).
File ka public link kabhi nahi — private bucket + signed URL.


## PRO features (31 Dec 2026)
Sabke liye bilkul FREE, koi charge nahi. Admin dashboard left sidebar
section-wise, dukaan ko bulk/selected notification, date-wise payment
(aaj/7 din/1 month/custom), admin se temporary password reset (purana
password kabhi nahi dikhta, dukaan ko naya password set karne par hi
dashboard khulta hai), password eye icon har jagah, owner naam + mobile
lock, PDF page auto-count, page range, camera photo, ID card A4 layout,
payment screenshot popup, auto print program PRO (alag B&W/colour printer,
limit, sound alert, log, duplicate guard — Windows untested).
Admin banane ke liye dukaan signup ke baad SQL me is_admin=true karo.
Password reset ke liye Supabase Edge Function admin-reset-password deploy
karna hai (service key sirf wahi).
