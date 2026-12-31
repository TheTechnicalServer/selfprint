# SelfPrint Print Agent (Windows)

Dukaan ke computer par naya order aate hi print nikalne ke liye hai.
**Note: ye agent abhi Windows par test nahi hua hai** — pehle ek test order
se check karo, phir roz chalao.

## Setup
1. Computer par Python install karo (python.org se, "Add to PATH" tick karo).
2. PDF seedha print karne ke liye SumatraPDF install karna behtar hai.
3. Command Prompt me ye set karo (apni asal values daalo):
   ```
   set SELFPRINT_SUPABASE_URL=https://xxxx.supabase.co
   set SELFPRINT_SUPABASE_KEY=service-role-key-yahan
   set SELFPRINT_SHOP_ID=selfprint-main
   ```
   ⚠️ Service key sirf dukaan ke PC par rakho — website/GitHub me kabhi mat daalo.
4. Chalao: `python selfprint_agent.py`

## Kaise kaam karta hai
- Har 10 second me naye order check karta hai.
- File download karke default printer par print bhejta hai (copies ke hisaab se).
- Print ke baad computer wali temp file turant delete ho jati hai.
- Order status "ready" ho jata hai. Customer ko print dekar dashboard me
  **Finish** dabao — server wali file bhi delete ho jayegi.
