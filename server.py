#!/usr/bin/env python3
"""个人健康档案站 · 后端（仅 Python 标准库）

- 静态文件：public/
- JSON API：/api/*（除 /api/login /api/session 外都要登录）
- 数据：$MEDICAL_DATA_DIR/medical.db（SQLite）与 $MEDICAL_DATA_DIR/files/（附件）
口令只从环境变量读取：MEDICAL_PASSWORD（明文）或 MEDICAL_PASSWORD_SHA256（推荐）。
"""
import hashlib, hmac, json, mimetypes, os, re, secrets, sqlite3, sys, threading, time
mimetypes.add_type("model/gltf-binary", ".glb")
mimetypes.add_type("font/woff2", ".woff2")
mimetypes.add_type("audio/ogg", ".ogg")
from datetime import date, datetime, timedelta
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs, quote, unquote

ROOT = os.path.dirname(os.path.abspath(__file__))
PUBLIC = os.path.join(ROOT, "public")
DATA_DIR = os.path.abspath(os.environ.get("MEDICAL_DATA_DIR", os.path.join(ROOT, "data")))
DB_PATH = os.path.join(DATA_DIR, "medical.db")
FILES_DIR = os.path.join(DATA_DIR, "files")
HOST = os.environ.get("MEDICAL_HOST", "127.0.0.1")
PORT = int(os.environ.get("MEDICAL_PORT", "8091"))
COOKIE_SECURE = os.environ.get("MEDICAL_COOKIE_SECURE", "0") == "1"
SESSION_DAYS = int(os.environ.get("MEDICAL_SESSION_DAYS", "30"))
MAX_UPLOAD = int(os.environ.get("MEDICAL_MAX_UPLOAD_MB", "20")) * 1024 * 1024
PW_PLAIN = os.environ.get("MEDICAL_PASSWORD", "")
PW_SHA = os.environ.get("MEDICAL_PASSWORD_SHA256", "").strip().lower()
COOKIE = "med_sid"

if not PW_PLAIN and not PW_SHA:
    sys.exit("未设置 MEDICAL_PASSWORD 或 MEDICAL_PASSWORD_SHA256，拒绝启动（见 README）。")

os.makedirs(FILES_DIR, exist_ok=True)

SCHEMA = """
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS members(
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, relation TEXT DEFAULT '本人', gender TEXT DEFAULT '',
  birth_date TEXT DEFAULT '', blood_type TEXT DEFAULT '', height_cm REAL, weight_kg REAL,
  allergies TEXT DEFAULT '', conditions TEXT DEFAULT '', history TEXT DEFAULT '', family_history TEXT DEFAULT '',
  emergency_contact TEXT DEFAULT '', insurance TEXT DEFAULT '', notes TEXT DEFAULT '', color TEXT DEFAULT '#c4a77d',
  sort INTEGER DEFAULT 0, created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS medications(
  id INTEGER PRIMARY KEY, member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  name TEXT NOT NULL, spec TEXT DEFAULT '', form TEXT DEFAULT '片', purpose TEXT DEFAULT '',
  dose_amount REAL DEFAULT 1, dose_unit TEXT DEFAULT '片', with_food TEXT DEFAULT '不限',
  schedule_type TEXT DEFAULT 'daily' CHECK(schedule_type IN ('daily','weekly','interval','prn')),
  times TEXT DEFAULT '["08:00"]', weekdays TEXT DEFAULT '[]', interval_days INTEGER DEFAULT 1,
  start_date TEXT DEFAULT '', end_date TEXT DEFAULT '', prescriber TEXT DEFAULT '',
  stock_qty REAL, low_stock INTEGER DEFAULT 7, expiry_date TEXT DEFAULT '', active INTEGER DEFAULT 1,
  notes TEXT DEFAULT '', created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS dose_logs(
  id INTEGER PRIMARY KEY, member_id INTEGER NOT NULL, medication_id INTEGER NOT NULL REFERENCES medications(id) ON DELETE CASCADE,
  sched_date TEXT NOT NULL, sched_time TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('taken','skipped')),
  amount REAL, logged_at TEXT, note TEXT DEFAULT '', UNIQUE(medication_id, sched_date, sched_time));
CREATE TABLE IF NOT EXISTS doctors(
  id INTEGER PRIMARY KEY, member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  name TEXT NOT NULL, hospital TEXT DEFAULT '', department TEXT DEFAULT '', title TEXT DEFAULT '',
  phone TEXT DEFAULT '', notes TEXT DEFAULT '', created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS visits(
  id INTEGER PRIMARY KEY, member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  doctor_id INTEGER REFERENCES doctors(id) ON DELETE SET NULL, visit_date TEXT NOT NULL,
  hospital TEXT DEFAULT '', department TEXT DEFAULT '', reason TEXT DEFAULT '', result TEXT DEFAULT '',
  follow_up TEXT DEFAULT '', notes TEXT DEFAULT '', created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS records(
  id INTEGER PRIMARY KEY, member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK(category IN ('病历','处方','体检报告','报告单','住院记录')),
  title TEXT NOT NULL, record_date TEXT DEFAULT '', hospital TEXT DEFAULT '', department TEXT DEFAULT '',
  doctor_id INTEGER REFERENCES doctors(id) ON DELETE SET NULL, summary TEXT DEFAULT '', content TEXT DEFAULT '',
  metrics TEXT DEFAULT '[]', tags TEXT DEFAULT '', created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS attachments(
  id INTEGER PRIMARY KEY, record_id INTEGER NOT NULL REFERENCES records(id) ON DELETE CASCADE,
  filename TEXT NOT NULL, mime TEXT DEFAULT 'application/octet-stream', size INTEGER, stored TEXT NOT NULL, created_at TEXT);
CREATE TABLE IF NOT EXISTS tasks(
  id INTEGER PRIMARY KEY, member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  title TEXT NOT NULL, kind TEXT DEFAULT 'once' CHECK(kind IN ('once','daily','weekly','interval','monthly')),
  due_date TEXT DEFAULT '', time TEXT DEFAULT '', weekdays TEXT DEFAULT '[]', interval_n INTEGER DEFAULT 1,
  category TEXT DEFAULT '事项', notes TEXT DEFAULT '', active INTEGER DEFAULT 1, created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS task_checks(
  id INTEGER PRIMARY KEY, task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  check_date TEXT NOT NULL, done_at TEXT, UNIQUE(task_id, check_date));
CREATE TABLE IF NOT EXISTS measurements(
  id INTEGER PRIMARY KEY, member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  type TEXT NOT NULL, value REAL, value2 REAL, unit TEXT DEFAULT '', measured_at TEXT NOT NULL,
  source TEXT DEFAULT '手动', note TEXT DEFAULT '', created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS devices(
  id INTEGER PRIMARY KEY, member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  name TEXT NOT NULL, type TEXT DEFAULT '其他', brand TEXT DEFAULT '', status TEXT DEFAULT '未连接',
  last_sync TEXT DEFAULT '', notes TEXT DEFAULT '', created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS sessions(sid_hash TEXT PRIMARY KEY, expires REAL, created REAL, ua TEXT);
CREATE INDEX IF NOT EXISTS ix_dose ON dose_logs(member_id, sched_date);
CREATE INDEX IF NOT EXISTS ix_rec ON records(member_id, category);
"""

# 每张表允许前端写入的字段（白名单），JSON 字段会自动序列化
TABLES = {
    "members": ["name","relation","gender","birth_date","blood_type","height_cm","weight_kg","allergies","conditions","history","family_history","emergency_contact","insurance","notes","color","sort"],
    "medications": ["member_id","name","spec","form","purpose","dose_amount","dose_unit","with_food","schedule_type","times","weekdays","interval_days","start_date","end_date","prescriber","stock_qty","low_stock","expiry_date","active","notes"],
    "doctors": ["member_id","name","hospital","department","title","phone","notes"],
    "visits": ["member_id","doctor_id","visit_date","hospital","department","reason","result","follow_up","notes"],
    "records": ["member_id","category","title","record_date","hospital","department","doctor_id","summary","content","metrics","tags"],
    "tasks": ["member_id","title","kind","due_date","time","weekdays","interval_n","category","notes","active"],
    "measurements": ["member_id","type","value","value2","unit","measured_at","source","note"],
    "devices": ["member_id","name","type","brand","status","last_sync","notes"],
}
JSON_FIELDS = {"times","weekdays","metrics"}
ORDER = {"members":"sort, id","medications":"active DESC, name","doctors":"name","visits":"visit_date DESC, id DESC",
         "records":"record_date DESC, id DESC","tasks":"active DESC, due_date, id","measurements":"measured_at DESC","devices":"id"}

_lock = threading.Lock()
def db():
    c = sqlite3.connect(DB_PATH, timeout=10)
    c.row_factory = sqlite3.Row
    c.execute("PRAGMA foreign_keys=ON")
    return c

def now(): return datetime.now().strftime("%Y-%m-%d %H:%M:%S")

def init_db():
    with db() as c:
        c.executescript(SCHEMA)
        if not c.execute("SELECT 1 FROM members LIMIT 1").fetchone():
            c.execute("INSERT INTO members(name,relation,created_at,updated_at) VALUES('我','本人',?,?)", (now(), now()))

def row(r):
    d = dict(r)
    for k in JSON_FIELDS:
        if k in d and isinstance(d[k], str):
            try: d[k] = json.loads(d[k] or "[]")
            except Exception: d[k] = []
    return d

# ---------- 计划计算 ----------
def pdate(s):
    try: return datetime.strptime(s, "%Y-%m-%d").date()
    except Exception: return None

def med_due(m, d):
    if not m["active"] or m["schedule_type"] == "prn": return False
    sd, ed = pdate(m["start_date"] or ""), pdate(m["end_date"] or "")
    if sd and d < sd: return False
    if ed and d > ed: return False
    t = m["schedule_type"]
    if t == "daily": return True
    if t == "weekly": return d.isoweekday() in (m["weekdays"] or [])
    if t == "interval":
        n = max(1, int(m["interval_days"] or 1)); base = sd or d
        return (d - base).days % n == 0
    return False

def task_due(t, d):
    if not t["active"]: return False
    dd = pdate(t["due_date"] or "")
    k = t["kind"]
    if k == "once": return dd is not None and dd <= d   # 过期未完成的单次事项也显示
    if dd and d < dd: return False
    if k == "daily": return True
    if k == "weekly": return d.isoweekday() in (t["weekdays"] or [])
    if k == "interval":
        n = max(1, int(t["interval_n"] or 1)); return dd is None or (d - dd).days % n == 0
    if k == "monthly": return dd is None or d.day == dd.day
    return False

def today_view(c, member_id, d):
    ds = d.isoformat()
    meds = [row(r) for r in c.execute("SELECT * FROM medications WHERE member_id=?", (member_id,))]
    logs = {(r["medication_id"], r["sched_time"]): dict(r) for r in c.execute(
        "SELECT * FROM dose_logs WHERE member_id=? AND sched_date=?", (member_id, ds))}
    doses = []
    for m in meds:
        if med_due(m, d):
            for tm in m["times"] or []:
                lg = logs.get((m["id"], tm))
                doses.append({"medication_id": m["id"], "name": m["name"], "spec": m["spec"], "time": tm,
                              "dose_amount": m["dose_amount"], "dose_unit": m["dose_unit"], "with_food": m["with_food"],
                              "status": lg["status"] if lg else "pending", "logged_at": lg["logged_at"] if lg else None})
    prn_logs = [dict(r) for r in c.execute(
        "SELECT l.*, m.name FROM dose_logs l JOIN medications m ON m.id=l.medication_id WHERE l.member_id=? AND l.sched_date=? AND l.sched_time LIKE 'prn%'", (member_id, ds))]
    doses.sort(key=lambda x: x["time"])
    tasks = []
    for t in (row(r) for r in c.execute("SELECT * FROM tasks WHERE member_id=?", (member_id,))):
        if not task_due(t, d): continue
        key = ds if t["kind"] != "once" else "once"
        ck = c.execute("SELECT done_at FROM task_checks WHERE task_id=? AND check_date=?", (t["id"], key)).fetchone()
        if t["kind"] == "once" and ck and pdate(t["due_date"]) and pdate(t["due_date"]) < d: continue
        t["done"] = bool(ck); t["done_at"] = ck["done_at"] if ck else None; t["check_key"] = key
        t["overdue"] = t["kind"] == "once" and pdate(t["due_date"]) is not None and pdate(t["due_date"]) < d
        tasks.append(t)
    tasks.sort(key=lambda x: (x["done"], x["time"] or "99"))
    alerts = []
    for m in meds:
        if not m["active"]: continue
        if m["stock_qty"] is not None and m["low_stock"] is not None:
            per_day = (m["dose_amount"] or 0) * len(m["times"] or []) if m["schedule_type"] == "daily" else 0
            days = int(m["stock_qty"] / per_day) if per_day else None
            if (days is not None and days <= m["low_stock"]) or m["stock_qty"] <= 0:
                alerts.append({"type": "stock", "medication_id": m["id"], "name": m["name"], "stock_qty": m["stock_qty"], "unit": m["dose_unit"], "days": days})
        ex = pdate(m["expiry_date"] or "")
        if ex and (ex - d).days <= 30:
            alerts.append({"type": "expiry", "medication_id": m["id"], "name": m["name"], "expiry_date": m["expiry_date"], "days": (ex - d).days})
    for v in c.execute("SELECT id, follow_up, hospital, department FROM visits WHERE member_id=? AND follow_up!=''", (member_id,)):
        fd = pdate(v["follow_up"])
        if fd and 0 <= (fd - d).days <= 14:
            alerts.append({"type": "follow_up", "visit_id": v["id"], "date": v["follow_up"], "name": (v["hospital"] or "") + (v["department"] or ""), "days": (fd - d).days})
    return {"date": ds, "doses": doses, "prn_logs": prn_logs, "tasks": tasks, "alerts": alerts}

def adherence(c, member_id, d, days=7):
    out = []
    meds = [row(r) for r in c.execute("SELECT * FROM medications WHERE member_id=?", (member_id,))]
    for i in range(days - 1, -1, -1):
        x = d - timedelta(days=i); ds = x.isoformat()
        planned = sum(len(m["times"] or []) for m in meds if med_due(m, x))
        taken = c.execute("SELECT COUNT(*) FROM dose_logs WHERE member_id=? AND sched_date=? AND status='taken' AND sched_time NOT LIKE 'prn%'", (member_id, ds)).fetchone()[0]
        out.append({"date": ds, "planned": planned, "taken": min(taken, planned)})
    return out

# ---------- 会话 ----------
_fails = {}
def check_password(pw):
    if PW_SHA:
        return hmac.compare_digest(hashlib.sha256(pw.encode()).hexdigest(), PW_SHA)
    return hmac.compare_digest(pw.encode(), PW_PLAIN.encode())

def sid_hash(sid): return hashlib.sha256(sid.encode()).hexdigest()

class H(BaseHTTPRequestHandler):
    server_version = "medical"
    sys_version = ""
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *a):  # 不记录查询串，避免日志泄露
        sys.stderr.write("%s %s\n" % (self.command, urlparse(self.path).path))

    def client_ip(self):
        return (self.headers.get("X-Real-IP") or self.client_address[0])

    def send(self, code, body=b"", ctype="application/json; charset=utf-8", headers=None):
        if isinstance(body, (dict, list)): body = json.dumps(body, ensure_ascii=False).encode()
        elif isinstance(body, str): body = body.encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Robots-Tag", "noindex, nofollow, noarchive")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Content-Security-Policy", "default-src 'self'; img-src 'self' data: blob:; media-src 'self'; font-src 'self' data:; worker-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; frame-src 'self'; object-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'")
        for k, v in (headers or {}).items(): self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD": self.wfile.write(body)

    def err(self, code, msg): self.send(code, {"error": msg})

    def body_json(self):
        n = int(self.headers.get("Content-Length") or 0)
        if n > 2 * 1024 * 1024: raise ValueError("请求过大")
        raw = self.rfile.read(n) if n else b"{}"
        return json.loads(raw or b"{}")

    def session(self):
        ck = self.headers.get("Cookie") or ""
        m = re.search(r"(?:^|;\s*)" + COOKIE + r"=([A-Za-z0-9_\-]+)", ck)
        if not m: return None
        h = sid_hash(m.group(1))
        with db() as c:
            r = c.execute("SELECT expires FROM sessions WHERE sid_hash=?", (h,)).fetchone()
            if not r or r["expires"] < time.time():
                return None
        return h

    # ----- 路由 -----
    def do_HEAD(self): self.do_GET()
    def do_GET(self): self.route("GET")
    def do_POST(self): self.route("POST")
    def do_PUT(self): self.route("PUT")
    def do_DELETE(self): self.route("DELETE")

    def route(self, method):
        u = urlparse(self.path); path = u.path; q = parse_qs(u.query)
        try:
            if not path.startswith("/api/"):
                return self.static(path) if method in ("GET", "HEAD") else self.err(405, "不支持")
            if path == "/api/login" and method == "POST": return self.login()
            if path == "/api/session": return self.send(200, {"ok": bool(self.session())})
            sess = self.session()
            if not sess: return self.err(401, "未登录")
            if method != "GET" and self.headers.get("X-Requested-With") != "medical":
                return self.err(403, "缺少请求头")
            return self.api(method, path, q, sess)
        except (ValueError, KeyError, json.JSONDecodeError) as e:
            return self.err(400, str(e))
        except sqlite3.IntegrityError as e:
            return self.err(400, "数据不合法：%s" % e)
        except Exception as e:
            sys.stderr.write("ERR %r\n" % e)
            return self.err(500, "服务器错误")

    def static(self, path):
        if path in ("", "/"): path = "/index.html"
        fp = os.path.normpath(os.path.join(PUBLIC, path.lstrip("/")))
        if not fp.startswith(PUBLIC) or not os.path.isfile(fp):
            ext = os.path.splitext(path)[1].lower()
            # Missing JS/CSS/wasm/fonts must 404. Serving index.html here
            # breaks workers (unsupported MIME) and service worker registration.
            if ext in {".js", ".css", ".mjs", ".cjs", ".map", ".wasm", ".glb",
                       ".woff", ".woff2", ".ttf", ".otf", ".png", ".jpg", ".jpeg",
                       ".webp", ".gif", ".svg", ".json", ".webmanifest", ".txt",
                       ".xml", ".gz", ".mp3", ".ogg", ".wav", ".ico"}:
                self.send_error(404, "Not Found")
                return
            fp = os.path.join(PUBLIC, "index.html")  # SPA 兜底
        ctype = mimetypes.guess_type(fp)[0] or "application/octet-stream"
        if ctype.startswith("text/") or ctype in ("application/javascript", "application/json", "image/svg+xml"):
            ctype += "; charset=utf-8"
        if fp.endswith(".webmanifest"): ctype = "application/manifest+json; charset=utf-8"
        hdr = {"Cache-Control": "no-cache", "Vary": "Accept-Encoding"}
        src = fp
        if "gzip" in (self.headers.get("Accept-Encoding") or "") and os.path.isfile(fp + ".gz") \
                and os.path.getmtime(fp + ".gz") >= os.path.getmtime(fp):
            src = fp + ".gz"; hdr["Content-Encoding"] = "gzip"
        stt = os.stat(src)
        etag = '"%x-%x"' % (int(stt.st_mtime), stt.st_size)
        hdr["ETag"] = etag
        if self.headers.get("If-None-Match") == etag:
            return self.send(304, b"", ctype, hdr)
        with open(src, "rb") as f: data = f.read()
        self.send(200, data, ctype, hdr)

    def login(self):
        ip = self.client_ip(); t = time.time()
        fl = [x for x in _fails.get(ip, []) if t - x < 900]
        if len(fl) >= 8: return self.err(429, "尝试次数过多，请 15 分钟后再试")
        pw = str(self.body_json().get("password", ""))
        if not check_password(pw):
            fl.append(t); _fails[ip] = fl; time.sleep(0.6)
            return self.err(401, "口令不对")
        _fails.pop(ip, None)
        sid = secrets.token_urlsafe(32)
        with db() as c:
            c.execute("DELETE FROM sessions WHERE expires<?", (t,))
            c.execute("INSERT INTO sessions VALUES(?,?,?,?)", (sid_hash(sid), t + SESSION_DAYS * 86400, t, (self.headers.get("User-Agent") or "")[:200]))
        attrs = "Path=/; HttpOnly; SameSite=Strict; Max-Age=%d" % (SESSION_DAYS * 86400)
        if COOKIE_SECURE: attrs += "; Secure"
        self.send(200, {"ok": True}, headers={"Set-Cookie": "%s=%s; %s" % (COOKIE, sid, attrs)})

    def api(self, method, path, q, sess):
        parts = [p for p in path.split("/") if p][1:]  # 去掉 api
        qp = lambda k, d=None: (q.get(k) or [d])[0]
        if parts == ["logout"] and method == "POST":
            with db() as c: c.execute("DELETE FROM sessions WHERE sid_hash=?", (sess,))
            return self.send(200, {"ok": True}, headers={"Set-Cookie": "%s=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict" % COOKIE})
        if parts == ["logout-all"] and method == "POST":
            with db() as c: c.execute("DELETE FROM sessions")
            return self.send(200, {"ok": True})
        if parts == ["today"]:
            mid = int(qp("member_id")); d = pdate(qp("date", "")) or date.today()
            with db() as c:
                v = today_view(c, mid, d); v["adherence"] = adherence(c, mid, d)
            return self.send(200, v)
        if parts == ["dose"] and method == "POST":
            return self.dose(self.body_json())
        if parts == ["task-check"] and method == "POST":
            b = self.body_json(); tid = int(b["task_id"]); key = str(b["check_key"])
            with db() as c:
                if b.get("done"):
                    c.execute("INSERT OR IGNORE INTO task_checks(task_id,check_date,done_at) VALUES(?,?,?)", (tid, key, now()))
                else:
                    c.execute("DELETE FROM task_checks WHERE task_id=? AND check_date=?", (tid, key))
            return self.send(200, {"ok": True})
        if parts == ["summary"]:
            mid = int(qp("member_id"))
            with db() as c:
                cats = {r[0]: r[1] for r in c.execute("SELECT category, COUNT(*) FROM records WHERE member_id=? GROUP BY category", (mid,))}
                cnt = lambda t: c.execute("SELECT COUNT(*) FROM %s WHERE member_id=?" % t, (mid,)).fetchone()[0]
                return self.send(200, {"records": cats, "medications": c.execute("SELECT COUNT(*) FROM medications WHERE member_id=? AND active=1", (mid,)).fetchone()[0],
                                       "doctors": cnt("doctors"), "visits": cnt("visits"), "tasks": cnt("tasks"), "devices": cnt("devices"), "measurements": cnt("measurements")})
        if parts == ["dose-history"]:
            mid = int(qp("medication_id"))
            with db() as c:
                return self.send(200, [dict(r) for r in c.execute("SELECT * FROM dose_logs WHERE medication_id=? ORDER BY sched_date DESC, sched_time DESC LIMIT 60", (mid,))])
        if parts == ["settings"]:
            with db() as c:
                if method == "PUT":
                    for k, v in self.body_json().items():
                        if not re.fullmatch(r"[a-z_]{1,40}", k): raise ValueError("非法设置项")
                        c.execute("INSERT OR REPLACE INTO settings VALUES(?,?)", (k, json.dumps(v, ensure_ascii=False)))
                return self.send(200, {r["key"]: json.loads(r["value"]) for r in c.execute("SELECT * FROM settings")})
        if parts == ["export"]:
            with db() as c:
                out = {"exported_at": now(), "note": "附件文件不在此 JSON 中，见服务器数据目录 files/"}
                for t in list(TABLES) + ["dose_logs", "task_checks", "attachments", "settings"]:
                    out[t] = [row(r) for r in c.execute("SELECT * FROM %s" % t)]
            return self.send(200, json.dumps(out, ensure_ascii=False, indent=1), "application/json; charset=utf-8",
                             {"Content-Disposition": "attachment; filename=medical-export-%s.json" % date.today().isoformat(), "Cache-Control": "no-store"})
        # 附件
        if parts[:1] == ["records"] and len(parts) == 3 and parts[2] == "attachments":
            rid = int(parts[1])
            if method == "POST": return self.upload(rid)
            with db() as c:
                return self.send(200, [dict(r) for r in c.execute("SELECT id,record_id,filename,mime,size,created_at FROM attachments WHERE record_id=?", (rid,))])
        if parts[:1] == ["attachments"] and len(parts) == 2:
            aid = int(parts[1])
            with db() as c:
                a = c.execute("SELECT * FROM attachments WHERE id=?", (aid,)).fetchone()
                if not a: return self.err(404, "没有这个附件")
                if method == "DELETE":
                    c.execute("DELETE FROM attachments WHERE id=?", (aid,))
                    try: os.remove(os.path.join(FILES_DIR, a["stored"]))
                    except FileNotFoundError: pass
                    return self.send(200, {"ok": True})
            with open(os.path.join(FILES_DIR, a["stored"]), "rb") as f: data = f.read()
            inline = a["mime"].startswith("image/") or a["mime"] == "application/pdf"
            disp = ("inline" if inline else "attachment") + "; filename*=UTF-8''" + quote(a["filename"])
            return self.send(200, data, a["mime"], {"Content-Disposition": disp, "Cache-Control": "private, no-store"})
        # 通用 CRUD
        if parts and parts[0] in TABLES:
            return self.crud(method, parts, q)
        return self.err(404, "没有这个接口")

    def dose(self, b):
        mid = int(b["medication_id"]); ds = str(b["date"]); tm = str(b["time"]); st = b.get("status")
        with _lock, db() as c:
            m = c.execute("SELECT * FROM medications WHERE id=?", (mid,)).fetchone()
            if not m: raise ValueError("没有这个药")
            old = c.execute("SELECT * FROM dose_logs WHERE medication_id=? AND sched_date=? AND sched_time=?", (mid, ds, tm)).fetchone()
            if tm == "prn":   # 按需用药：每次新增一条
                tm = "prn-" + datetime.now().strftime("%H:%M:%S"); old = None
            amt = float(b.get("amount") or m["dose_amount"] or 0)
            def stock(delta):
                if m["stock_qty"] is not None:
                    c.execute("UPDATE medications SET stock_qty=MAX(0, stock_qty+?) WHERE id=?", (delta, mid))
            if old and old["status"] == "taken": stock(old["amount"] or 0)
            if old: c.execute("DELETE FROM dose_logs WHERE id=?", (old["id"],))
            if st in ("taken", "skipped"):
                c.execute("INSERT INTO dose_logs(member_id,medication_id,sched_date,sched_time,status,amount,logged_at,note) VALUES(?,?,?,?,?,?,?,?)",
                          (m["member_id"], mid, ds, tm, st, amt if st == "taken" else 0, now(), str(b.get("note", ""))[:200]))
                if st == "taken": stock(-amt)
        return self.send(200, {"ok": True})

    def upload(self, rid):
        n = int(self.headers.get("Content-Length") or 0)
        if n <= 0: raise ValueError("空文件")
        if n > MAX_UPLOAD: return self.err(413, "文件超过上限")
        name = os.path.basename(unquote(self.headers.get("X-Filename-Encoded") or "file"))[:120] or "file"
        mime = (self.headers.get("Content-Type") or "application/octet-stream").split(";")[0][:80]
        data = self.rfile.read(n)
        with db() as c:
            if not c.execute("SELECT 1 FROM records WHERE id=?", (rid,)).fetchone(): return self.err(404, "没有这条记录")
            stored = "%d-%s%s" % (rid, secrets.token_hex(8), os.path.splitext(name)[1][:10].lower())
            with open(os.path.join(FILES_DIR, stored), "wb") as f: f.write(data)
            cur = c.execute("INSERT INTO attachments(record_id,filename,mime,size,stored,created_at) VALUES(?,?,?,?,?,?)", (rid, name, mime, n, stored, now()))
        return self.send(200, {"ok": True, "id": cur.lastrowid})

    def crud(self, method, parts, q):
        t = parts[0]; fields = TABLES[t]
        with db() as c:
            if method == "GET" and len(parts) == 1:
                sql, args = "SELECT * FROM %s" % t, []
                conds = []
                for k in ("member_id", "category", "doctor_id"):
                    if k in q and k in fields: conds.append("%s=?" % k); args.append(q[k][0])
                if "q" in q and t == "records":
                    conds.append("(title LIKE ? OR summary LIKE ? OR content LIKE ? OR hospital LIKE ? OR tags LIKE ?)"); args += ["%" + q["q"][0] + "%"] * 5
                if conds: sql += " WHERE " + " AND ".join(conds)
                sql += " ORDER BY " + ORDER[t]
                rows = [row(r) for r in c.execute(sql, args)]
                if t == "records":
                    ac = {r[0]: r[1] for r in c.execute("SELECT record_id, COUNT(*) FROM attachments GROUP BY record_id")}
                    for r in rows: r["attachment_count"] = ac.get(r["id"], 0)
                return self.send(200, rows)
            if method == "GET" and len(parts) == 2:
                r = c.execute("SELECT * FROM %s WHERE id=?" % t, (int(parts[1]),)).fetchone()
                return self.send(200, row(r)) if r else self.err(404, "没有这条记录")
            if method in ("POST", "PUT"):
                b = self.body_json()
                vals = {}
                for k in fields:
                    if k in b:
                        v = b[k]
                        if k in JSON_FIELDS: v = json.dumps(v if isinstance(v, list) else [], ensure_ascii=False)
                        elif v == "" and (k.endswith("_id") or k in ("height_cm","weight_kg","stock_qty","value","value2")): v = None
                        elif isinstance(v, str): v = v[:20000]
                        vals[k] = v
                vals["updated_at"] = now()
                if method == "POST":
                    if t == "members" and not vals.get("name"): raise ValueError("缺少姓名")
                    vals["created_at"] = vals["updated_at"]
                    cur = c.execute("INSERT INTO %s(%s) VALUES(%s)" % (t, ",".join(vals), ",".join("?" * len(vals))), list(vals.values()))
                    rid = cur.lastrowid
                else:
                    rid = int(parts[1])
                    c.execute("UPDATE %s SET %s WHERE id=?" % (t, ",".join("%s=?" % k for k in vals)), list(vals.values()) + [rid])
                return self.send(200, row(c.execute("SELECT * FROM %s WHERE id=?" % t, (rid,)).fetchone()))
            if method == "DELETE" and len(parts) == 2:
                rid = int(parts[1])
                if t == "members" and c.execute("SELECT COUNT(*) FROM members").fetchone()[0] <= 1:
                    raise ValueError("至少保留一位成员")
                if t == "records":
                    for a in c.execute("SELECT stored FROM attachments WHERE record_id=?", (rid,)).fetchall():
                        try: os.remove(os.path.join(FILES_DIR, a["stored"]))
                        except FileNotFoundError: pass
                if t == "members":
                    for a in c.execute("SELECT a.stored FROM attachments a JOIN records r ON r.id=a.record_id WHERE r.member_id=?", (rid,)).fetchall():
                        try: os.remove(os.path.join(FILES_DIR, a["stored"]))
                        except FileNotFoundError: pass
                c.execute("DELETE FROM %s WHERE id=?" % t, (rid,))
                return self.send(200, {"ok": True})
        return self.err(405, "不支持")

if __name__ == "__main__":
    init_db()
    srv = ThreadingHTTPServer((HOST, PORT), H)
    print("medical listening on http://%s:%d  data=%s" % (HOST, PORT, DATA_DIR), flush=True)
    srv.serve_forever()
