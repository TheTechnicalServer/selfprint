# SelfPrint Auto Print Program (Windows)

Dukaan ke computer par naya order aate hi apne aap print nikalne ke liye hai.
**Sabke liye bilkul FREE hai — koi charge nahi lagega.**

⚠️ **Note: ye program abhi Windows par test nahi hua hai** — pehle ek test
print karke dekho, phir auto print chalao.

## Step-by-step setup

1. **Python install karo** — python.org se download karo, install karte time
   **"Add Python to PATH"** par tick jarur lagao.
2. **PDF print ke liye SumatraPDF** install karna behtar hai (sumatrapdfreader.org),
   aur use PDF ki default app bana do. Printer ko Windows me **default printer** set karo.
3. **Program download karo** — dashboard me "Print program download karo" button se
   `selfprint_agent.py` download karke ek folder me rakho.
4. **Setting bharo** — usi folder me `agent_config.json` naam ki file banao
   (example file `agent_config.example.json` dekh lo) aur apni dukaan ka
   **email aur password** bharo — wahi jo website par dukaan account banate
   time diya tha:
   ```json
   {
     "email": "dukaan-ka-email@example.com",
     "password": "dukaan-ka-password",
     "shop_id": "",
     "max_pages": 50,
     "max_copies": 5
   }
   ```
   - `shop_id` khaali chhodo, login wali dukaan apne aap mil jayegi.
   - `max_pages` / `max_copies` se bada order auto print **nahi** hoga —
     woh dashboard me dikhega, dukaan wala khud dekhega. Galti se 500 page
     nikalne ka dar nahi.
   - ⚠️ Password sirf is file me rakho — kisi ko bhejo mat, GitHub/website
     par mat daalo.
5. **Pehle test print karo** — Command Prompt me us folder me jaakar chalao:
   ```
   python selfprint_agent.py --test
   ```
   Printer se test page nikle to set hai.
6. **Auto print chalao:**
   ```
   python selfprint_agent.py
   ```
   Ye khidki khuli rakho. Naya order aate hi print niklega.
   Band karne ke liye `Ctrl+C` dabao.

## Kaise kaam karta hai
- Dukaan ke email/password se login karke har 10 second me naye order check karta hai.
- Order aate hi file download karke default printer par print bhejta hai (copies ke hisaab se).
- Print ke baad computer wali temp file turant delete ho jati hai.
- Order status "Ready" ho jata hai. Customer ko print dekar dashboard me
  **Finish** dabao — server wali print file aur payment screenshot bhi delete ho jayega.
- Payment screenshot dashboard me popup me dikhta hai — dekh kar
  **"Payment mil gaya"** dabane se Paid lag jata hai.
