#!/usr/bin/env python3
"""
SelfPrint Windows print agent — dukaan ke PC par chalega.
Dukaan ke email/password se login karke naye order dekhta hai,
order aate hi auto print bhejta hai, temp file turant delete
karta hai, aur order status 'ready' kar deta hai.

Sabke liye bilkul FREE hai — koi charge nahi lagega.
Setup: agent/README.md padho. Setting agent_config.json me ya
environment me do. Password code me kabhi hardcode mat karo.
NOTE: ye agent Windows par test nahi hua hai — pehle test print
karke dekho (python selfprint_agent.py --test), phir auto chalao.
"""
import os, sys, time, json, tempfile, urllib.request, urllib.error

HERE = os.path.dirname(os.path.abspath(__file__))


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
    cfg.setdefault("shop_id", "")          # khaali = login wali dukaan apne aap
    cfg.setdefault("max_pages", 50)        # isse bada order auto print nahi hoga
    cfg.setdefault("max_copies", 5)
    cfg.setdefault("poll_seconds", 10)
    return cfg


CFG = load_config()
BUCKET = "print-files"
TOKEN = None
TOKEN_TIME = 0


def request(path, method="GET", body=None, raw=False):
    headers = {"apikey": CFG["anon_key"], "Content-Type": "application/json"}
    if TOKEN:
        headers["Authorization"] = "Bearer " + TOKEN
    req = urllib.request.Request(
        CFG["supabase_url"] + path, method=method,
        data=json.dumps(body).encode() if body is not None else None,
        headers=headers)
    with urllib.request.urlopen(req, timeout=60) as r:
        data = r.read()
        return data if raw else (json.loads(data) if data else None)


def login():
    """Dukaan ke email/password se login — password sirf config/env me."""
    global TOKEN, TOKEN_TIME
    d = request("/auth/v1/token?grant_type=password", "POST",
                {"email": CFG["email"], "password": CFG["password"]})
    TOKEN = d["access_token"]
    TOKEN_TIME = time.time()
    print("Login ho gaya:", CFG["email"])


def api(path, method="GET", body=None, raw=False):
    # Token purana ho jaye ya 401 aaye to dobara login
    if not TOKEN or time.time() - TOKEN_TIME > 50 * 60:
        login()
    try:
        return request(path, method, body, raw)
    except urllib.error.HTTPError as e:
        if e.code == 401:
            login()
            return request(path, method, body, raw)
        raise


def my_shop_id():
    if CFG["shop_id"]:
        return CFG["shop_id"]
    shops = api("/rest/v1/shops?select=id,shop_name&limit=1")
    if not shops:
        raise SystemExit("Is account ki dukaan nahi mili — pehle website par dukaan account banao.")
    print("Dukaan:", shops[0]["shop_name"])
    return shops[0]["id"]


def print_file(local_path, copies):
    """Windows: default printer par bhejo. PDF ke liye SumatraPDF ho to behtar."""
    for _ in range(max(1, copies)):
        if sys.platform.startswith("win"):
            os.startfile(local_path, "print")  # noqa: S606 - dukaan PC, apni file
            time.sleep(3)
        else:
            os.system(f"lp {local_path!r}")  # Linux test ke liye


def handle(order):
    pages = order.get("pages") or 1
    copies = order.get("copies") or 1
    if pages > CFG["max_pages"] or copies > CFG["max_copies"]:
        print(f"Bada order auto print nahi kiya ({pages} page, {copies} copy) — dashboard me dekho. "
              f"Customer: {order.get('customer_name')}")
        return False
    print("Naya order, print bhej rahe hain:", order.get("customer_name"),
          "| ₹", order.get("amount"), "| payment:", order.get("payment_status"))
    api(f"/rest/v1/orders?id=eq.{order['id']}", "PATCH", {"status": "printing"})
    for path in order.get("file_paths") or []:
        suffix = os.path.splitext(path)[1] or ".pdf"
        fd, local = tempfile.mkstemp(suffix=suffix)
        try:
            with os.fdopen(fd, "wb") as f:
                f.write(api(f"/storage/v1/object/{BUCKET}/{path}", raw=True))
            print_file(local, copies)
        finally:
            # Print ke baad temp copy hamesha delete — customer data PC par nahi rukta
            try:
                os.remove(local)
            except OSError:
                pass
    api(f"/rest/v1/orders?id=eq.{order['id']}", "PATCH", {"status": "ready"})
    print("Print bhej diya, status ready. Customer ko dekar dashboard me Finish dabao — "
          "file aur payment screenshot server se delete ho jayega.")
    return True


def test_print():
    fd, local = tempfile.mkstemp(suffix=".txt")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write("SelfPrint test print\nAgar ye page nikla to printer set hai.\n")
        print_file(local, 1)
        print("Test print bhej diya — printer se page nikla kya, dekho.")
    finally:
        try:
            os.remove(local)
        except OSError:
            pass


def main():
    if "--test" in sys.argv:
        test_print()
        return
    if not CFG.get("email") or not CFG.get("password"):
        print("agent_config.json me apna dukaan wala email aur password bharo. README padho.")
        return
    login()
    shop_id = my_shop_id()
    print("SelfPrint auto print chal raha hai… band karne ke liye Ctrl+C")
    skipped = set()
    while True:
        try:
            orders = api(f"/rest/v1/orders?shop_id=eq.{shop_id}&status=eq.new&order=created_at.asc")
            for o in orders or []:
                if o["id"] in skipped:
                    continue
                if not handle(o):
                    skipped.add(o["id"])  # bada order baar-baar try nahi hoga
        except Exception as e:  # network gaya to rukna nahi, dobara try
            print("Galti:", e)
        time.sleep(int(CFG["poll_seconds"]))


if __name__ == "__main__":
    main()
