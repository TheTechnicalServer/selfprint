#!/usr/bin/env python3
"""
SelfPrint Windows print agent — dukaan ke PC par chalega.
Supabase se naye order dekhta hai, file download karke default
printer par print bhejta hai, temp file turant delete karta hai,
aur order status 'ready' kar deta hai.

Setup: agent/README.md padho. Config neeche ya environment se do.
NOTE: ye agent Windows par test nahi hua hai — pehle test print
karke dekho, phir auto mode chalao.
"""
import os, sys, time, json, tempfile, urllib.request

SUPABASE_URL = os.environ.get("SELFPRINT_SUPABASE_URL", "")      # https://xxxx.supabase.co
SUPABASE_KEY = os.environ.get("SELFPRINT_SUPABASE_KEY", "")      # service key sirf dukaan PC par, kabhi website me nahi
SHOP_ID = os.environ.get("SELFPRINT_SHOP_ID", "selfprint-main")
POLL_SECONDS = 10
BUCKET = "print-files"


def api(path, method="GET", body=None):
    req = urllib.request.Request(
        SUPABASE_URL + path, method=method,
        data=json.dumps(body).encode() if body is not None else None,
        headers={"apikey": SUPABASE_KEY, "Authorization": "Bearer " + SUPABASE_KEY,
                 "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=30) as r:
        data = r.read()
        return json.loads(data) if data else None


def download(path):
    req = urllib.request.Request(
        f"{SUPABASE_URL}/storage/v1/object/{BUCKET}/{path}",
        headers={"apikey": SUPABASE_KEY, "Authorization": "Bearer " + SUPABASE_KEY})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


def print_file(local_path, copies):
    """Windows: default printer par bhejo. PDF ke liye SumatraPDF ho to behtar."""
    for _ in range(max(1, copies)):
        if sys.platform.startswith("win"):
            os.startfile(local_path, "print")  # noqa: S606 - dukaan PC, apni file
            time.sleep(3)
        else:
            os.system(f"lp {local_path!r}")  # Linux test ke liye


def handle(order):
    print("Naya order:", order.get("customer_name"), order.get("amount"))
    api(f"/rest/v1/orders?id=eq.{order['id']}", "PATCH", {"status": "printing"})
    for path in order.get("file_paths") or []:
        suffix = os.path.splitext(path)[1] or ".pdf"
        fd, local = tempfile.mkstemp(suffix=suffix)
        try:
            with os.fdopen(fd, "wb") as f:
                f.write(download(path))
            print_file(local, order.get("copies") or 1)
        finally:
            # Print ke baad temp copy hamesha delete — customer data PC par nahi rukta
            try:
                os.remove(local)
            except OSError:
                pass
    api(f"/rest/v1/orders?id=eq.{order['id']}", "PATCH", {"status": "ready"})
    print("Print bhej diya, status ready. Finish dashboard se dabao — file server se delete hogi.")


def main():
    if not SUPABASE_URL or not SUPABASE_KEY:
        print("SELFPRINT_SUPABASE_URL aur SELFPRINT_SUPABASE_KEY set karo. README padho.")
        return
    print("SelfPrint agent chal raha hai… band karne ke liye Ctrl+C")
    while True:
        try:
            orders = api(f"/rest/v1/orders?shop_id=eq.{SHOP_ID}&status=eq.new&order=created_at.asc")
            for o in orders or []:
                handle(o)
        except Exception as e:  # network gaya to rukna nahi, dobara try
            print("Galti:", e)
        time.sleep(POLL_SECONDS)


if __name__ == "__main__":
    main()
