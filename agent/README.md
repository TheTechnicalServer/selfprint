# SelfPrint Print Program

> **Sabse aasan tareeka (Python/CMD nahi chahiye):** Dukaan dashboard ke
> **Print Program** section se **⬇️ Print Program Download Karo** dabao.
> Ek hi `SelfPrint-Print.bat` file download hogi — email, dukaan ID sab
> auto bhara hoga, password wahi likhna hai jo dashboard me manga jayega.
> File par double-click karo, pehle **T** dabakar test print, phir Enter.
> Password badlo to program dobara download kar lo.
>
> Neeche wala Python program sirf advance users ke liye hai.

Dukaan ke computer par naya order aate hi apne aap print nikalne ke liye hai —
B&W aur Colour ke liye alag printer, double-side (duplex), copies, page range,
naye order par awaaz, aur galti se dobara print na nikle iski suraksha ke saath.

**Sabke liye bilkul FREE hai — koi charge nahi lagega.**

⚠️ **Note: ye program abhi Windows par test nahi hua hai** — pehle `--check`
aur ek test print karke dekho, phir auto print chalao. Test print sahi nikle
tabhi dukaan par bharosa karo.

## Kya-kya chahiye

- Windows computer, internet, aur printer (B&W / Colour alag-alag ho sakte hain)
- **Python** (free) — python.org se
- **SumatraPDF** (free) — sumatrapdfreader.org se. Alag printer, double-side
  aur page range ke liye yehi kaam aata hai, isliye install karna behtar hai.
  Na ho to program default printer par print bhej dega, lekin double-side /
  page range / alag printer set nahi hoga aur warning dikhegi.
- SelfPrint website par dukaan ka account (email + password)

## Step-by-step setup

### 1. Python install karo
python.org se download karo, install karte time **"Add Python to PATH"** par
tick jarur lagao.

### 2. SumatraPDF install karo
sumatrapdfreader.org se download karke install karo. Kuch aur setting nahi
chahiye — program use apne aap dhundh lega. Agar program use na dhundh paye
to config me `sumatra_path` me uska pura path likh do, jaise
`"C:\\Program Files\\SumatraPDF\\SumatraPDF.exe"`.

### 3. Program download karo
Dashboard me "Print program download karo" button se ye filein ek folder me rakho:

- `selfprint_agent.py` — asal program
- `agent_config.example.json` — setting ka sample
- `start_selfprint.bat` — computer on hote hi apne aap chalane ke liye

### 4. Setting bharo (agent_config.json)
`agent_config.example.json` ki copy bana kar naam **`agent_config.json`** rakho
aur apni dukaan ki setting bharo. Neeche **XYZ dukaan** ka sample hai — sab
badal kar apna likho:

```json
{
  "email": "xyz-dukaan@example.com",
  "password": "yahan-apna-dukaan-password-likho",
  "shop_id": "",
  "bw_printer": "HP LaserJet M1005",
  "colour_printer": "Epson L3250 Series",
  "max_pages": 50,
  "max_copies": 5,
  "max_amount": 500,
  "poll_seconds": 10,
  "sound_alert": true,
  "auto_print": true,
  "print_only_paid": false,
  "sumatra_path": ""
}
```

Har setting ka matlab:

| Setting | Matlab |
|---|---|
| `email` / `password` | Wahi jo website par dukaan account banate time diya tha |
| `shop_id` | Khaali chhodo — login wali dukaan apne aap mil jayegi |
| `bw_printer` | B&W order kis printer par jaye. Khaali = Windows default printer |
| `colour_printer` | Colour order kis printer par jaye. Khaali = default printer |
| `max_pages` | Isse zyada page wala order auto print **nahi** hoga |
| `max_copies` | Isse zyada copy wala order auto print nahi hoga |
| `max_amount` | Isse zyada rupaye wala order auto print nahi hoga (`0` = koi limit nahi) |
| `poll_seconds` | Kitne second me naye order check kare (10 theek hai) |
| `sound_alert` | `true` = naya order aane par awaaz; `false` = awaaz band |
| `auto_print` | `false` = print nahi niklega, sirf awaaz/log hoga (dashboard se khud print karo) |
| `print_only_paid` | `true` = sirf Paid/Cash order auto print honge; baaki dashboard ke liye rukenge |
| `sumatra_path` | Khaali chhodo; SumatraPDF na mile tabhi pura path likho |

- Printer ka naam **bilkul waisa** likho jaisa Windows me dikhta hai
  (Settings → Bluetooth & devices → Printers & scanners). Naam galat ho to
  `--check` me warning dikhegi aur printer list bhi.
- Limit se bada order auto print nahi hoga — woh dashboard me dikhega,
  dukaan wala khud dekhega. Galti se 500 page nikalne ka dar nahi.
- Customer note me `page 2-5` jaisa likha ho to sirf wahi page print karne
  ki koshish hogi (SumatraPDF ke saath).
- Order double-side (sides = double) ho to duplex print hoga
  (SumatraPDF ke saath; printer me duplex hona chahiye).

### 5. Pehle jaanch karo (print nahi hoga)
Command Prompt me us folder me jaakar chalao:

```
python selfprint_agent.py --check
```

Ye config, login aur printer check karega — kuch print nahi hoga.
Sab OK dikhe tab aage badho.

### 6. Test print karo
```
python selfprint_agent.py --test
python selfprint_agent.py --test colour
```
Pehla B&W printer par, dusra Colour printer par test page bhejega.
Dono printer se page sahi nikle to set hai.

### 7. Auto print chalao
```
python selfprint_agent.py
```
Ye khidki khuli rakho. Naya order aate hi awaaz hogi aur print niklega.
Band karne ke liye `Ctrl+C` dabao.

### 8. Computer on hote hi apne aap chalao (auto-start)
1. `start_selfprint.bat` par right-click karke shortcut banao
   ("Create shortcut" / "Send to → Desktop").
2. Keyboard par **Windows + R** dabao, `shell:startup` likh kar Enter dabao —
   Startup folder khul jayega.
3. Shortcut ko us folder me daal do.
4. Ab har baar computer on hone par SelfPrint apne aap chalega. Program
   beech me band ho jaye to ye file use 10 second me dobara chala degi.
   Poori tarah band karna ho to khidki band kar do aur shortcut Startup
   folder se hata do.

## Kaise kaam karta hai

- Dukaan ke email/password se login karke har kuch second me naye order
  check karta hai. Login sirf apni dukaan ke order dikhata hai.
- Naya order aate hi awaaz hoti hai (band kar sakte ho) aur file download
  karke sahi printer par print bhejta hai — B&W/Colour, copies, double-side
  aur page range ke hisaab se.
- **Dobara print kabhi nahi:** print hue order ki list `printed_orders.json`
  me rehti hai. Computer/program restart ho jaye ya status update fail ho
  jaye, tab bhi wahi order dobara auto print nahi hoga.
- Print ke baad computer wali temp file turant delete ho jati hai —
  customer ki file PC par nahi rukti.
- Order status "Ready" ho jata hai. Customer ko print dekar dashboard me
  **Finish** dabao — server wali print file aur payment screenshot bhi
  delete ho jayega.
- `print_only_paid` on ho to bina payment wala order print nahi hoga;
  Paid/Cash hote hi print ho jayega.
- Internet band ho jaye ya login fail ho to program band nahi hota —
  thodi der ruk-ruk kar dobara try karta rehta hai.
- Har order ka record `selfprint_agent.log` me rehta hai (date-time, order
  number ke pehle 8 akshar, amount, status). Customer ki file ka naam ya
  content log me nahi likha jata, password bhi kabhi nahi.

## Suraksha — jarur padho

- ⚠️ `agent_config.json` me dukaan ka **password** hai — ye file **kisi ko
  mat do**, WhatsApp/email par mat bhejo, GitHub/website par mat daalo.
- Password sirf is file me rakho; program ke code me kabhi mat likho.
- Computer koi aur use karta ho to folder aisi jagah rakho jahan sabki
  pahunch na ho.
- Payment screenshot dashboard me popup me dikhta hai — dekh kar
  **"Payment mil gaya"** dabane se Paid lag jata hai.

## Kuch gadbad ho to

- **Print nahi nikla:** pehle `--check` chalao, phir `--test`. Printer on
  hai, kagaz hai, naam config me sahi hai — ye dekho. Order dashboard se
  manual print kar sakte ho.
- **Galat printer par gaya:** `bw_printer` / `colour_printer` ke naam
  `--check` wali list se mila kar bilkul waisa likho; SumatraPDF install karo.
- **Double-side nahi hua:** SumatraPDF install karo aur printer me duplex
  hai ya nahi dekho — kuch printer me double-side haath se palatna padta hai.
- **Wahi order dobara chahiye:** auto print dobara nahi niklega (suraksha
  ke liye). Dashboard se file dekh kar manual print karo.
- **Login fail:** email/password wahi hai jo website par hai? Internet chal
  raha hai? `--check` se jaanch lo.

Phir se yaad dilayein: **sab FREE hai, koi charge nahi**, aur program
**Windows par untested hai — pehle test print karo.**
