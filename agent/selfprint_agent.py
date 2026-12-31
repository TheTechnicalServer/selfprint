#!/usr/bin/env python3
"""
SelfPrint PRO print agent — dukaan ke Windows PC par chalega.
Dukaan ke email/password se login karke naye order dekhta hai,
order aate hi auto print bhejta hai (B&W / Colour alag printer,
duplex, copies, page range), temp file turant delete karta hai,
aur order status 'ready' kar deta hai.

Sabke liye bilkul FREE hai — koi charge nahi lagega.
Setup: agent/README.md padho. Setting agent_config.json me do
(example: agent_config.example.json). Password code me kabhi
hardcode mat karo, aur config file kisi ko mat bhejo.
NOTE: ye agent Windows par test nahi hua hai — pehle
  python selfprint_agent.py --check   (bina print kiye jaanch)
  python selfprint_agent.py --test    (test print)
karke dekho, phir auto chalao.
"""
import os, sys, re, time, json, shutil, tempfile, subprocess
import urllib.request, urllib.error, urllib.parse
from datetime import datetime

HERE = os.path.dirname(os.path.abspath(__file__))
LOG_PATH = os.path.join(HERE, "selfprint_agent.log")
PRINTED_PATH = os.path.join(HERE, "printed_orders.json")
BUCKET = "print-files"
IS_WINDOWS = sys.platform.startswith("win")


# ---------------------------------------------------------------- config
def _as_bool(v, default=True):
    if isinstance(v, bool):
        return v
    if v is None:
        return default
    return str(v).strip().lower() in ("1", "true", "yes", "on", "haan")


def _as_int(v, default):
    try:
        return int(v)
    except (TypeError, ValueError):
        return default


def load_config():
    cfg = {}
    path = os.path.join(HERE, "agent_config.json")
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            cfg = json.load(f)
    # Environment setting config file se upar rahegi
    env = {
        "supabase_url": "SELFPRINT_SUPABASE_URL",
        "anon_key": "SELFPRINT_SUPABASE_ANON_KEY",
        "email": "SELFPRINT_EMAIL",
        "password": "SELFPRINT_PASSWORD",
        "shop_id": "SELFPRINT_SHOP_ID",
    }
    for key, var in env.items():
        if os.environ.get(var):
            cfg[key] = os.environ[var]
    cfg.setdefault("supabase_url", "https://dnikunyxpqeyncbbucjh.supabase.co")
    cfg.setdefault("anon_key", "sb_publishable_bffwGSmDKUEHYGDk6cuH9A_dFla1R0G")  # public key, website wali hi
    cfg.setdefault("email", "")
    cfg.setdefault("password", "")          # sirf config/env me, code me kabhi nahi
    cfg.setdefault("shop_id", "")           # khaali = login wali dukaan apne aap
    cfg.setdefault("bw_printer", "")        # khaali = Windows default printer
    cfg.setdefault("colour_printer", "")    # khaali = Windows default printer
    cfg.setdefault("max_pages", 50)         # isse bada order auto print nahi hoga
    cfg.setdefault("max_copies", 5)
    cfg.setdefault("max_amount", 500)       # rupaye; 0 = koi limit nahi
    cfg.setdefault("poll_seconds", 10)
    cfg.setdefault("sound_alert", True)     # naya order aane par awaaz
    cfg.setdefault("auto_print", True)      # band ho to sirf alert/log, print nahi
    cfg.setdefault("print_only_paid", False)  # true = sirf paid/cash order print
    cfg.setdefault("sumatra_path", "")      # khaali = apne aap dhundho
    cfg["max_pages"] = _as_int(cfg["max_pages"], 50)
    cfg["max_copies"] = _as_int(cfg["max_copies"], 5)
    cfg["max_amount"] = _as_int(cfg["max_amount"], 500)
    cfg["poll_seconds"] = max(3, _as_int(cfg["poll_seconds"], 10))
    cfg["sound_alert"] = _as_bool(cfg["sound_alert"], True)
    cfg["auto_print"] = _as_bool(cfg["auto_print"], True)
    cfg["print_only_paid"] = _as_bool(cfg["print_only_paid"], False)
    cfg["supabase_url"] = str(cfg["supabase_url"]).rstrip("/")
    return cfg


CFG = load_config()


# ---------------------------------------------------------------- log
def log(msg):
    """Screen + selfprint_agent.log dono me. Password/customer file
    ka naam ya content yahan kabhi mat bhejo."""
    line = f"[{datetime.now():%Y-%m-%d %H:%M:%S}] {msg}"
    print(line, flush=True)
    try:
        with open(LOG_PATH, "a", encoding="utf-8") as f:
            f.write(line + "\n")
    except OSError:
        pass  # log file na bane to bhi print rukna nahi chahiye


def short_id(order_id):
    return str(order_id)[:8]


# ------------------------------------------------- duplicate print guard
def load_printed():
    try:
        with open(PRINTED_PATH, encoding="utf-8") as f:
            return set(json.load(f).get("printed", []))
    except (OSError, ValueError):
        return set()


PRINTED = load_printed()


def mark_printed(order_id):
    """Print bhejne se PEHLE likh do — program beech me band ho jaye
    ya status update fail ho jaye, tab bhi dobara print nahi niklega."""
    PRINTED.add(str(order_id))
    ids = sorted(PRINTED)[-5000:]  # file bina wajah badi na ho
    tmp = PRINTED_PATH + ".tmp"
    try:
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump({"printed": ids}, f)
        os.replace(tmp, PRINTED_PATH)
    except OSError as e:
        log(f"WARNING: printed_orders.json likh nahi paye ({e}) — duplicate guard kamzor hai.")


# ---------------------------------------------------------------- sound
def sound_alert():
    if not CFG["sound_alert"]:
        return
    try:
        if IS_WINDOWS:
            import winsound
            winsound.MessageBeep(winsound.MB_ICONEXCLAMATION)
            time.sleep(0.3)
            winsound.Beep(1200, 250)
        else:
            sys.stdout.write("\a")
            sys.stdout.flush()
    except Exception:
        pass  # awaaz na baje to bhi kaam nahi rukna chahiye


# ------------------------------------------------------------- Supabase
TOKEN = None
REFRESH_TOKEN = None
TOKEN_EXPIRY = 0


def request(path, method="GET", body=None, raw=False, auth=True):
    headers = {"apikey": CFG["anon_key"], "Content-Type": "application/json",
               "Prefer": "return=minimal"}
    if auth and TOKEN:
        headers["Authorization"] = "Bearer " + TOKEN
    req = urllib.request.Request(
        CFG["supabase_url"] + path, method=method,
        data=json.dumps(body).encode() if body is not None else None,
        headers=headers)
    with urllib.request.urlopen(req, timeout=60) as r:
        data = r.read()
        return data if raw else (json.loads(data) if data else None)


def _save_token(d):
    global TOKEN, REFRESH_TOKEN, TOKEN_EXPIRY
    TOKEN = d["access_token"]
    REFRESH_TOKEN = d.get("refresh_token") or REFRESH_TOKEN
    TOKEN_EXPIRY = time.time() + int(d.get("expires_in") or 3600) - 120


def login():
    """Dukaan ke email/password se login — password sirf config/env me."""
    d = request("/auth/v1/token?grant_type=password", "POST",
                {"email": CFG["email"], "password": CFG["password"]}, auth=False)
    _save_token(d)
    log(f"Login ho gaya: {CFG['email']}")


def refresh_or_login():
    if REFRESH_TOKEN:
        try:
            d = request("/auth/v1/token?grant_type=refresh_token", "POST",
                        {"refresh_token": REFRESH_TOKEN}, auth=False)
            _save_token(d)
            return
        except Exception:
            pass  # refresh fail — password se dobara login
    login()


def api(path, method="GET", body=None, raw=False):
    # Token khatm hone wala ho ya 401 aaye to refresh/login karke retry
    if not TOKEN or time.time() >= TOKEN_EXPIRY:
        refresh_or_login()
    try:
        return request(path, method, body, raw)
    except urllib.error.HTTPError as e:
        if e.code == 401:
            refresh_or_login()
            return request(path, method, body, raw)
        raise


def my_shop_id():
    if CFG["shop_id"]:
        return CFG["shop_id"]
    shops = api("/rest/v1/shops?select=id,shop_name&limit=1")
    if not shops:
        raise RuntimeError("Is account ki dukaan nahi mili — pehle website par dukaan account banao.")
    log(f"Dukaan: {shops[0].get('shop_name', '')}")
    return shops[0]["id"]


def set_status(order_id, status):
    """Status update — 3 baar try. Fail ho to bhi duplicate guard
    (printed_orders.json) dobara print rokega."""
    for attempt in range(3):
        try:
            api(f"/rest/v1/orders?id=eq.{order_id}", "PATCH", {"status": status})
            return True
        except Exception as e:
            if attempt == 2:
                log(f"Order {short_id(order_id)}: status '{status}' update fail ({e}). "
                    "Dashboard me khud badal do; print dobara nahi niklega.")
                return False
            time.sleep(2 * (attempt + 1))
    return False


# -------------------------------------------------------------- printer
def find_sumatra():
    """SumatraPDF dhundho: config path, PATH, phir aam install jagah."""
    candidates = []
    if CFG.get("sumatra_path"):
        candidates.append(CFG["sumatra_path"])
    found = shutil.which("SumatraPDF") or shutil.which("SumatraPDF.exe")
    if found:
        candidates.append(found)
    if IS_WINDOWS:
        for base in (os.environ.get("ProgramFiles", r"C:\Program Files"),
                     os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)"),
                     os.path.join(os.environ.get("LOCALAPPDATA", ""), "")):
            if base:
                candidates.append(os.path.join(base, "SumatraPDF", "SumatraPDF.exe"))
    for c in candidates:
        if c and os.path.isfile(c):
            return c
    return None


def list_printers():
    """pywin32 ho to printer naam list karo, warna None."""
    if not IS_WINDOWS:
        return None
    try:
        import win32print
    except ImportError:
        return None
    try:
        flags = win32print.PRINTER_ENUM_LOCAL | win32print.PRINTER_ENUM_CONNECTIONS
        return [p[2] for p in win32print.EnumPrinters(flags)]
    except Exception:
        return None


def parse_page_range(note):
    """Note me 'page 2-5' / 'pages 2, 4-6' / 'page 5' ho to Sumatra
    format ('2-5') banao, warna None."""
    if not note:
        return None
    m = re.search(r"(?:pages?|pg|पेज)\s*[:\-]?\s*([\d,\s\-–]+)", str(note), re.IGNORECASE)
    if not m:
        return None
    parts = []
    for piece in m.group(1).split(","):
        piece = piece.strip().replace("–", "-").replace(" ", "")
        if re.fullmatch(r"\d+(-\d+)?", piece):
            parts.append(piece)
    return ",".join(parts) if parts else None


def sumatra_settings(order):
    """-print-settings ki comma list: page range, duplex, copies,
    colour/monochrome, paper size."""
    parts = []
    page_range = parse_page_range(order.get("note"))
    if page_range:
        parts.append(page_range)
    parts.append("duplexlong" if str(order.get("sides", "")).lower() == "double" else "simplex")
    copies = max(1, _as_int(order.get("copies"), 1))
    if copies > 1:
        parts.append(f"{copies}x")
    parts.append("color" if str(order.get("colour", "")).lower() == "colour" else "monochrome")
    paper = str(order.get("paper_size") or "").strip().upper()
    if paper in ("A3", "A4", "A5", "LETTER", "LEGAL", "TABLOID", "STATEMENT"):
        parts.append("paper=" + paper.title() if paper in ("LETTER", "LEGAL") else "paper=" + paper)
    return ",".join(parts)


def printer_for(order):
    if str(order.get("colour", "")).lower() == "colour":
        return (CFG.get("colour_printer") or "").strip()
    return (CFG.get("bw_printer") or "").strip()


def _print_via_startfile(local_path, copies, printer):
    """Sumatra na ho to Windows default-app print. Alag printer chahiye
    to pywin32 se default badal kar print karke wapas kar do."""
    if not IS_WINDOWS:
        for _ in range(max(1, copies)):
            subprocess.run(["lp", local_path], check=False)
        return
    restore = None
    if printer:
        try:
            import win32print
            restore = win32print.GetDefaultPrinter()
            if restore != printer:
                win32print.SetDefaultPrinter(printer)
            else:
                restore = None
        except ImportError:
            log("WARNING: pywin32 nahi hai aur SumatraPDF bhi nahi mila — "
                f"'{printer}' ki jagah default printer par print jayega. "
                "SumatraPDF install karo (README dekho).")
        except Exception as e:
            log(f"WARNING: printer '{printer}' set nahi hua ({e}) — default printer use hoga.")
            restore = None
    try:
        for _ in range(max(1, copies)):
            os.startfile(local_path, "print")  # noqa: S606 - dukaan PC, apni file
            time.sleep(3)
    finally:
        if restore:
            time.sleep(2)
            try:
                import win32print
                win32print.SetDefaultPrinter(restore)
            except Exception:
                pass


def print_file(local_path, order):
    """Ek file print karo. PDF + SumatraPDF ho to printer/duplex/
    copies/page-range sab set hoga; warna startfile fallback."""
    printer = printer_for(order)
    copies = max(1, _as_int(order.get("copies"), 1))
    is_pdf = local_path.lower().endswith((".pdf", ".xps"))
    sumatra = find_sumatra() if (IS_WINDOWS and is_pdf) else None
    if sumatra:
        cmd = [sumatra, "-silent"]
        cmd += ["-print-to", printer] if printer else ["-print-to-default"]
        cmd += ["-print-settings", sumatra_settings(order), local_path]
        result = subprocess.run(cmd, timeout=300)
        if result.returncode != 0:
            raise RuntimeError(
                f"SumatraPDF print fail (code {result.returncode}) — "
                "printer naam/config check karo, dashboard se manual print karo.")
        return
    if IS_WINDOWS and is_pdf:
        log("WARNING: SumatraPDF nahi mila — duplex/page-range set nahi hoga, "
            "default app se print jayega. SumatraPDF install karna behtar hai.")
    _print_via_startfile(local_path, copies, printer)


# ---------------------------------------------------------------- order
NOTIFIED = set()  # jin order par alert/log ek baar ho gaya (baar-baar awaaz nahi)


def handle(order):
    """True = print ho gaya / hamesha ke liye chhoda; False = baad me
    phir dekho (jaise payment paid hone ka intezaar)."""
    oid = str(order["id"])
    sid = short_id(oid)
    pages = _as_int(order.get("pages"), 1) or 1
    copies = _as_int(order.get("copies"), 1) or 1
    amount = order.get("amount")
    colour = str(order.get("colour") or "bw")
    payment = str(order.get("payment_status") or "").lower()
    first_time = oid not in NOTIFIED

    if oid in PRINTED:
        # Pehle print ho chuka, status peeche reh gaya hoga
        if first_time:
            log(f"Order {sid}: pehle print ho chuka hai, dobara nahi nikala. Status ready kar rahe hain.")
            NOTIFIED.add(oid)
        set_status(oid, "ready")
        return True

    if first_time:
        sound_alert()
        log(f"Naya order {sid}: {colour}, {pages} page, {copies} copy, "
            f"amount Rs.{amount}, payment {payment or 'pending'}")
        NOTIFIED.add(oid)

    if not CFG["auto_print"]:
        if first_time:
            log(f"Order {sid}: auto_print band hai — dashboard se khud print karo.")
        return False

    if CFG["print_only_paid"] and payment not in ("paid", "cash"):
        if first_time:
            log(f"Order {sid}: payment '{payment or 'pending'}' hai, print_only_paid on hai — "
                "paid/cash hone par print hoga, warna dashboard me dekho.")
        return False

    if pages > CFG["max_pages"] or copies > CFG["max_copies"] or (
            CFG["max_amount"] > 0 and isinstance(amount, (int, float))
            and amount > CFG["max_amount"]):
        if first_time:
            log(f"Order {sid}: limit se bada hai ({pages} page, {copies} copy, Rs.{amount}) — "
                "auto print nahi kiya, dashboard me dekho.")
        return False

    if not order.get("file_paths"):
        if first_time:
            log(f"Order {sid}: file nahi mili — dashboard me dekho.")
        return False

    # Pehle saari file download, phir guard likho, phir print —
    # download fail ho to order dobara try ho sakega.
    temps = []
    try:
        for path in order["file_paths"]:
            suffix = os.path.splitext(path)[1] or ".pdf"
            fd, local = tempfile.mkstemp(prefix="selfprint_", suffix=suffix)
            temps.append(local)
            with os.fdopen(fd, "wb") as f:
                f.write(api("/storage/v1/object/" + BUCKET + "/" +
                            urllib.parse.quote(path, safe="/"), raw=True))
        set_status(oid, "printing")
        mark_printed(oid)  # print se pehle guard — duplicate kabhi nahi
        for local in temps:
            print_file(local, order)
    except Exception as e:
        log(f"Order {sid}: print me galti — {e} Dashboard se manual print karo.")
        if oid in PRINTED:
            set_status(oid, "ready")  # aadha print bhi dobara auto nahi niklega
        return True
    finally:
        # Print ke baad temp copy hamesha delete — customer data PC par nahi rukta
        for local in temps:
            try:
                os.remove(local)
            except OSError:
                pass

    set_status(oid, "ready")
    log(f"Order {sid}: print bhej diya, amount Rs.{amount}, status ready. "
        "Customer ko dekar dashboard me Finish dabao — file server se delete ho jayega.")
    return True


# ------------------------------------------------------------ test/check
def _test_pdf_bytes():
    """Chhota sa ek-page PDF (bina kisi library ke) test print ke liye."""
    text = "SelfPrint test print - agar ye page nikla to printer set hai."
    stream = f"BT /F1 16 Tf 60 780 Td ({text}) Tj ET".encode()
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] "
        b"/Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
        b"<< /Length " + str(len(stream)).encode() + b" >>\nstream\n" + stream + b"\nendstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    out = bytearray(b"%PDF-1.4\n")
    offsets = []
    for i, obj in enumerate(objects, 1):
        offsets.append(len(out))
        out += f"{i} 0 obj\n".encode() + obj + b"\nendobj\n"
    xref = len(out)
    out += f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode()
    for off in offsets:
        out += f"{off:010d} 00000 n \n".encode()
    out += (f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\n"
            f"startxref\n{xref}\n%%EOF\n").encode()
    return bytes(out)


def test_print(colour="bw"):
    order = {"colour": colour, "copies": 1, "sides": "single",
             "paper_size": "A4", "note": ""}
    fd, local = tempfile.mkstemp(prefix="selfprint_test_", suffix=".pdf")
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(_test_pdf_bytes())
        print_file(local, order)
        log(f"Test print bhej diya ({colour} printer: {printer_for(order) or 'default'}) — "
            "printer se page nikla kya, dekho.")
    finally:
        try:
            os.remove(local)
        except OSError:
            pass


def check():
    """Config/login/printer jaanch — kuch print nahi hota."""
    ok = True
    print("=== SelfPrint check (print nahi hoga) ===")
    print("Config file:", os.path.join(HERE, "agent_config.json"),
          "(hai)" if os.path.exists(os.path.join(HERE, "agent_config.json")) else "(NAHI hai — example se banao)")
    print("Email:", CFG["email"] or "(khaali — config me bharo)")
    print("Password:", "(bhara hai)" if CFG["password"] else "(khaali — config me bharo)")
    if not CFG["email"] or not CFG["password"]:
        ok = False
    print(f"Limit: max_pages={CFG['max_pages']}, max_copies={CFG['max_copies']}, "
          f"max_amount=Rs.{CFG['max_amount'] or 'koi limit nahi'}, poll={CFG['poll_seconds']}s")
    print(f"auto_print={CFG['auto_print']}, sound_alert={CFG['sound_alert']}, "
          f"print_only_paid={CFG['print_only_paid']}")
    print("B&W printer:", CFG["bw_printer"] or "(default)")
    print("Colour printer:", CFG["colour_printer"] or "(default)")
    sumatra = find_sumatra()
    print("SumatraPDF:", sumatra or "NAHI mila — duplex/alag printer ke liye install karo (sumatrapdfreader.org)")
    printers = list_printers()
    if printers is not None:
        print("Windows printer list:")
        for p in printers:
            print("  -", p)
        for name, wanted in (("bw_printer", CFG["bw_printer"]),
                             ("colour_printer", CFG["colour_printer"])):
            if wanted and wanted not in printers:
                print(f"  WARNING: {name} '{wanted}' list me nahi hai — naam bilkul waisa likho jaisa upar hai.")
                ok = False
    elif IS_WINDOWS:
        print("Printer list: pywin32 nahi hai, list nahi dikha sakte "
              "(SumatraPDF ho to alag printer phir bhi chalega).")
    if CFG["email"] and CFG["password"]:
        try:
            login()
            shop_id = my_shop_id()
            print("Login + dukaan: OK (shop_id", short_id(shop_id) + "…)")
        except Exception as e:
            print("Login FAIL:", e)
            ok = False
    print("=== Check", "PASS — ab --test se test print karo ===" if ok
          else "me kuch gadbad hai — upar dekho ===")
    return 0 if ok else 1


# ----------------------------------------------------------------- main
def main():
    args = sys.argv[1:]
    if "--check" in args:
        return check()
    if "--test" in args:
        colour = "colour" if any(a in ("colour", "color") for a in args) else "bw"
        test_print(colour)
        return 0
    if not CFG.get("email") or not CFG.get("password"):
        print("agent_config.json me apna dukaan wala email aur password bharo. README padho.")
        return 1
    log("SelfPrint PRO auto print chal raha hai… band karne ke liye Ctrl+C")
    log(f"auto_print={CFG['auto_print']}, print_only_paid={CFG['print_only_paid']}, "
        f"limit {CFG['max_pages']} page / {CFG['max_copies']} copy / "
        f"Rs.{CFG['max_amount'] or 'no-limit'}")
    shop_id = None
    failures = 0
    while True:
        try:
            if not shop_id:
                refresh_or_login()
                shop_id = my_shop_id()
            orders = api(f"/rest/v1/orders?shop_id=eq.{shop_id}"
                         "&status=eq.new&order=created_at.asc")
            for o in orders or []:
                handle(o)
            failures = 0
            time.sleep(CFG["poll_seconds"])
        except KeyboardInterrupt:
            log("Band kiya gaya (Ctrl+C).")
            return 0
        except Exception as e:
            # Network/login fail — program band nahi hoga, backoff ke
            # saath dobara try karega (10s, 20s, 40s … zyada se zyada 5 min)
            failures += 1
            wait = min(300, CFG["poll_seconds"] * (2 ** min(failures - 1, 5)))
            log(f"Galti: {e} — {wait} second baad dobara try karenge.")
            try:
                time.sleep(wait)
            except KeyboardInterrupt:
                log("Band kiya gaya (Ctrl+C).")
                return 0


if __name__ == "__main__":
    sys.exit(main())
