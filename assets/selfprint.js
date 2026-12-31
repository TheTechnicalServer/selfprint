// SelfPrint shared logic — demo mode (localStorage) + Supabase mode (REST)
const CFG = window.SELFPRINT_CONFIG || {};
const SUPABASE_ON = !!(CFG.supabaseUrl && CFG.supabaseAnonKey);
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

function settings() {
  const saved = JSON.parse(localStorage.getItem("selfprint_settings") || "{}");
  return {
    shopName: saved.shopName || CFG.shopName || "SelfPrint",
    rateBw: Number(saved.rateBw ?? CFG.rateBw ?? 5),
    rateColour: Number(saved.rateColour ?? CFG.rateColour ?? 10),
    upiId: saved.upiId || CFG.upiId || ""
  };
}
function calcTotal({ pages, colour, copies, sides }) {
  const s = settings();
  const rate = colour === "colour" ? s.rateColour : s.rateBw;
  const sheets = sides === "double" ? Math.ceil(pages / 2) : pages;
  return { rate, sheets, total: sheets * copies * rate };
}
function randomToken() {
  const a = new Uint8Array(24); crypto.getRandomValues(a);
  return [...a].map(b => b.toString(16).padStart(2, "0")).join("");
}
function demoBanner(el) {
  if (!SUPABASE_ON && el) el.innerHTML =
    '<div class="demo">⚠️ DEMO MODE — abhi Supabase nahi juda hai. Order sirf is phone/computer me save hoga, dukaan tak nahi jayega. Dukaan wala config.js me Supabase jode to asli order chalega.</div>';
}
// ---- Demo store ----
const demoOrders = () => JSON.parse(localStorage.getItem("selfprint_orders") || "[]");
const saveDemoOrders = o => localStorage.setItem("selfprint_orders", JSON.stringify(o));
// ---- Supabase REST ----
function sbHeaders(extra = {}) {
  const tok = sessionStorage.getItem("selfprint_access_token");
  return { apikey: CFG.supabaseAnonKey, Authorization: "Bearer " + (tok || CFG.supabaseAnonKey), ...extra };
}
async function sbUploadFile(path, file) {
  const r = await fetch(`${CFG.supabaseUrl}/storage/v1/object/${CFG.storageBucket}/${path}`,
    { method: "POST", headers: sbHeaders({ "Content-Type": file.type || "application/octet-stream" }), body: file });
  if (!r.ok) throw new Error("File upload fail: " + r.status);
}
async function sbInsertOrder(order) {
  const r = await fetch(`${CFG.supabaseUrl}/rest/v1/orders`,
    { method: "POST", headers: sbHeaders({ "Content-Type": "application/json", Prefer: "return=minimal" }), body: JSON.stringify(order) });
  if (!r.ok) throw new Error("Order save fail: " + r.status + " " + await r.text());
  return order; // customer ko order wapas padhne ki permission nahi (RLS), tracking token hi pehchan hai
}
async function sbListOrders() {
  const r = await fetch(`${CFG.supabaseUrl}/rest/v1/orders?order=created_at.desc&limit=100`,
    { headers: sbHeaders() });
  if (!r.ok) throw new Error("Orders load fail: " + r.status);
  return r.json();
}
async function sbUpdateOrder(id, patch) {
  const r = await fetch(`${CFG.supabaseUrl}/rest/v1/orders?id=eq.${id}`,
    { method: "PATCH", headers: sbHeaders({ "Content-Type": "application/json" }), body: JSON.stringify(patch) });
  if (!r.ok) throw new Error("Update fail: " + r.status);
}
async function sbDeleteFiles(paths) {
  if (!paths.length) return;
  const r = await fetch(`${CFG.supabaseUrl}/storage/v1/object/${CFG.storageBucket}`,
    { method: "DELETE", headers: sbHeaders({ "Content-Type": "application/json" }), body: JSON.stringify({ prefixes: paths }) });
  if (!r.ok) throw new Error("File delete fail: " + r.status);
}
async function sbSignedUrl(path) {
  const r = await fetch(`${CFG.supabaseUrl}/storage/v1/object/sign/${CFG.storageBucket}/${path}`,
    { method: "POST", headers: sbHeaders({ "Content-Type": "application/json" }), body: JSON.stringify({ expiresIn: 600 }) });
  if (!r.ok) throw new Error("Link fail: " + r.status);
  return CFG.supabaseUrl + "/storage/v1" + (await r.json()).signedURL;
}
async function sbLogin(email, password) {
  const r = await fetch(`${CFG.supabaseUrl}/auth/v1/token?grant_type=password`,
    { method: "POST", headers: { apikey: CFG.supabaseAnonKey, "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }) });
  if (!r.ok) throw new Error("Login fail — email/password check karo");
  const d = await r.json();
  sessionStorage.setItem("selfprint_access_token", d.access_token);
}

// ---- Shopkeeper account ----
const slugify = s => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "dukaan";
const validMobile = m => /^[6-9]\d{9}$/.test(String(m).replace(/[\s+]/g, "").replace(/^91/, ""));
async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
}
const demoAccounts = () => JSON.parse(localStorage.getItem("selfprint_accounts") || "[]");
function currentShop() { return JSON.parse(localStorage.getItem("selfprint_current_shop") || "null"); }
function setCurrentShop(shop) {
  localStorage.setItem("selfprint_current_shop", JSON.stringify(shop));
  localStorage.setItem("selfprint_settings", JSON.stringify({
    shopName: shop.shop_name, rateBw: shop.rate_bw, rateColour: shop.rate_colour, upiId: shop.upi_id }));
}
async function sbSignup(email, password) {
  const r = await fetch(`${CFG.supabaseUrl}/auth/v1/signup`,
    { method: "POST", headers: { apikey: CFG.supabaseAnonKey, "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }) });   // password Supabase Auth ke paas, hamari table me kabhi nahi
  if (!r.ok) throw new Error("Account nahi bana: " + (await r.json()).msg || r.status);
  const d = await r.json();
  if (d.access_token) sessionStorage.setItem("selfprint_access_token", d.access_token);
  return d;
}
async function sbCreateShop(shop) {
  const r = await fetch(`${CFG.supabaseUrl}/rest/v1/shops`,
    { method: "POST", headers: sbHeaders({ "Content-Type": "application/json", Prefer: "return=representation" }),
      body: JSON.stringify(shop) });
  if (!r.ok) throw new Error("Dukaan save nahi hui: " + await r.text());
  return (await r.json())[0];
}
function sbUid() {
  try { return JSON.parse(atob(sessionStorage.getItem("selfprint_access_token").split(".")[1])).sub; } catch (e) { return null; }
}
async function sbMyShop() {
  const uid = sbUid();
  const r = await fetch(`${CFG.supabaseUrl}/rest/v1/shops?select=*${uid ? "&owner_id=eq." + uid : ""}&limit=1`, { headers: sbHeaders() });
  if (!r.ok) throw new Error("Dukaan load fail: " + r.status);
  return (await r.json())[0] || null;
}
async function sbPublicShop(slug) {
  const r = await fetch(`${CFG.supabaseUrl}/rest/v1/public_shops?slug=eq.${encodeURIComponent(slug)}&select=*`,
    { headers: { apikey: CFG.supabaseAnonKey, Authorization: "Bearer " + CFG.supabaseAnonKey } });
  if (!r.ok) return null;
  return (await r.json())[0] || null;
}

// ---- Password eye icon: har password field par dikhao/chhupao ----
function addEyeIcons(root = document) {
  root.querySelectorAll('input[type="password"]:not([data-eye])').forEach(inp => {
    inp.dataset.eye = "1";
    const wrap = document.createElement("div"); wrap.className = "pwwrap";
    inp.parentNode.insertBefore(wrap, inp); wrap.appendChild(inp);
    const b = document.createElement("button");
    b.type = "button"; b.className = "eye"; b.textContent = "👁️";
    b.title = "Password dikhao / chhupao"; b.setAttribute("aria-label", "Password dikhao ya chhupao");
    b.onclick = () => { inp.type = inp.type === "password" ? "text" : "password"; b.textContent = inp.type === "password" ? "👁️" : "🙈"; inp.focus(); };
    wrap.appendChild(b);
  });
}
document.addEventListener("DOMContentLoaded", () => addEyeIcons());

// ---- Date / payment helpers ----
const fmtDate = iso => iso ? new Date(iso).toLocaleString("hi-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "-";
const fmtDay = iso => iso ? new Date(iso).toLocaleDateString("hi-IN", { day: "2-digit", month: "short", year: "numeric" }) : "-";
function dateRange(kind, fromVal, toVal) {
  const now = new Date(); const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (kind === "today") return [start, new Date(start.getTime() + 864e5)];
  if (kind === "7d") return [new Date(start.getTime() - 6 * 864e5), new Date(start.getTime() + 864e5)];
  if (kind === "30d") return [new Date(start.getTime() - 29 * 864e5), new Date(start.getTime() + 864e5)];
  if (kind === "month") return [new Date(now.getFullYear(), now.getMonth(), 1), new Date(now.getFullYear(), now.getMonth() + 1, 1)];
  if (kind === "custom" && fromVal && toVal) return [new Date(fromVal + "T00:00:00"), new Date(toVal + "T23:59:59")];
  return [new Date(0), new Date(864e13)];
}
function paymentStats(orders, from, to) {
  const list = orders.filter(o => { const t = new Date(o.created_at); return t >= from && t < to; });
  const sum = f => list.filter(f).reduce((a, o) => a + Number(o.amount || 0), 0);
  return { list, total: sum(() => true), paid: sum(o => o.payment_status === "paid"),
    cash: sum(o => o.payment_status === "cash"), pending: sum(o => !o.payment_status || o.payment_status === "pending"),
    count: list.length };
}

// ---- Supabase extra helpers ----
async function sbRest(path, method = "GET", body = null, prefer = null) {
  const headers = sbHeaders({ "Content-Type": "application/json" });
  if (prefer) headers.Prefer = prefer;
  const r = await fetch(CFG.supabaseUrl + path, { method, headers, body: body ? JSON.stringify(body) : null });
  if (!r.ok) throw new Error("Server galti " + r.status + ": " + (await r.text()).slice(0, 300));
  const t = await r.text(); return t ? JSON.parse(t) : null;
}
const sbUpdateShop = (id, patch) => sbRest(`/rest/v1/shops?id=eq.${encodeURIComponent(id)}`, "PATCH", patch, "return=representation");
const sbAllShops = () => sbRest("/rest/v1/shops?select=*&order=created_at.desc&limit=1000");
const sbAllOrders = () => sbRest("/rest/v1/orders?select=*&order=created_at.desc&limit=1000");
const sbNotifications = () => sbRest("/rest/v1/notifications?select=*&order=created_at.desc&limit=200");
const sbSendNotification = n => sbRest("/rest/v1/notifications", "POST", n, "return=minimal");
const sbMarkNotifRead = (id, readBy) => sbRest(`/rest/v1/notifications?id=eq.${id}`, "PATCH", { read_by: readBy }, "return=minimal");
const sbResetRequests = () => sbRest("/rest/v1/reset_requests?select=*&order=created_at.desc&limit=200");
const sbUpdateResetRequest = (id, patch) => sbRest(`/rest/v1/reset_requests?id=eq.${id}`, "PATCH", patch, "return=minimal");
async function sbChangePassword(newPassword) {
  const r = await fetch(`${CFG.supabaseUrl}/auth/v1/user`, { method: "PUT", headers: sbHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ password: newPassword }) });
  if (!r.ok) throw new Error("Password nahi badla: " + (await r.text()).slice(0, 200));
}
async function sbAdminResetPassword(shopId, tempPassword) {
  // Edge Function admin ke paas service key se password badalta hai — purana password kabhi nahi dikhta.
  const r = await fetch(`${CFG.supabaseUrl}/functions/v1/admin-reset-password`,
    { method: "POST", headers: sbHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ shop_id: shopId, temp_password: tempPassword }) });
  if (!r.ok) throw new Error("Reset function nahi chala (" + r.status + "). Admin ko pehle Edge Function deploy karna hai. " + (await r.text()).slice(0, 200));
  return r.json().catch(() => ({}));
}
function logoutAll() {
  localStorage.removeItem("selfprint_current_shop");
  sessionStorage.removeItem("selfprint_access_token");
}
