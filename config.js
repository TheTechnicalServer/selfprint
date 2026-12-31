// ============================================================
// SelfPrint — saari setting sirf is file me hai.
// Code dusre GitHub/domain par shift karna ho to bas ye file badlo.
//
// Supabase jodna ho to neeche URL + ANON KEY bhar do
// (supabase-setup.sql pehle Supabase SQL Editor me chalana hai).
// Khaali chhoda to website DEMO MODE me chalegi (localStorage).
// ============================================================
window.SELFPRINT_CONFIG = {
  shopName: "SelfPrint Dukaan",
  shopId: "selfprint-main",          // Supabase shops table ki id
  rateBw: 5,                          // B&W ek page ka rate (₹)
  rateColour: 10,                     // Colour ek page ka rate (₹)
  upiId: "",                          // dukaan wala apna UPI ID yahan / dashboard settings me set kare
  supabaseUrl: "https://dnikunyxpqeyncbbucjh.supabase.co",                    // jaise https://xxxx.supabase.co
  supabaseAnonKey: "sb_publishable_bffwGSmDKUEHYGDk6cuH9A_dFla1R0G",                // publishable / anon key
  storageBucket: "print-files",
  maxFiles: 10,
  maxFileMb: 20
};
