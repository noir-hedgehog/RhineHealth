/**
 * Static demo backend (GitHub Pages). Enabled only by `VITE_DEMO=1`.
 *
 * A browser-only re-implementation of the small part of `server.py` the UI uses.
 * Everything here is fictional sample data; edits live in this browser's
 * localStorage and never leave the device. There is no server and no password.
 */
export const DEMO = import.meta.env.VITE_DEMO === "1";

type Row = Record<string, any>;
interface Db {
  v: number; seq: Record<string, number>; settings: Row;
  members: Row[]; medications: Row[]; dose_logs: Row[]; doctors: Row[]; visits: Row[];
  records: Row[]; tasks: Row[]; task_checks: Row[]; measurements: Row[]; devices: Row[];
}
const KEY = "medical-demo-db-v1";
const SESSION_KEY = "medical-demo-session";
const SEED_VERSION = 1;
const TABLES = ["members", "medications", "doctors", "visits", "records", "tasks", "measurements", "devices"] as const;
const FIELDS: Record<string, string[]> = {
  members: ["name","relation","gender","birth_date","blood_type","height_cm","weight_kg","allergies","conditions","history","family_history","emergency_contact","insurance","notes","color","sort"],
  medications: ["member_id","name","spec","form","purpose","dose_amount","dose_unit","with_food","schedule_type","times","weekdays","interval_days","start_date","end_date","prescriber","stock_qty","low_stock","expiry_date","active","notes"],
  doctors: ["member_id","name","hospital","department","title","phone","notes"],
  visits: ["member_id","doctor_id","visit_date","hospital","department","reason","result","follow_up","notes"],
  records: ["member_id","category","title","record_date","hospital","department","doctor_id","summary","content","metrics","tags"],
  tasks: ["member_id","title","kind","due_date","time","weekdays","interval_n","category","notes","active"],
  measurements: ["member_id","type","value","value2","unit","measured_at","source","note"],
  devices: ["member_id","name","type","brand","status","last_sync","notes"],
};
const JSON_FIELDS = new Set(["times", "weekdays", "metrics"]);
const ORDER: Record<string, (a: Row, b: Row) => number> = {
  members: (a, b) => a.sort - b.sort || a.id - b.id,
  medications: (a, b) => b.active - a.active || cmp(a.name, b.name),
  doctors: (a, b) => cmp(a.name, b.name),
  visits: (a, b) => cmp(b.visit_date, a.visit_date) || b.id - a.id,
  records: (a, b) => cmp(b.record_date, a.record_date) || b.id - a.id,
  tasks: (a, b) => b.active - a.active || cmp(a.due_date, b.due_date) || a.id - b.id,
  measurements: (a, b) => cmp(b.measured_at, a.measured_at),
  devices: (a, b) => a.id - b.id,
};
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/* ---------- date helpers (local time) ---------- */
const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const nowStr = () => { const d = new Date(); return `${ymd(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };
const pdate = (s: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ""); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
const addDays = (d: Date, n: number) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() + n); return x; };
const dayDiff = (a: Date, b: Date) => Math.round((Date.UTC(a.getFullYear(), a.getMonth(), a.getDate()) - Date.UTC(b.getFullYear(), b.getMonth(), b.getDate())) / 86400000);
const isoWeekday = (d: Date) => d.getDay() || 7;

/* ---------- storage ---------- */
let db: Db | undefined;
let attachments: Array<{ id: number; record_id: number; filename: string; mime: string; size: number; created_at: string; url: string }> = [];

function seed(): Db {
  const T = new Date();
  const D = (n: number) => ymd(addDays(T, n));
  const now = nowStr();
  const s: Db = { v: SEED_VERSION, seq: {}, settings: {}, members: [], medications: [], dose_logs: [], doctors: [], visits: [], records: [], tasks: [], task_checks: [], measurements: [], devices: [] };
  const ins = (t: keyof Db & string, o: Row) => {
    s.seq[t] = (s.seq[t] || 0) + 1;
    const r: Row = { id: s.seq[t], ...o };
    if (t !== "dose_logs" && t !== "task_checks") { r.created_at = now; r.updated_at = now; }
    (s as any)[t].push(withDefaults(t, r));
    return r.id as number;
  };
  const me = ins("members", { name: "示例·林小满", relation: "本人", gender: "男", birth_date: "1994-05-20", blood_type: "O", height_cm: 176, weight_kg: 70.5,
    allergies: "示例：青霉素类（皮疹）\n示例：芒果", conditions: "示例：季节性鼻炎", history: "示例：2019 年阑尾手术", family_history: "示例：父亲高血压",
    emergency_contact: "示例·林大山 138****0000", insurance: "城镇职工医保（示例）", color: "#c4a77d", sort: 0 });
  const dad = ins("members", { name: "示例·林大山", relation: "父亲", gender: "男", birth_date: "1962-09-01", conditions: "示例：高血压（自记）", color: "#b9a3d9", sort: 1 });
  ins("members", { name: "示例·周小禾", relation: "母亲", gender: "女", birth_date: "1965-03-12", color: "#9fbf8f", sort: 2 });
  const m1 = ins("medications", { member_id: me, name: "维生素D3 软胶囊（示例）", spec: "400IU×60粒", form: "胶囊", dose_amount: 1, dose_unit: "粒", with_food: "随餐", schedule_type: "daily", times: ["08:30"], start_date: D(-20), stock_qty: 5, low_stock: 7, expiry_date: D(200), purpose: "示例：自行补充" });
  const m2 = ins("medications", { member_id: me, name: "鼻喷雾剂（示例）", spec: "120喷", form: "喷雾", dose_amount: 2, dose_unit: "喷", schedule_type: "daily", times: ["08:00", "21:00"], start_date: D(-10), end_date: D(20), stock_qty: 96, expiry_date: D(20), purpose: "示例：按门诊医嘱", prescriber: "示例医院 耳鼻喉科" });
  ins("medications", { member_id: me, name: "益生菌粉（示例）", spec: "2g×20袋", form: "颗粒", dose_amount: 1, dose_unit: "袋", with_food: "饭后", schedule_type: "weekly", weekdays: [1, 3, 5], times: ["13:00"], stock_qty: 12 });
  ins("medications", { member_id: me, name: "退热贴（示例）", form: "外用", dose_amount: 1, dose_unit: "贴", schedule_type: "prn", times: [], stock_qty: 6 });
  ins("medications", { member_id: dad, name: "降压药（示例名）", spec: "每片 5mg", dose_amount: 1, dose_unit: "片", schedule_type: "daily", times: ["07:30"], stock_qty: 40, purpose: "示例：按医嘱" });
  for (let i = 1; i <= 6; i++) {
    const ds = D(-i);
    ins("dose_logs", { member_id: me, medication_id: m1, sched_date: ds, sched_time: "08:30", status: i !== 3 ? "taken" : "skipped", amount: 1, logged_at: ds + " 08:41:00" });
    if (i < 6) for (const tm of ["08:00", "21:00"]) if (!(i === 2 && tm === "21:00"))
      ins("dose_logs", { member_id: me, medication_id: m2, sched_date: ds, sched_time: tm, status: "taken", amount: 2, logged_at: `${ds} ${tm}:10` });
  }
  ins("dose_logs", { member_id: me, medication_id: m2, sched_date: D(0), sched_time: "08:00", status: "taken", amount: 2, logged_at: D(0) + " 08:05:00" });
  const d1 = ins("doctors", { member_id: me, name: "示例·王医生", hospital: "示例市第一人民医院", department: "耳鼻喉科", title: "主治医师", notes: "示例：周三上午门诊" });
  const d2 = ins("doctors", { member_id: me, name: "示例·李医生", hospital: "示例社区卫生服务中心", department: "全科", title: "医师" });
  ins("visits", { member_id: me, doctor_id: d1, visit_date: D(-10), hospital: "示例市第一人民医院", department: "耳鼻喉科", reason: "示例：鼻塞两周", result: "示例：开了鼻喷雾剂，一个月后复诊", follow_up: D(6) });
  ins("visits", { member_id: me, doctor_id: d2, visit_date: D(-60), hospital: "示例社区卫生服务中心", department: "全科", reason: "示例：年度随访" });
  ins("records", { member_id: me, category: "病历", title: "耳鼻喉科门诊病历（示例）", record_date: D(-10), hospital: "示例市第一人民医院", department: "耳鼻喉科", doctor_id: d1, summary: "示例：门诊记录，医嘱见正文。", content: "主诉：示例文字\n医嘱：示例文字", tags: "鼻炎 示例" });
  ins("records", { member_id: me, category: "处方", title: "门诊处方（示例）", record_date: D(-10), hospital: "示例市第一人民医院", doctor_id: d1, summary: "鼻喷雾剂 ×1（示例）" });
  ins("records", { member_id: me, category: "体检报告", title: "年度体检（示例数据）", record_date: D(-38), hospital: "示例体检中心", summary: "示例：数值为虚构，仅演示表格格式。",
    metrics: [{ name: "示例指标A", value: "5.4", unit: "mmol/L", ref: "3.9-6.1" }, { name: "示例指标B", value: "7.2", unit: "mmol/L", ref: "0-5.2" }, { name: "示例指标C", value: "118", unit: "g/L", ref: "130-175" }, { name: "示例指标D", value: "阴性", unit: "", ref: "阴性" }] });
  ins("records", { member_id: me, category: "报告单", title: "血常规（示例）", record_date: D(-10), hospital: "示例市第一人民医院" });
  ins("records", { member_id: dad, category: "住院记录", title: "出院小结（示例）", record_date: D(-400), hospital: "示例市中心医院" });
  const t1 = ins("tasks", { member_id: me, title: "早上量一次血压", category: "测量", kind: "daily", due_date: D(-30), time: "07:40" });
  ins("tasks", { member_id: me, title: "散步 30 分钟", category: "运动", kind: "daily", due_date: D(-30), time: "19:30" });
  ins("tasks", { member_id: me, title: "耳鼻喉科复诊（示例）", category: "复查", kind: "once", due_date: D(0), time: "09:30" });
  ins("tasks", { member_id: me, title: "整理药箱、清过期药", category: "事项", kind: "monthly", due_date: D(0) });
  ins("task_checks", { task_id: t1, check_date: D(0), done_at: D(0) + " 07:45:00" });
  [[70.5, 0, 0, 0], [70.9, 118, 76, 68], [71.2, 121, 79, 72]].forEach(([w, sys, dia, hr], i) => {
    const ts = `${D(-i * 3)} 07:4${i}:00`;
    ins("measurements", { member_id: me, type: "体重", value: w, unit: "kg", measured_at: ts, source: "体脂秤（示例）" });
    if (sys) ins("measurements", { member_id: me, type: "血压", value: sys, value2: dia, unit: "mmHg", measured_at: ts });
    if (hr) ins("measurements", { member_id: me, type: "心率", value: hr, unit: "次/分", measured_at: ts });
  });
  ins("devices", { member_id: me, name: "手环（示例）", type: "手环手表", brand: "某品牌健康 App", status: "手动记录", last_sync: D(0) + " 02:42" });
  ins("devices", { member_id: me, name: "体脂秤（示例）", type: "体脂秤", brand: "—", status: "未连接" });
  return s;
}

/** Column defaults, mirroring the SQLite schema. */
function withDefaults(t: string, r: Row): Row {
  const base: Record<string, Row> = {
    members: { relation: "本人", gender: "", birth_date: "", blood_type: "", height_cm: null, weight_kg: null, allergies: "", conditions: "", history: "", family_history: "", emergency_contact: "", insurance: "", notes: "", color: "#c4a77d", sort: 0 },
    medications: { spec: "", form: "片", purpose: "", dose_amount: 1, dose_unit: "片", with_food: "不限", schedule_type: "daily", times: ["08:00"], weekdays: [], interval_days: 1, start_date: "", end_date: "", prescriber: "", stock_qty: null, low_stock: 7, expiry_date: "", active: 1, notes: "" },
    doctors: { hospital: "", department: "", title: "", phone: "", notes: "" },
    visits: { doctor_id: null, hospital: "", department: "", reason: "", result: "", follow_up: "", notes: "" },
    records: { record_date: "", hospital: "", department: "", doctor_id: null, summary: "", content: "", metrics: [], tags: "" },
    tasks: { kind: "once", due_date: "", time: "", weekdays: [], interval_n: 1, category: "事项", notes: "", active: 1 },
    measurements: { value: null, value2: null, unit: "", source: "手动", note: "" },
    devices: { type: "其他", brand: "", status: "未连接", last_sync: "", notes: "" },
  };
  return { ...(base[t] || {}), ...r };
}

function load(): Db {
  if (db) return db;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) { const p = JSON.parse(raw) as Db; if (p.v === SEED_VERSION) return (db = p); }
  } catch { /* fall through to a fresh seed */ }
  db = seed(); save();
  return db;
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* quota: keep memory copy */ } }
export function demoReset() { db = undefined; attachments = []; localStorage.removeItem(KEY); }

/* ---------- schedule logic (port of server.py) ---------- */
function medDue(m: Row, d: Date) {
  if (!m.active || m.schedule_type === "prn") return false;
  const sd = pdate(m.start_date), ed = pdate(m.end_date);
  if (sd && d < sd) return false;
  if (ed && d > ed) return false;
  switch (m.schedule_type) {
    case "daily": return true;
    case "weekly": return (m.weekdays || []).includes(isoWeekday(d));
    case "interval": return dayDiff(d, sd || d) % Math.max(1, Number(m.interval_days) || 1) === 0;
  }
  return false;
}
function taskDue(t: Row, d: Date) {
  if (!t.active) return false;
  const dd = pdate(t.due_date);
  if (t.kind === "once") return dd !== null && dd <= d;
  if (dd && d < dd) return false;
  switch (t.kind) {
    case "daily": return true;
    case "weekly": return (t.weekdays || []).includes(isoWeekday(d));
    case "interval": return dd === null || dayDiff(d, dd) % Math.max(1, Number(t.interval_n) || 1) === 0;
    case "monthly": return dd === null || d.getDate() === dd.getDate();
  }
  return false;
}
function todayView(mid: number, d: Date) {
  const s = load(); const ds = ymd(d);
  const meds = s.medications.filter(m => m.member_id === mid);
  const logs = new Map(s.dose_logs.filter(l => l.member_id === mid && l.sched_date === ds).map(l => [`${l.medication_id}|${l.sched_time}`, l]));
  const doses: Row[] = [];
  for (const m of meds) if (medDue(m, d)) for (const tm of m.times || []) {
    const lg = logs.get(`${m.id}|${tm}`);
    doses.push({ medication_id: m.id, name: m.name, spec: m.spec, time: tm, dose_amount: m.dose_amount, dose_unit: m.dose_unit, with_food: m.with_food, status: lg ? lg.status : "pending", logged_at: lg ? lg.logged_at : null });
  }
  const prn_logs = s.dose_logs.filter(l => l.member_id === mid && l.sched_date === ds && String(l.sched_time).startsWith("prn"))
    .map(l => ({ ...l, name: s.medications.find(m => m.id === l.medication_id)?.name }));
  doses.sort((a, b) => cmp(a.time, b.time));
  const tasks: Row[] = [];
  for (const t0 of s.tasks.filter(t => t.member_id === mid)) {
    if (!taskDue(t0, d)) continue;
    const t = { ...t0 };
    const key = t.kind !== "once" ? ds : "once";
    const ck = s.task_checks.find(c => c.task_id === t.id && c.check_date === key);
    const dd = pdate(t.due_date);
    if (t.kind === "once" && ck && dd && dd < d) continue;
    t.done = !!ck; t.done_at = ck ? ck.done_at : null; t.check_key = key;
    t.overdue = t.kind === "once" && dd !== null && dd < d;
    tasks.push(t);
  }
  tasks.sort((a, b) => Number(a.done) - Number(b.done) || cmp(a.time || "99", b.time || "99"));
  const alerts: Row[] = [];
  for (const m of meds) {
    if (!m.active) continue;
    if (m.stock_qty !== null && m.low_stock !== null) {
      const perDay = m.schedule_type === "daily" ? (m.dose_amount || 0) * (m.times || []).length : 0;
      const days = perDay ? Math.floor(m.stock_qty / perDay) : null;
      if ((days !== null && days <= m.low_stock) || m.stock_qty <= 0)
        alerts.push({ type: "stock", medication_id: m.id, name: m.name, stock_qty: m.stock_qty, unit: m.dose_unit, days });
    }
    const ex = pdate(m.expiry_date);
    if (ex && dayDiff(ex, d) <= 30) alerts.push({ type: "expiry", medication_id: m.id, name: m.name, expiry_date: m.expiry_date, days: dayDiff(ex, d) });
  }
  for (const v of s.visits.filter(v => v.member_id === mid && v.follow_up)) {
    const fd = pdate(v.follow_up);
    if (fd && dayDiff(fd, d) >= 0 && dayDiff(fd, d) <= 14)
      alerts.push({ type: "follow_up", visit_id: v.id, date: v.follow_up, name: (v.hospital || "") + (v.department || ""), days: dayDiff(fd, d) });
  }
  const adherence = [];
  for (let i = 6; i >= 0; i--) {
    const x = addDays(d, -i), xs = ymd(x);
    const planned = meds.filter(m => medDue(m, x)).reduce((n, m) => n + (m.times || []).length, 0);
    const taken = s.dose_logs.filter(l => l.member_id === mid && l.sched_date === xs && l.status === "taken" && !String(l.sched_time).startsWith("prn")).length;
    adherence.push({ date: xs, planned, taken: Math.min(taken, planned) });
  }
  return { date: ds, doses, prn_logs, tasks, alerts, adherence };
}

function doseWrite(b: Row) {
  const s = load();
  const mid = Number(b.medication_id), ds = String(b.date); let tm = String(b.time); const st = b.status;
  const m = s.medications.find(x => x.id === mid);
  if (!m) throw new Error("没有这个药");
  let old = s.dose_logs.find(l => l.medication_id === mid && l.sched_date === ds && l.sched_time === tm);
  if (tm === "prn") { const d = new Date(); tm = `prn-${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; old = undefined; }
  const amt = Number(b.amount || m.dose_amount || 0);
  const stock = (delta: number) => { if (m.stock_qty !== null && m.stock_qty !== undefined) m.stock_qty = Math.max(0, m.stock_qty + delta); };
  if (old && old.status === "taken") stock(old.amount || 0);
  if (old) s.dose_logs = s.dose_logs.filter(l => l !== old);
  if (st === "taken" || st === "skipped") {
    s.seq.dose_logs = (s.seq.dose_logs || 0) + 1;
    s.dose_logs.push({ id: s.seq.dose_logs, member_id: m.member_id, medication_id: mid, sched_date: ds, sched_time: tm, status: st, amount: st === "taken" ? amt : 0, logged_at: nowStr(), note: String(b.note || "").slice(0, 200) });
    if (st === "taken") stock(-amt);
  }
  save();
  return { ok: true };
}

function cascadeDelete(t: string, id: number) {
  const s = load();
  const dropAtt = (rids: number[]) => { attachments = attachments.filter(a => !rids.includes(a.record_id)); };
  if (t === "members") {
    if (s.members.length <= 1) throw new Error("至少保留一位成员");
    dropAtt(s.records.filter(r => r.member_id === id).map(r => r.id));
    const mids = s.medications.filter(m => m.member_id === id).map(m => m.id);
    const tids = s.tasks.filter(x => x.member_id === id).map(x => x.id);
    s.dose_logs = s.dose_logs.filter(l => !mids.includes(l.medication_id));
    s.task_checks = s.task_checks.filter(c => !tids.includes(c.task_id));
    for (const k of ["medications", "doctors", "visits", "records", "tasks", "measurements", "devices"] as const) s[k] = s[k].filter(r => r.member_id !== id);
  } else if (t === "medications") s.dose_logs = s.dose_logs.filter(l => l.medication_id !== id);
  else if (t === "tasks") s.task_checks = s.task_checks.filter(c => c.task_id !== id);
  else if (t === "records") dropAtt([id]);
  else if (t === "doctors") { s.visits.forEach(v => { if (v.doctor_id === id) v.doctor_id = null; }); s.records.forEach(r => { if (r.doctor_id === id) r.doctor_id = null; }); }
  (s as any)[t] = (s as any)[t].filter((r: Row) => r.id !== id);
}

function crud(method: string, parts: string[], q: URLSearchParams, body: Row) {
  const s = load(); const t = parts[0]; const fields = FIELDS[t]; const rows: Row[] = (s as any)[t];
  if (method === "GET" && parts.length === 1) {
    let out = rows.slice();
    for (const k of ["member_id", "category", "doctor_id"]) if (q.has(k) && fields.includes(k)) out = out.filter(r => String(r[k]) === q.get(k));
    if (q.has("q") && t === "records") { const k = q.get("q")!.toLowerCase(); out = out.filter(r => [r.title, r.summary, r.content, r.hospital, r.tags].some(v => String(v || "").toLowerCase().includes(k))); }
    out.sort(ORDER[t]);
    out = out.map(r => ({ ...r }));
    if (t === "records") for (const r of out) r.attachment_count = attachments.filter(a => a.record_id === r.id).length;
    return out;
  }
  if (method === "GET" && parts.length === 2) {
    const r = rows.find(x => x.id === Number(parts[1]));
    if (!r) throw new DemoHttpError(404, "没有这条记录");
    return { ...r };
  }
  if (method === "POST" || method === "PUT") {
    const vals: Row = {};
    for (const k of fields) if (k in body) {
      let v = body[k];
      if (JSON_FIELDS.has(k)) v = Array.isArray(v) ? v : [];
      else if (v === "" && (k.endsWith("_id") || ["height_cm", "weight_kg", "stock_qty", "value", "value2"].includes(k))) v = null;
      else if (typeof v === "string") v = v.slice(0, 20000);
      vals[k] = v;
    }
    vals.updated_at = nowStr();
    if (method === "POST") {
      if (t === "members" && !vals.name) throw new Error("缺少姓名");
      s.seq[t] = (s.seq[t] || 0) + 1;
      const r = withDefaults(t, { id: s.seq[t], ...vals, created_at: vals.updated_at });
      rows.push(r); save(); return { ...r };
    }
    const r = rows.find(x => x.id === Number(parts[1]));
    if (!r) throw new DemoHttpError(404, "没有这条记录");
    Object.assign(r, vals); save(); return { ...r };
  }
  if (method === "DELETE" && parts.length === 2) { cascadeDelete(t, Number(parts[1])); save(); return { ok: true }; }
  throw new DemoHttpError(405, "不支持");
}

export class DemoHttpError extends Error { constructor(public status: number, message: string) { super(message); } }

/* ---------- public surface used by api.ts ---------- */
export function demoLoggedIn() { return localStorage.getItem(SESSION_KEY) === "1"; }

export function demoRequest(method: string, rawPath: string, body?: unknown): unknown {
  const url = new URL(rawPath.replace(/^\//, ""), "http://demo.invalid/");
  const parts = url.pathname.split("/").filter(Boolean); const q = url.searchParams;
  const b = (body && typeof body === "object" ? body : {}) as Row;
  if (parts[0] === "login") { localStorage.setItem(SESSION_KEY, "1"); return { ok: true }; }
  if (parts[0] === "session") return { ok: demoLoggedIn() };
  if (!demoLoggedIn()) throw new DemoHttpError(401, "未登录");
  if (parts[0] === "logout" || parts[0] === "logout-all") { localStorage.removeItem(SESSION_KEY); return { ok: true }; }
  const s = load();
  switch (parts[0]) {
    case "today": return todayView(Number(q.get("member_id")), pdate(q.get("date") || "") || new Date());
    case "dose": return doseWrite(b);
    case "task-check": {
      const tid = Number(b.task_id), key = String(b.check_key);
      s.task_checks = s.task_checks.filter(c => !(c.task_id === tid && c.check_date === key));
      if (b.done) { s.seq.task_checks = (s.seq.task_checks || 0) + 1; s.task_checks.push({ id: s.seq.task_checks, task_id: tid, check_date: key, done_at: nowStr() }); }
      save(); return { ok: true };
    }
    case "summary": {
      const mid = Number(q.get("member_id")); const records: Row = {};
      for (const r of s.records.filter(r => r.member_id === mid)) records[r.category] = (records[r.category] || 0) + 1;
      const n = (t: keyof Db) => (s[t] as Row[]).filter(r => r.member_id === mid).length;
      return { records, medications: s.medications.filter(m => m.member_id === mid && m.active).length, doctors: n("doctors"), visits: n("visits"), tasks: n("tasks"), devices: n("devices"), measurements: n("measurements") };
    }
    case "dose-history":
      return s.dose_logs.filter(l => l.medication_id === Number(q.get("medication_id")))
        .sort((a, c) => cmp(c.sched_date, a.sched_date) || cmp(c.sched_time, a.sched_time)).slice(0, 60);
    case "settings":
      if (method === "PUT") { Object.assign(s.settings, b); save(); }
      return s.settings;
    case "records":
      if (parts[2] === "attachments") return attachments.filter(a => a.record_id === Number(parts[1])).map(({ url: _u, ...a }) => a);
      break;
    case "attachments":
      if (method === "DELETE") { attachments = attachments.filter(a => a.id !== Number(parts[1])); return { ok: true }; }
      throw new DemoHttpError(404, "没有这个附件");
  }
  if (FIELDS[parts[0]]) return crud(method, parts, q, b);
  throw new DemoHttpError(404, "没有这个接口");
}

export function demoUpload(recordId: number, file: File) {
  const id = attachments.reduce((n, a) => Math.max(n, a.id), 0) + 1;
  attachments.push({ id, record_id: recordId, filename: file.name, mime: file.type || "application/octet-stream", size: file.size, created_at: nowStr(), url: URL.createObjectURL(file) });
  return { ok: true, id };
}
export function attachmentUrl(id: number) {
  if (!DEMO) return `/api/attachments/${id}`;
  return attachments.find(a => a.id === id)?.url || "#";
}
export function demoExport() {
  const s = load();
  const out = { exported_at: nowStr(), note: "DEMO · 演示数据，全部为虚构示例。", ...s, attachments: attachments.map(({ url: _u, ...a }) => a) };
  const blob = new Blob([JSON.stringify(out, null, 1)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = `medical-demo-export-${ymd(new Date())}.json`;
  document.body.appendChild(a); a.click(); a.remove();
}
