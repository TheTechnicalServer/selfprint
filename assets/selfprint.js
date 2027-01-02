// SelfPrint shared logic — demo mode (localStorage) + Supabase mode (REST)
const CFG = window.SELFPRINT_CONFIG || {};
const SUPABASE_ON = !!(CFG.supabaseUrl && CFG.supabaseAnonKey);
const $ = id => document.getElementById(id);
const num = v => Number(v) || 0;   // number render: hamesha Number() se, taaki galat data HTML na bane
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

// ---- Login cooldown (OTP rate-limit siddhant): galat try par account LOCK nahi hota,
// sirf is browser me badhta cooldown lagta hai — 5 galat try ke baad 60 second,
// uske baad bhi galat ho to 5 minute. Sahi login par counter saaf ho jata hai.
function loginGuard() {
  try { return JSON.parse(localStorage.getItem("selfprint_login_guard") || "{}"); } catch (e) { return {}; }
}
function loginCooldownLeft() {   // bache hue second, 0 = ab try kar sakte ho
  const until = Number(loginGuard().until || 0);
  return Math.max(0, Math.ceil((until - Date.now()) / 1000));
}
function recordLoginFail() {     // cooldown second wapas deta hai (0 = abhi cooldown nahi)
  const g = loginGuard();
  g.fails = Number(g.fails || 0) + 1;
  let wait = 0;
  if (g.fails === 5) wait = 60;          // 5 galat try ke baad 60 second
  else if (g.fails > 5) wait = 300;      // phir bhi galat to 5 minute
  if (wait) g.until = Date.now() + wait * 1000;
  localStorage.setItem("selfprint_login_guard", JSON.stringify(g));
  return wait;
}
function recordLoginSuccess() { localStorage.removeItem("selfprint_login_guard"); }

// ---- Reset request rate-limit: ek email/mobile se 1 ghante me max 3 request (client-side).
// Email/mobile plain save nahi hote, sirf unka hash rehta hai.
async function resetGuardKeys(email, mobile) {
  return [await sha256("email:" + String(email).trim().toLowerCase()),
          await sha256("mobile:" + String(mobile).replace(/[\s+]/g, "").replace(/^91/, ""))];
}
function resetGuardList() {
  const hourAgo = Date.now() - 3600e3;
  try {
    return JSON.parse(localStorage.getItem("selfprint_reset_guard") || "[]")
      .filter(r => r && Number(r.ts) > hourAgo);
  } catch (e) { return []; }
}
async function resetRateLimited(email, mobile) {   // true = is ghante me 3 ho chuki hain
  const keys = await resetGuardKeys(email, mobile);
  const mine = resetGuardList().filter(r => keys.includes(r.emailKey) || keys.includes(r.mobileKey));
  return mine.length >= 3;
}
async function recordResetRequest(email, mobile) {
  const [emailKey, mobileKey] = await resetGuardKeys(email, mobile);
  const list = resetGuardList();
  list.push({ emailKey, mobileKey, ts: Date.now() });
  localStorage.setItem("selfprint_reset_guard", JSON.stringify(list));
}

// ---- Honeypot: insaan ko dikhai nahi deta, bot bhar deta hai. Bhara mile to request chup-chaap roko.
function honeypotFilled(id) {
  const el = document.getElementById(id);
  return !!(el && el.value.trim());
}

function logoutAll() {
  localStorage.removeItem("selfprint_current_shop");
  localStorage.removeItem("selfprint_settings");
  localStorage.removeItem("selfprint_pending_shop");
  sessionStorage.removeItem("selfprint_access_token");
  sessionStorage.removeItem("selfprint_login_email");
}

// ---- Print Program (.bat) generation: bina Python/CMD jhanjhat ----
// Ek hi SelfPrint-Print.bat banti hai. Upar bat hissa, neeche PowerShell
// agent (Windows me pehle se hota hai). Dukaan ki jaankari download ke
// time auto bhar jati hai. Password server par save nahi hota — dukaan
// wala download se pehle apna current password likhta hai, wahi file me
// jata hai. Password badle to program dobara download karna hai.
const psQuote = s => "'" + String(s ?? "").replace(/'/g, "''") + "'";
function buildPrintBat({ email, password, shopId }) {
  const ps = String.raw`
# ============================================================
#  SelfPrint Print Program (Windows) - double-click se chalta hai
#  Python ya CMD ki zaroorat NAHI hai. Band karna ho to ye
#  window band kar do.
#
#  SETTING (chaaho to Notepad me badal sakte ho):
#  Password badlo to dashboard se program DOBARA download karo,
#  naya password apne aap bhar jayega.
# ============================================================
$Email        = __EMAIL__
$Password     = __PASSWORD__
$ShopId       = __SHOPID__
$SupabaseUrl  = __SBURL__
$AnonKey      = __ANONKEY__
$Bucket       = 'print-files'
$MaxPages     = 50        # isse bada order auto print nahi hoga
$MaxCopies    = 5
$MaxAmount    = 500       # rupaye; 0 = koi limit nahi
$PrinterBW    = ''        # khaali = default printer. Naam likho to B&W usi par
$PrinterColour= ''        # khaali = default printer. Colour ke liye alag printer
$PrintOnlyPaid= $false    # $true = sirf paid/cash order print honge
$PollSeconds  = 10
$SumatraPath  = ''        # khaali = apne aap dhundhega
# ============================================================

$ErrorActionPreference = 'Stop'
try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch {}
$BaseDir = Split-Path -Parent $env:SELFPRINT_BAT
$LogFile = Join-Path $BaseDir 'SelfPrint-log.txt'
$GuardFile = Join-Path $BaseDir 'SelfPrint-printed.txt'
$script:AccessToken = $null
$script:RefreshToken = $null
$script:TokenExpiry = [DateTime]::MinValue
$script:Notified = @{}
$script:Printed = @{}
if (Test-Path $GuardFile) {
  Get-Content $GuardFile | ForEach-Object { if ($_.Trim()) { $script:Printed[$_.Trim()] = $true } }
}
function Write-Log($msg) {
  $line = (Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + '  ' + $msg
  Write-Host $line
  try { Add-Content -Path $LogFile -Value $line -Encoding UTF8 } catch {}
}
function Short-Id($id) { return ([string]$id).Substring(0, [Math]::Min(8, ([string]$id).Length)) }
function Sound-Alert {
  try { [console]::beep(880, 250); [console]::beep(1175, 350) } catch {}
}
function Invoke-Sb($path, $method = 'GET', $body = $null, $auth = $true, $outFile = $null) {
  $headers = @{ apikey = $AnonKey }
  if ($auth -and $script:AccessToken) { $headers['Authorization'] = 'Bearer ' + $script:AccessToken }
  else { $headers['Authorization'] = 'Bearer ' + $AnonKey }
  $params = @{ Uri = ($SupabaseUrl + $path); Method = $method; Headers = $headers; UseBasicParsing = $true; TimeoutSec = 60 }
  if ($null -ne $body) { $params['Body'] = ($body | ConvertTo-Json -Compress); $params['ContentType'] = 'application/json' }
  if ($outFile) { $params['OutFile'] = $outFile; Invoke-WebRequest @params | Out-Null; return $null }
  $r = Invoke-WebRequest @params
  if ($r.Content) { return ($r.Content | ConvertFrom-Json) }
  return $null
}
function Save-Token($d) {
  $script:AccessToken = $d.access_token
  if ($d.refresh_token) { $script:RefreshToken = $d.refresh_token }
  $script:TokenExpiry = (Get-Date).AddSeconds([int]$d.expires_in - 120)
}
function Do-Login {
  $d = Invoke-Sb '/auth/v1/token?grant_type=password' 'POST' @{ email = $Email; password = $Password } $false
  Save-Token $d
}
function Ensure-Login {
  if ($script:AccessToken -and (Get-Date) -lt $script:TokenExpiry) { return }
  if ($script:RefreshToken) {
    try {
      $d = Invoke-Sb '/auth/v1/token?grant_type=refresh_token' 'POST' @{ refresh_token = $script:RefreshToken } $false
      Save-Token $d; return
    } catch { $script:RefreshToken = $null }
  }
  Do-Login
}
function Set-Status($orderId, $status) {
  try { Invoke-Sb ("/rest/v1/orders?id=eq." + $orderId) 'PATCH' @{ status = $status } | Out-Null }
  catch { Write-Log ("Order " + (Short-Id $orderId) + ": status '" + $status + "' update fail. Dashboard me dekho.") }
}
function Find-Sumatra {
  if ($SumatraPath -and (Test-Path $SumatraPath)) { return $SumatraPath }
  $cmd = Get-Command 'SumatraPDF.exe' -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  $candidates = @(
    (Join-Path $env:ProgramFiles 'SumatraPDF\SumatraPDF.exe'),
    (Join-Path ([Environment]::GetFolderPath('ProgramFilesX86')) 'SumatraPDF\SumatraPDF.exe'),
    (Join-Path $env:LOCALAPPDATA 'SumatraPDF\SumatraPDF.exe')
  )
  foreach ($c in $candidates) { if ($c -and (Test-Path $c)) { return $c } }
  return $null
}
function Parse-PageRange($note) {
  if (-not $note) { return $null }
  $m = [regex]::Match([string]$note, '(?i)pages?\s+([0-9][0-9,\s\-]*)')
  if (-not $m.Success) { return $null }
  $r = ($m.Groups[1].Value -replace '\s', '').Trim(',')
  if ($r -match '^[0-9]+(-[0-9]+)?(,[0-9]+(-[0-9]+)?)*$') { return $r }
  return $null
}
function Print-File($localPath, $order) {
  $copies = [Math]::Max(1, [int]$order.copies)
  $printer = if ($order.colour -eq 'colour') { $PrinterColour } else { $PrinterBW }
  $isPdf = $localPath.ToLower().EndsWith('.pdf')
  $sumatra = if ($isPdf) { Find-Sumatra } else { $null }
  if ($isPdf -and $sumatra) {
    $parts = @()
    $range = Parse-PageRange $order.note
    if ($range) { $parts += $range }
    $parts += $(if ($order.sides -eq 'double') { 'duplexlong' } else { 'simplex' })
    if ($copies -gt 1) { $parts += ($copies.ToString() + 'x') }
    if ($order.paper_size) { $parts += ('paper=' + $order.paper_size) }
    $args = @('-silent')
    if ($printer) { $args += @('-print-to', $printer) } else { $args += '-print-to-default' }
    $args += @('-print-settings', ($parts -join ','), $localPath)
    $p = Start-Process -FilePath $sumatra -ArgumentList $args -Wait -PassThru -NoNewWindow
    if ($p.ExitCode -ne 0) { throw ('SumatraPDF print fail (code ' + $p.ExitCode + ')') }
    return
  }
  if ($isPdf) { Write-Log 'WARNING: SumatraPDF nahi mila - duplex/page-range set nahi hoga. SumatraPDF install karna behtar hai (sumatrapdfreader.org).' }
  for ($i = 0; $i -lt $copies; $i++) {
    if ($printer) { Start-Process -FilePath $localPath -Verb PrintTo -ArgumentList ('"' + $printer + '"') }
    else { Start-Process -FilePath $localPath -Verb Print }
    Start-Sleep -Seconds 3
  }
}
function Handle-Order($order) {
  $oid = [string]$order.id
  $sid = Short-Id $oid
  $pages = [Math]::Max(1, [int]$order.pages)
  $copies = [Math]::Max(1, [int]$order.copies)
  $amount = $order.amount
  $payment = ([string]$order.payment_status).ToLower()
  $first = -not $script:Notified.ContainsKey($oid)
  if ($script:Printed.ContainsKey($oid)) {
    if ($first) { Write-Log ("Order " + $sid + ": pehle print ho chuka hai, dobara nahi nikala. Status ready kar rahe hain."); $script:Notified[$oid] = $true }
    Set-Status $oid 'ready'
    return
  }
  if ($first) {
    Sound-Alert
    Write-Log ("Naya order " + $sid + ": " + $order.colour + ", " + $pages + " page, " + $copies + " copy, amount Rs." + $amount + ", payment " + $(if ($payment) { $payment } else { 'pending' }))
    $script:Notified[$oid] = $true
  }
  if ($PrintOnlyPaid -and $payment -notin @('paid', 'cash')) {
    if ($first) { Write-Log ("Order " + $sid + ": payment baki hai, PrintOnlyPaid on hai - paid hone par print hoga.") }
    return
  }
  if ($pages -gt $MaxPages -or $copies -gt $MaxCopies -or ($MaxAmount -gt 0 -and $amount -gt $MaxAmount)) {
    if ($first) { Write-Log ("Order " + $sid + ": limit se bada hai (" + $pages + " page, " + $copies + " copy, Rs." + $amount + ") - auto print nahi kiya, dashboard me dekho.") }
    return
  }
  if (-not $order.file_paths -or $order.file_paths.Count -eq 0) {
    if ($first) { Write-Log ("Order " + $sid + ": file nahi mili - dashboard me dekho.") }
    return
  }
  $temps = @()
  try {
    foreach ($path in $order.file_paths) {
      $ext = [IO.Path]::GetExtension([string]$path)
      if (-not $ext) { $ext = '.pdf' }
      $local = Join-Path $env:TEMP ('selfprint_' + [Guid]::NewGuid().ToString('N') + $ext)
      $temps += $local
      $enc = (($path -split '/') | ForEach-Object { [Uri]::EscapeDataString($_) }) -join '/'
      Invoke-Sb ("/storage/v1/object/" + $Bucket + "/" + $enc) 'GET' $null $true $local | Out-Null
    }
    Set-Status $oid 'printing'
    Add-Content -Path $GuardFile -Value $oid -Encoding UTF8
    $script:Printed[$oid] = $true
    foreach ($local in $temps) { Print-File $local $order }
    Set-Status $oid 'ready'
    Write-Log ("Order " + $sid + ": print bhej diya, amount Rs." + $amount + ", status ready. Customer ko dekar dashboard me Finish dabao - file server se delete ho jayegi.")
  } catch {
    Write-Log ("Order " + $sid + ": print me galti - " + $_.Exception.Message + " Dashboard se manual print karo.")
    if ($script:Printed.ContainsKey($oid)) { Set-Status $oid 'ready' }
  } finally {
    foreach ($local in $temps) { try { Remove-Item $local -Force -ErrorAction SilentlyContinue } catch {} }
  }
}
function Test-Print {
  $text = 'SelfPrint test print - agar ye page nikla to printer set hai.'
  $stream = 'BT /F1 16 Tf 60 780 Td (' + $text + ') Tj ET'
  $objs = @(
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    ('<< /Length ' + $stream.Length + ' >>' + [char]10 + 'stream' + [char]10 + $stream + [char]10 + 'endstream'),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
  )
  $nl = [string][char]10
  $pdf = "%PDF-1.4" + $nl; $offsets = @()
  for ($i = 0; $i -lt $objs.Count; $i++) {
    $offsets += $pdf.Length
    $pdf += (($i + 1).ToString() + " 0 obj" + $nl + $objs[$i] + $nl + "endobj" + $nl)
  }
  $xref = $pdf.Length
  $pdf += ("xref" + $nl + "0 " + ($objs.Count + 1) + $nl + "0000000000 65535 f " + $nl)
  foreach ($off in $offsets) { $pdf += ($off.ToString('0000000000') + " 00000 n " + $nl) }
  $pdf += ("trailer" + $nl + "<< /Size " + ($objs.Count + 1) + " /Root 1 0 R >>" + $nl + "startxref" + $nl + $xref + $nl + "%%EOF" + $nl)
  $local = Join-Path $env:TEMP 'selfprint_test.pdf'
  [IO.File]::WriteAllText($local, $pdf, [Text.Encoding]::ASCII)
  try {
    Print-File $local ([pscustomobject]@{ colour = 'bw'; copies = 1; sides = 'single'; paper_size = 'A4'; note = '' })
    Write-Log 'Test print bhej diya - printer se page nikla kya, dekho.'
  } finally { try { Remove-Item $local -Force -ErrorAction SilentlyContinue } catch {} }
}

Write-Host ''
Write-Host '============================================================'
Write-Host '  SelfPrint Print Program'
Write-Host ('  Dukaan ID: ' + $ShopId)
Write-Host '  Band karna ho to ye window band kar do.'
Write-Host '============================================================'
$choice = Read-Host 'Pehle TEST print ke liye T likh kar Enter dabao, auto print shuru karne ke liye seedha Enter dabao'
if ($choice -match '^[Tt]') {
  try { Test-Print } catch { Write-Log ('Test print fail: ' + $_.Exception.Message) }
  Read-Host 'Auto print shuru karne ke liye Enter dabao'
}
$backoff = 5
while ($true) {
  try {
    Ensure-Login
    $orders = Invoke-Sb ("/rest/v1/orders?shop_id=eq." + [Uri]::EscapeDataString($ShopId) + "&status=eq.new&order=created_at.asc&limit=20")
    foreach ($o in @($orders)) { if ($o -and $o.id) { Handle-Order $o } }
    $backoff = 5
    Start-Sleep -Seconds $PollSeconds
  } catch {
    Write-Log ('Galti: ' + $_.Exception.Message + ' - ' + $backoff + ' second baad dobara koshish. Password badla hai to dashboard se program dobara download karo.')
    $script:AccessToken = $null
    Start-Sleep -Seconds $backoff
    $backoff = [Math]::Min(120, $backoff * 2)
  }
}
`;
  // Replacer function zaroori hai: seedhi string dene par password ke $& $' $$
  // jaise hisse replace ke khaas matlab me badal jate aur password bigad jata.
  const filled = ps
    .replace("__EMAIL__", () => psQuote(email))
    .replace("__PASSWORD__", () => psQuote(password))
    .replace("__SHOPID__", () => psQuote(shopId))
    .replace("__SBURL__", () => psQuote(CFG.supabaseUrl || ""))
    .replace("__ANONKEY__", () => psQuote(CFG.supabaseAnonKey || ""));
  const marker = "#__SELFPRINT_PS_START__#";
  const bat = [
    "@echo off",
    "title SelfPrint Print Program",
    "echo SelfPrint Print Program shuru ho raha hai...",
    "echo Band karna ho to ye window band kar do.",
    'set "SELFPRINT_BAT=%~f0"',
    "powershell -NoProfile -ExecutionPolicy Bypass -Command \"iex (((Get-Content -LiteralPath $env:SELFPRINT_BAT -Raw -Encoding UTF8) -split '" + marker + "')[-1])\"",
    "echo.",
    "echo Program band ho gaya. Dobara chalane ke liye is file par double-click karo.",
    "pause",
    "exit /b",
    marker,
    filled
  ].join("\r\n");
  return "\ufeff" + bat;
}
