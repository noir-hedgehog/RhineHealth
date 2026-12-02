import { api, ApiError } from "./api";
import { DEMO, attachmentUrl, demoExport, demoReset } from "./demo";
import { escapeHtml } from "./html";
import {
  type ArchiveRecord,
  type HealthKind,
  archiveColumns,
  columnFiles,
  records,
  setRecords,
} from "./data";
import "./health-ui.css";

export type HealthHooks = {
  notify: (message: string) => void;
  afterReload: (preferId?: string) => void;
  selectById: (id: string, open?: boolean) => void;
  openModal?: (kind: string) => void;
};

const CATS = ["病历", "处方", "体检报告", "报告单", "住院记录"];
const COLORS = ["#c4a77d", "#e8d5c4", "#b9a3d9", "#9fbf8f", "#e0b26a", "#9ec3e6", "#e08a7a"];
const VT: Record<string, string> = {
  体重: "kg", 血压: "mmHg", 心率: "次/分", 血糖: "mmol/L", 体温: "℃", 血氧: "%", 睡眠: "小时", 步数: "步",
};
const DEV_TYPES = ["体脂秤", "手环手表", "血糖仪", "血压仪", "其他"];
const MID_KEY = "med_mid";

export type Member = {
  id: number; name: string; relation?: string; color?: string;
  allergies?: string; conditions?: string; history?: string; family_history?: string;
  [k: string]: unknown;
};

type Today = {
  date: string;
  doses: Array<Record<string, unknown>>;
  tasks: Array<Record<string, unknown>>;
  alerts: Array<Record<string, unknown>>;
  adherence?: Array<{ date: string; planned: number; taken: number }>;
};

export const bag = {
  members: [] as Member[],
  mid: 0,
  today: { date: "", doses: [], tasks: [], alerts: [] } as Today,
  medications: [] as Array<Record<string, unknown>>,
  records: [] as Array<Record<string, unknown>>,
  doctors: [] as Array<Record<string, unknown>>,
  visits: [] as Array<Record<string, unknown>>,
  tasks: [] as Array<Record<string, unknown>>,
  measurements: [] as Array<Record<string, unknown>>,
  devices: [] as Array<Record<string, unknown>>,
};

let hooks: HealthHooks = {
  notify: () => {},
  afterReload: () => {},
  selectById: () => {},
};

export function setHealthHooks(next: HealthHooks) { hooks = next; }
export function currentMember(): Member | undefined {
  return bag.members.find((m) => m.id === bag.mid) || bag.members[0];
}
export function memberLabel() { return currentMember()?.name || "访客"; }

const todayStr = () => new Date().toISOString().slice(0, 10);

async function loadMembers() {
  bag.members = await api.get<Member[]>("members");
  const saved = Number(localStorage.getItem(MID_KEY) || 0);
  bag.mid = bag.members.some((m) => m.id === saved) ? saved : (bag.members[0]?.id || 0);
}

export async function switchMember(id: number) {
  bag.mid = id;
  localStorage.setItem(MID_KEY, String(id));
  await loadLibrary();
  hooks.afterReload();
  hooks.notify("已切换到 " + (currentMember()?.name || ""));
}

function recOf(
  kind: HealthKind, code: number, prefix: string, category: string,
  title: string, en: string, department: string, date: string,
  lead: string, clearance: string, abstract: string, findings: string[],
  ref: Record<string, unknown>,
): ArchiveRecord {
  return {
    id: `${prefix}-${String(code).padStart(3, "0")}`,
    code, title, en, department, category, date, lead, clearance, abstract, findings,
    source: "#", kind, ref,
  };
}

function padCode(n: number, i: number) { return n * 10 + (i + 1); }

export async function loadLibrary() {
  if (!bag.mid) await loadMembers();
  const mid = bag.mid;
  if (!mid) { setRecords([]); return; }
  const [today, medications, recs, doctors, visits, tasks, measurements, devices] = await Promise.all([
    api.get<Today>(`today?member_id=${mid}&date=${todayStr()}`),
    api.get<Array<Record<string, unknown>>>(`medications?member_id=${mid}`),
    api.get<Array<Record<string, unknown>>>(`records?member_id=${mid}`),
    api.get<Array<Record<string, unknown>>>(`doctors?member_id=${mid}`),
    api.get<Array<Record<string, unknown>>>(`visits?member_id=${mid}`),
    api.get<Array<Record<string, unknown>>>(`tasks?member_id=${mid}`),
    api.get<Array<Record<string, unknown>>>(`measurements?member_id=${mid}`),
    api.get<Array<Record<string, unknown>>>(`devices?member_id=${mid}`),
  ]);
  bag.today = today;
  bag.medications = medications;
  bag.records = recs;
  bag.doctors = doctors;
  bag.visits = visits;
  bag.tasks = tasks;
  bag.measurements = measurements;
  bag.devices = devices;

  const out: ArchiveRecord[] = [];
  let n = 0;
  const next = () => ++n;

  for (const d of today.doses) {
    const st = String(d.status || "pending");
    const clearance = st === "taken" ? "已服" : st === "skipped" ? "已跳过" : "待服";
    out.push(recOf("dose", next(), "D", "今日用药",
      String(d.name), d.time ? String(d.time) : "DOSE",
      String(d.spec || d.dose_unit || ""), today.date,
      `${d.dose_amount ?? ""}${d.dose_unit ?? ""}`, clearance,
      `${d.time} · 每次 ${d.dose_amount ?? ""}${d.dose_unit ?? ""}${d.with_food && d.with_food !== "不限" ? " · " + d.with_food : ""}`,
      [clearance, String(d.spec || "")].filter(Boolean), d));
  }
  for (const a of today.alerts) {
    const typ = String(a.type);
    const title = typ === "stock" ? `余量不足 · ${a.name}` : typ === "expiry" ? `临期 · ${a.name}` : `复诊提醒 · ${a.name || ""}`;
    out.push(recOf("alert", next(), "A", "今日用药", title, typ.toUpperCase(), "提醒", today.date,
      String(a.name || ""), typ === "expiry" ? "临期" : "提醒",
      typ === "stock" ? `剩余 ${a.stock_qty ?? "—"} ${a.unit || ""}，约 ${a.days ?? "—"} 天` :
        typ === "expiry" ? `有效期 ${a.expiry_date}（${a.days} 天）` : `复诊 ${a.date}（${a.days} 天后）`,
      [title], a));
  }
  if (!today.doses.length && !today.alerts.length) {
    out.push(recOf("empty", next(), "Z", "今日用药", "今日暂无待服", "NO DOSES", "健康", today.date, "—", "空",
      "今天没有排进用药计划的药品。可在药箱中添加。", [], {}));
  }

  for (const t of today.tasks) {
    out.push(recOf("task", next(), "T", "健康事项", String(t.title), String(t.category || "TASK"),
      String(t.kind || ""), String(t.due_date || today.date), String(t.time || ""),
      t.done ? "已完成" : t.overdue ? "过期" : "待做",
      t.notes ? String(t.notes) : (t.done ? "已打卡" : "今日待办"),
      [t.done ? "已完成" : "未完成"], t));
  }
  // recent vitals as files in 健康事项 so the column isn't empty
  for (const v of measurements.slice(0, 8)) {
    const val = v.value2 != null ? `${v.value}/${v.value2}` : String(v.value ?? "—");
    out.push(recOf("vital", next(), "I", "健康事项", `${v.type} ${val} ${v.unit || ""}`, "VITAL",
      String(v.type), String(v.measured_at || "").slice(0, 16), memberLabel(), "体征",
      String(v.note || "最近一次测量"), [String(v.type), val], v));
  }
  if (!today.tasks.length && !measurements.length) {
    out.push(recOf("empty", next(), "Z", "健康事项", "暂无事项或体征", "NO TASKS", "健康", today.date, "—", "空",
      "可以新建健康事项，或记一笔体征。", [], {}));
  }

  for (const r of recs) {
    const findings = [
      r.summary && String(r.summary),
      r.hospital && String(r.hospital),
      r.department && String(r.department),
    ].filter(Boolean) as string[];
    out.push(recOf("record", next(), "R", "病历夹", String(r.title), String(r.category || "RECORD"),
      String(r.department || r.hospital || ""), String(r.record_date || ""),
      String(r.hospital || ""), String(r.category || "病历"),
      String(r.summary || r.content || "病历记录"), findings, r));
  }
  if (!recs.length) {
    out.push(recOf("empty", next(), "Z", "病历夹", "病历夹是空的", "NO FILES", "就医", today.date, "—", "空",
      "可以新建病历、处方或体检报告，并在详情里上传照片或 PDF。", [], {}));
  }

  for (const m of medications) {
    out.push(recOf("medication", next(), "M", "药箱", String(m.name), String(m.spec || "MEDICATION"),
      String(m.form || m.dose_unit || ""), String(m.start_date || ""),
      String(m.prescriber || ""), m.active ? "在用" : "已停",
      `${m.dose_amount ?? ""}${m.dose_unit ?? ""} · ${schedText(m)}${m.stock_qty != null ? " · 余 " + m.stock_qty : ""}`,
      [String(m.purpose || ""), String(m.notes || "")].filter(Boolean), m));
  }
  if (!medications.length) {
    out.push(recOf("empty", next(), "Z", "药箱", "药箱是空的", "NO MEDS", "药箱", today.date, "—", "空",
      "添加正在服用或备用的药品，今日用药会按规律出现在第一列。", [], {}));
  }

  for (const v of visits) {
    out.push(recOf("visit", next(), "V", "就诊", `${v.hospital || "就诊"} ${v.department || ""}`.trim(),
      String(v.visit_date || "VISIT"), String(v.department || ""), String(v.visit_date || ""),
      String(v.reason || ""), v.follow_up ? "待复诊" : "已就诊",
      String(v.reason || v.notes || "就诊记录"), [String(v.advice || "")].filter(Boolean), v));
  }
  for (const d of doctors) {
    out.push(recOf("doctor", next(), "C", "就诊", String(d.name), String(d.title || "DOCTOR"),
      String(d.department || ""), "", String(d.hospital || ""), "医生",
      [d.hospital, d.department, d.phone, d.notes].filter(Boolean).join(" · ") || "就诊医生",
      [String(d.hospital || "")].filter(Boolean), d));
  }
  if (!visits.length && !doctors.length) {
    out.push(recOf("empty", next(), "Z", "就诊", "还没有就诊记录", "NO VISITS", "就医", today.date, "—", "空",
      "可以添加医生和每次就诊的记录。", [], {}));
  }

  setRecords(out);
}

function schedText(m: Record<string, unknown>) {
  const t = String(m.schedule_type || "daily");
  const times = Array.isArray(m.times) ? (m.times as string[]).join(" ") : "";
  if (t === "prn") return "按需";
  if (t === "weekly") return "每周 " + ((m.weekdays as number[]) || []).join(",") + " " + times;
  if (t === "interval") return `每 ${m.interval_days || 1} 天 ${times}`;
  return "每天 " + times;
}

function parseRange(ref: string) {
  const m = String(ref || "").match(/(-?\d+(?:\.\d+)?)\s*[-–~～]\s*(-?\d+(?:\.\d+)?)/);
  return m ? [+m[1], +m[2]] as const : null;
}
function metricFlag(x: { flag?: string; value?: string; ref?: string }) {
  if (x.flag) return x.flag;
  const v = parseFloat(String(x.value)); const r = parseRange(String(x.ref || ""));
  if (isNaN(v) || !r) return "";
  return v > r[1] ? "↑" : v < r[0] ? "↓" : "";
}
export function parseMetrics(txt: string) {
  return txt.split(/\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
    const c = l.split(/\t|\s{2,}|\s*[,，|]\s*/).map((s) => s.trim()).filter(Boolean);
    if (c.length < 2) return null;
    return { name: c[0], value: c[1], unit: c[2] || "", ref: c.slice(3).join(" ") };
  }).filter(Boolean).filter((x) => x && !/^项目/.test(x.name)) as { name: string; value: string; unit: string; ref: string }[];
}

/* ---------- Detail HTML (Rhine tabs, mapped to health layers) ---------- */

export function healthOverview(r: ArchiveRecord) {
  const p = r.ref;
  if (r.kind === "dose") {
    const st = String(p.status || "pending");
    return `<div class="panel-label">TODAY / 今日用药</div>
      <p>${escapeHtml(r.abstract)}</p>
      <div class="health-actions">
        <button type="button" class="solid-button check ${st === "taken" ? "on" : ""}" data-dose="taken" data-mid="${p.medication_id}" data-time="${escapeHtml(String(p.time))}" data-date="${escapeHtml(bag.today.date)}">已服 <span>记录打卡</span></button>
        <button type="button" class="export-button check ${st === "skipped" ? "on" : ""}" data-dose="skipped" data-mid="${p.medication_id}" data-time="${escapeHtml(String(p.time))}" data-date="${escapeHtml(bag.today.date)}">跳过</button>
      </div>
      <p class="log-note">${st === "taken" && p.logged_at ? "已于 " + escapeHtml(String(p.logged_at)) + " 记录。" : "打卡会按余量自动扣减。本站不提供用药建议。"}</p>`;
  }
  if (r.kind === "task") {
    return `<div class="panel-label">TASK / 健康事项</div>
      <p>${escapeHtml(r.abstract)}</p>
      <div class="health-actions">
        <button type="button" class="solid-button check ${p.done ? "on" : ""}" data-task-check="${p.id}" data-key="${escapeHtml(String(p.check_key || ""))}" data-done="${p.done ? "0" : "1"}">${p.done ? "撤销完成" : "标记完成"}</button>
        <button type="button" class="export-button" data-edit="task" data-id="${p.id}">编辑</button>
      </div>`;
  }
  if (r.kind === "medication") {
    return `<div class="panel-label">MEDICATION / 药品</div>
      <p>${escapeHtml(r.abstract)}</p>
      <dl class="metadata"><div><dt>规律</dt><dd>${escapeHtml(schedText(p))}</dd></div>
      <div><dt>余量</dt><dd>${p.stock_qty != null ? escapeHtml(String(p.stock_qty)) + " " + escapeHtml(String(p.dose_unit || "")) : "未记录"}</dd></div>
      <div><dt>有效期</dt><dd>${escapeHtml(String(p.expiry_date || "—"))}</dd></div>
      <div><dt>用途</dt><dd>${escapeHtml(String(p.purpose || "—"))}</dd></div></dl>
      <div class="health-actions">
        ${String(p.schedule_type) === "prn" ? `<button type="button" class="solid-button" data-dose="taken" data-mid="${p.id}" data-time="prn" data-date="${todayStr()}">记一次按需</button>` : ""}
        <button type="button" class="export-button" data-edit="medication" data-id="${p.id}">编辑药品</button>
      </div>`;
  }
  if (r.kind === "record") {
    return `<div class="panel-label">ABSTRACT / 摘要</div>
      <p style="white-space:pre-wrap">${escapeHtml(String(p.summary || r.abstract))}</p>
      <div class="health-actions">
        <button type="button" class="export-button" data-edit="record" data-id="${p.id}">编辑</button>
        <button type="button" class="export-button" data-act="metrics" data-id="${p.id}">录入检验指标</button>
      </div>`;
  }
  if (r.kind === "visit") {
    return `<div class="panel-label">VISIT / 就诊</div>
      <p>${escapeHtml(String(p.reason || r.abstract))}</p>
      <p>${p.advice ? "医嘱：" + escapeHtml(String(p.advice)) : ""}</p>
      <div class="health-actions"><button type="button" class="export-button" data-edit="visit" data-id="${p.id}">编辑</button></div>`;
  }
  if (r.kind === "doctor") {
    return `<div class="panel-label">DOCTOR / 医生</div>
      <p>${escapeHtml([p.hospital, p.department, p.title, p.phone].filter(Boolean).join(" · "))}</p>
      <div class="health-actions"><button type="button" class="export-button" data-edit="doctor" data-id="${p.id}">编辑</button></div>`;
  }
  if (r.kind === "vital") {
    const val = p.value2 != null ? `${p.value}/${p.value2}` : String(p.value ?? "—");
    return `<div class="panel-label">VITAL / 体征</div>
      <p>${escapeHtml(String(p.type))} ${escapeHtml(val)} ${escapeHtml(String(p.unit || ""))}</p>
      <p class="log-note">${escapeHtml(String(p.measured_at || ""))} ${escapeHtml(String(p.note || ""))}</p>
      <div class="health-actions"><button type="button" class="export-button" data-edit="vital" data-id="${p.id}">编辑</button></div>`;
  }
  if (r.kind === "alert") {
    return `<div class="panel-label">NOTICE / 提醒</div><p>${escapeHtml(r.abstract)}</p>`;
  }
  return `<div class="panel-label">NOTE</div><p>${escapeHtml(r.abstract)}</p>
    <div class="health-actions">${emptyActions(r.category)}</div>`;
}

function emptyActions(category: string) {
  if (category === "今日用药" || category === "药箱") return `<button type="button" class="solid-button" data-edit="medication" data-id="">添加药品</button>`;
  if (category === "健康事项") return `<button type="button" class="solid-button" data-edit="task" data-id="">新建事项</button><button type="button" class="export-button" data-edit="vital" data-id="">记一笔体征</button>`;
  if (category === "病历夹") return `<button type="button" class="solid-button" data-edit="record" data-id="">新建记录</button>`;
  return `<button type="button" class="solid-button" data-edit="visit" data-id="">记一次就诊</button><button type="button" class="export-button" data-edit="doctor" data-id="">添加医生</button>`;
}

export function healthNotes(r: ArchiveRecord) {
  const p = r.ref;
  if (r.kind === "record") {
    const metrics = (p.metrics as Array<{ name: string; value: string; unit?: string; ref?: string }>) || [];
    const rows = metrics.map((x) => {
      const f = metricFlag(x);
      const cls = f === "↑" ? "hi" : f === "↓" ? "lo" : "";
      return `<tr><td>${escapeHtml(x.name)}</td><td class="${cls}">${escapeHtml(x.value)} ${f}</td><td>${escapeHtml(x.unit || "")}</td><td>${escapeHtml(x.ref || "")}</td></tr>`;
    }).join("");
    const body = p.content ? `<div class="panel-label">CONTENT / 正文</div><p style="white-space:pre-wrap">${escapeHtml(String(p.content))}</p>` : "";
    return `<div class="panel-label">LAB VALUES / 检验指标</div>
      ${metrics.length ? `<div class="tbl-wrap"><table class="tbl"><tr><th>项目</th><th>结果</th><th>单位</th><th>参考范围</th></tr>${rows}</table></div><p class="log-note">↑↓ 只是与参考范围的数值比较，解读请以医生为准。</p>` : `<p>可以把报告里「项目 结果 单位 参考范围」表格粘贴进来。</p>`}
      <div class="health-actions"><button type="button" class="export-button" data-act="metrics" data-id="${p.id}">录入指标</button></div>
      ${body}
      <div class="panel-label">ATTACHMENTS / 附件</div>
      <div id="attach-list" data-rid="${p.id}"><p class="log-note">载入中…</p></div>
      <label class="health-upload">上传照片或 PDF<input id="upl" type="file" accept="image/*,application/pdf" data-rid="${p.id}"></label>`;
  }
  if (r.kind === "medication") {
    return `<div class="panel-label">DOSE LOG / 最近打卡</div><div id="dose-history" data-mid="${p.id}"><p class="log-note">载入中…</p></div>`;
  }
  if (r.kind === "dose") {
    const m = bag.medications.find((x) => x.id === p.medication_id);
    return `<div class="panel-label">MEDICATION / 对应药品</div>
      <p>${escapeHtml(String(m?.name || p.name))} ${escapeHtml(String(m?.spec || ""))}</p>
      <p>${m ? escapeHtml(schedText(m)) : ""}</p>
      <div class="health-actions"><button type="button" class="export-button" data-edit="medication" data-id="${p.medication_id}">打开药品档案</button></div>`;
  }
  const notes = r.findings.filter(Boolean);
  return `<div class="panel-label">NOTES / 记录</div>${notes.length ? `<ol class="research-notes">${notes.map((f, i) => `<li><span>${String(i + 1).padStart(2, "0")}</span>${escapeHtml(f)}</li>`).join("")}</ol>` : "<p>没有更多分层信息。</p>"}`;
}

export function healthTabs(r: ArchiveRecord) {
  if (r.kind === "record") {
    return [
      { id: "overview", no: "01", label: "概述" },
      { id: "notes", no: "02", label: "信息层" },
      { id: "history", no: "03", label: "附件与访问" },
    ];
  }
  if (r.kind === "medication" || r.kind === "dose") {
    return [
      { id: "overview", no: "01", label: "概述" },
      { id: "notes", no: "02", label: "打卡与药品" },
      { id: "history", no: "03", label: "访问" },
    ];
  }
  return [
    { id: "overview", no: "01", label: "概述" },
    { id: "notes", no: "02", label: "记录" },
    { id: "history", no: "03", label: "访问" },
  ];
}

export function healthHistory(r: ArchiveRecord, logHtml: string) {
  if (r.kind === "record") {
    return healthNotes(r);
  }
  return `<div class="panel-label">ACCESS LOG / 本次访问</div>${logHtml}<p class="log-note">会话已通过口令验证。本站只做个人档案与用药记录，不提供诊断或用药建议，不替代就医。</p>`;
}

export async function hydrateDetail(root: HTMLElement, r: ArchiveRecord) {
  const upl = root.querySelector<HTMLInputElement>("#upl");
  if (upl) {
    await refreshAttachments(root, Number(upl.dataset.rid));
    upl.onchange = async () => {
      const f = upl.files?.[0]; if (!f) return;
      try {
        await api.upload(Number(upl.dataset.rid), f);
        hooks.notify("已上传 " + f.name);
        await refreshAttachments(root, Number(upl.dataset.rid));
      } catch (e) { hooks.notify((e as Error).message); }
      upl.value = "";
    };
  }
  const hist = root.querySelector<HTMLElement>("#dose-history");
  if (hist) {
    try {
      const rows = await api.get<Array<Record<string, unknown>>>(`dose-history?medication_id=${hist.dataset.mid}`);
      hist.innerHTML = rows.length
        ? `<div class="tbl-wrap"><table class="tbl"><tr><th>日期</th><th>计划</th><th>状态</th><th>记录于</th></tr>${rows.map((h) => `<tr><td>${escapeHtml(String(h.sched_date).slice(5))}</td><td>${escapeHtml(String(h.sched_time).startsWith("prn") ? "按需" : String(h.sched_time))}</td><td>${h.status === "taken" ? "已服" : "跳过"}</td><td>${escapeHtml(String(h.logged_at || "").slice(5, 16))}</td></tr>`).join("")}</table></div>`
        : `<p>还没有打卡。打开概述即可记录。</p>`;
    } catch (e) { hist.innerHTML = `<p>${escapeHtml((e as Error).message)}</p>`; }
  }
}

async function refreshAttachments(root: HTMLElement, rid: number) {
  const box = root.querySelector("#attach-list"); if (!box) return;
  try {
    const atts = await api.get<Array<{ id: number; filename: string; mime: string; size: number; created_at: string }>>(`records/${rid}/attachments`);
    box.innerHTML = atts.length ? atts.map((a) => `<div class="attach-row">${a.mime.startsWith("image/") ? `<img src="${attachmentUrl(a.id)}" alt="">` : `<span class="attach-file">PDF</span>`}<a href="${attachmentUrl(a.id)}" target="_blank" rel="noopener">${escapeHtml(a.filename)}<small>${(a.size / 1024).toFixed(0)} KB · ${escapeHtml(a.created_at.slice(0, 10))}</small></a><button type="button" class="export-button" data-delatt="${a.id}">删除</button></div>`).join("") : `<p>拍照或选择 PDF 上传。</p>`;
  } catch (e) { box.innerHTML = `<p>${escapeHtml((e as Error).message)}</p>`; }
}

export async function handleHealthClick(el: HTMLElement, r: ArchiveRecord): Promise<boolean> {
  const dose = el.dataset.dose;
  if (dose === "taken" || dose === "skipped") {
    try {
      await api.post("dose", {
        medication_id: Number(el.dataset.mid),
        date: el.dataset.date,
        time: el.dataset.time,
        status: dose,
      });
      const id = r.id;
      await loadLibrary();
      hooks.afterReload(id);
      hooks.notify(dose === "taken" ? "已记录服用" : "已标记跳过");
    } catch (e) { hooks.notify((e as Error).message); }
    return true;
  }
  if (el.dataset.taskCheck) {
    try {
      await api.post("task-check", {
        task_id: Number(el.dataset.taskCheck),
        check_key: el.dataset.key,
        done: el.dataset.done === "1",
      });
      const id = r.id;
      await loadLibrary();
      hooks.afterReload(id);
      hooks.notify(el.dataset.done === "1" ? "已完成" : "已撤销");
    } catch (e) { hooks.notify((e as Error).message); }
    return true;
  }
  if (el.dataset.delatt) {
    if (!confirm("删除这个附件？")) return true;
    try {
      await api.del("attachments/" + el.dataset.delatt);
      const root = el.closest(".detail-content") || document.body;
      await refreshAttachments(root as HTMLElement, Number((root.querySelector("#upl") as HTMLElement | null)?.dataset.rid || r.ref.id));
      hooks.notify("已删除附件");
    } catch (e) { hooks.notify((e as Error).message); }
    return true;
  }
  if (el.dataset.edit) {
    await openEditor(el.dataset.edit, el.dataset.id ? Number(el.dataset.id) : undefined, r);
    return true;
  }
  if (el.dataset.act === "metrics") {
    await openMetrics(Number(el.dataset.id || r.ref.id));
    return true;
  }
  if (el.dataset.switch) {
    await switchMember(Number(el.dataset.switch));
    return true;
  }
  return false;
}

/* ---------- Editors (terminal modal, not a foreign card wall) ---------- */

function formRoot() {
  let el = document.getElementById("health-form");
  if (!el) {
    el = document.createElement("div");
    el.id = "health-form";
    document.getElementById("stage")?.appendChild(el);
  }
  return el;
}

function closeForm() {
  const el = document.getElementById("health-form");
  if (el) el.innerHTML = "";
}

function openForm(title: string, en: string, body: string, onSubmit: (fd: FormData, form: HTMLFormElement) => Promise<void>, danger?: { label: string; confirm: string; run: () => Promise<void> }) {
  const root = formRoot();
  root.innerHTML = `<div class="modal-backdrop health-form-backdrop"><section class="terminal-modal" role="dialog" aria-modal="true">
    <div class="modal-top"><span>HEALTH DATABASE / ${escapeHtml(en)}</span><button type="button" data-close-form aria-label="关闭">CLOSE <span>×</span></button></div>
    <h2>${escapeHtml(en)}<small>${escapeHtml(title)}</small></h2>
    <form id="hf" class="health-form">${body}
      <div class="health-actions"><button type="submit" class="solid-button">保存</button>${danger ? `<button type="button" class="export-button" data-danger>${escapeHtml(danger.label)}</button>` : ""}</div>
    </form>
  </section></div>`;
  const form = root.querySelector<HTMLFormElement>("#hf")!;
  root.querySelector("[data-close-form]")?.addEventListener("click", closeForm);
  root.querySelector(".health-form-backdrop")?.addEventListener("click", (e) => { if (e.target === e.currentTarget) closeForm(); });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    try { await onSubmit(new FormData(form), form); closeForm(); }
    catch (err) { hooks.notify((err as Error).message); }
  });
  root.querySelector("[data-danger]")?.addEventListener("click", async () => {
    if (!danger || !confirm(danger.confirm)) return;
    try { await danger.run(); closeForm(); } catch (err) { hooks.notify((err as Error).message); }
  });
}

function field(name: string, label: string, type: string, opt: Record<string, unknown> = {}, value: unknown = "") {
  const val = value == null ? "" : String(value);
  const req = opt.req ? "required" : "";
  const ph = escapeHtml(String(opt.ph || ""));
  if (type === "textarea") return `<label class="field"><span>${label}</span><textarea name="${name}" placeholder="${ph}">${escapeHtml(val)}</textarea></label>`;
  if (type === "select") {
    const opts = (opt.options as Array<string | [string, string]>).map((o) => {
      const [k, t] = Array.isArray(o) ? o : [o, o];
      return `<option value="${escapeHtml(String(k))}" ${String(k) === val ? "selected" : ""}>${escapeHtml(String(t))}</option>`;
    }).join("");
    return `<label class="field"><span>${label}</span><select name="${name}">${opts}</select></label>`;
  }
  if (type === "seg") {
    const opts = (opt.options as Array<string | [string, string]>).map((o) => {
      const [k, t] = Array.isArray(o) ? o : [o, o];
      return `<label class="seg"><input type="radio" name="${name}" value="${escapeHtml(String(k))}" ${String(k) === val ? "checked" : ""}><span>${escapeHtml(String(t))}</span></label>`;
    }).join("");
    return `<div class="field"><span>${label}</span><div class="seg-row">${opts}</div></div>`;
  }
  if (type === "check") return `<label class="field row"><input type="checkbox" name="${name}" ${val && val !== "0" && val !== "false" ? "checked" : ""}><span>${label}</span></label>`;
  if (type === "times") {
    const times = Array.isArray(value) ? (value as string[]).join(", ") : val;
    return `<label class="field"><span>${label}</span><input name="${name}" value="${escapeHtml(times)}" placeholder="08:00, 12:00, 21:00"></label>`;
  }
  if (type === "weekdays") {
    const set = new Set((value as number[]) || []);
    const days = [[1,"一"],[2,"二"],[3,"三"],[4,"四"],[5,"五"],[6,"六"],[7,"日"]];
    return `<div class="field"><span>${label}</span><div class="seg-row">${days.map(([k,t]) => `<label class="seg"><input type="checkbox" name="wd-${k}" ${set.has(Number(k)) ? "checked" : ""}><span>${t}</span></label>`).join("")}</div></div>`;
  }
  if (type === "color") {
    return `<div class="field"><span>${label}</span><div class="seg-row">${COLORS.map((c) => `<label class="seg color"><input type="radio" name="${name}" value="${c}" ${c === (val || COLORS[0]) ? "checked" : ""}><span style="background:${c}"></span></label>`).join("")}</div></div>`;
  }
  return `<label class="field"><span>${label}</span><input name="${name}" type="${type}" value="${escapeHtml(val)}" placeholder="${ph}" ${req} ${type === "number" ? 'step="any" inputmode="decimal"' : ""}></label>`;
}

function readForm(form: HTMLFormElement) {
  const fd = new FormData(form);
  const o: Record<string, unknown> = {};
  for (const [k, v] of fd.entries()) {
    if (k.startsWith("wd-")) continue;
    o[k] = String(v);
  }
  form.querySelectorAll<HTMLInputElement>('input[type="checkbox"]').forEach((c) => {
    if (c.name && !c.name.startsWith("wd-")) o[c.name] = c.checked;
  });
  if (form.querySelector("[name=times]")) {
    o.times = String(o.times || "").split(/[,，\s]+/).map((s) => s.trim()).filter(Boolean);
  }
  const wds: number[] = [];
  form.querySelectorAll<HTMLInputElement>('input[name^="wd-"]').forEach((c) => { if (c.checked) wds.push(Number(c.name.slice(3))); });
  if (form.querySelector("[name^=wd-]")) o.weekdays = wds;
  for (const k of ["dose_amount","interval_days","stock_qty","low_stock","height_cm","weight_kg","value","value2","interval_n","doctor_id"]) {
    if (k in o && o[k] === "") o[k] = null;
    else if (k in o && o[k] != null && o[k] !== "") o[k] = Number(o[k]);
  }
  if ("active" in o) o.active = o.active ? 1 : 0;
  return o;
}

async function afterSave(preferId?: string) {
  await loadLibrary();
  hooks.afterReload(preferId);
  hooks.notify("已保存");
}

async function openEditor(kind: string, id?: number, current?: ArchiveRecord) {
  const mid = bag.mid;
  if (kind === "medication") {
    const m = bag.medications.find((x) => x.id === id);
    openForm(m ? "编辑药品" : "添加药品", "MEDICATION",
      field("name","药名","text",{req:1}, m?.name) +
      field("spec","规格","text",{ph:"如 0.5g×24片"}, m?.spec) +
      field("form","剂型","select",{options:["片","胶囊","颗粒","口服液","滴剂","喷雾","外用","注射","其他"]}, m?.form || "片") +
      field("dose_amount","每次用量","number",{}, m?.dose_amount ?? 1) +
      field("dose_unit","单位","text",{}, m?.dose_unit || "片") +
      field("schedule_type","服用规律","seg",{options:[["daily","每天"],["weekly","每周几"],["interval","每隔 N 天"],["prn","按需"]]}, m?.schedule_type || "daily") +
      field("times","服药时间","times",{}, m?.times || ["08:00"]) +
      field("weekdays","每周哪几天","weekdays",{}, m?.weekdays) +
      field("interval_days","间隔天数","number",{}, m?.interval_days ?? 2) +
      field("with_food","与进餐","seg",{options:["不限","饭前","随餐","饭后","空腹","睡前"]}, m?.with_food || "不限") +
      field("start_date","开始日期","date",{}, m?.start_date || todayStr()) +
      field("end_date","结束日期","date",{ph:"留空=长期"}, m?.end_date) +
      field("stock_qty","剩余数量","number",{}, m?.stock_qty) +
      field("low_stock","剩几天提醒","number",{}, m?.low_stock ?? 7) +
      field("expiry_date","有效期至","date",{}, m?.expiry_date) +
      field("purpose","用途","text",{}, m?.purpose) +
      field("prescriber","开药医生/医院","text",{}, m?.prescriber) +
      field("notes","备注","textarea",{}, m?.notes) +
      field("active","正在服用","check",{}, m ? m.active : 1),
      async (_fd, form) => {
        const b = readForm(form); if (!b.name) throw new Error("请填药名");
        b.member_id = mid;
        if (b.schedule_type !== "prn" && !(b.times as string[]).length) throw new Error("至少一个服药时间");
        const x = await api[m ? "put" : "post"](m ? "medications/" + m.id : "medications", b) as { id: number };
        await afterSave(current?.kind === "medication" || !m ? undefined : current?.id);
        if (!m) hooks.selectById(records.find((r) => r.kind === "medication" && r.ref.id === x.id)?.id || "", true);
      },
      m ? { label: "删除药品", confirm: `删除「${m.name}」和它的打卡记录？`, run: async () => { await api.del("medications/" + m.id); await afterSave(); } } : undefined,
    );
    return;
  }
  if (kind === "record") {
    const r = bag.records.find((x) => x.id === id);
    const docs = bag.doctors;
    openForm(r ? "编辑记录" : "新建记录", "FILE",
      field("category","分类","seg",{options:CATS}, r?.category || "病历") +
      field("title","标题","text",{req:1,ph:"如：年度体检、门诊病历"}, r?.title) +
      field("record_date","日期","date",{}, r?.record_date || todayStr()) +
      field("department","科室","text",{}, r?.department) +
      field("hospital","医院/机构","text",{}, r?.hospital) +
      field("doctor_id","医生","select",{options:[["","—"], ...docs.map((d) => [String(d.id), `${d.name} · ${d.hospital || ""}`])]}, r?.doctor_id || "") +
      field("summary","摘要","textarea",{}, r?.summary) +
      field("content","正文 / 医嘱原文","textarea",{}, r?.content) +
      field("tags","标签","text",{ph:"空格分隔"}, r?.tags),
      async (_fd, form) => {
        const b = readForm(form); if (!b.title) throw new Error("请填标题");
        b.member_id = mid;
        const x = await api[r ? "put" : "post"](r ? "records/" + r.id : "records", b) as { id: number };
        await loadLibrary();
        const rec = records.find((it) => it.kind === "record" && it.ref.id === (r?.id || x.id));
        hooks.afterReload(rec?.id);
        hooks.notify("已保存");
        if (rec) hooks.selectById(rec.id, true);
      },
      r ? { label: "删除记录", confirm: "删除这条记录和附件？", run: async () => { await api.del("records/" + r.id); await afterSave(); } } : undefined,
    );
    return;
  }
  if (kind === "doctor") {
    const d = bag.doctors.find((x) => x.id === id);
    openForm(d ? "编辑医生" : "添加医生", "DOCTOR",
      field("name","医生姓名","text",{req:1}, d?.name) +
      field("hospital","医院","text",{}, d?.hospital) +
      field("department","科室","text",{}, d?.department) +
      field("title","职称","text",{}, d?.title) +
      field("phone","联系方式","text",{}, d?.phone) +
      field("notes","备注","textarea",{}, d?.notes),
      async (_fd, form) => {
        const b = readForm(form); if (!b.name) throw new Error("请填姓名"); b.member_id = mid;
        await api[d ? "put" : "post"](d ? "doctors/" + d.id : "doctors", b); await afterSave();
      },
      d ? { label: "删除医生", confirm: "删除这位医生？", run: async () => { await api.del("doctors/" + d.id); await afterSave(); } } : undefined,
    );
    return;
  }
  if (kind === "visit") {
    const v = bag.visits.find((x) => x.id === id);
    const docs = bag.doctors;
    openForm(v ? "编辑就诊" : "记一次就诊", "VISIT",
      field("visit_date","日期","date",{}, v?.visit_date || todayStr()) +
      field("hospital","医院","text",{}, v?.hospital) +
      field("department","科室","text",{}, v?.department) +
      field("doctor_id","医生","select",{options:[["","—"], ...docs.map((d) => [String(d.id), String(d.name)])]}, v?.doctor_id || "") +
      field("reason","原因","text",{}, v?.reason) +
      field("advice","医生怎么说","textarea",{}, v?.advice) +
      field("follow_up","复诊日期","date",{}, v?.follow_up) +
      field("notes","备注","textarea",{}, v?.notes),
      async (_fd, form) => {
        const b = readForm(form); b.member_id = mid;
        await api[v ? "put" : "post"](v ? "visits/" + v.id : "visits", b); await afterSave();
      },
      v ? { label: "删除就诊", confirm: "删除这次就诊记录？", run: async () => { await api.del("visits/" + v.id); await afterSave(); } } : undefined,
    );
    return;
  }
  if (kind === "task") {
    const t = bag.tasks.find((x) => x.id === id) || bag.today.tasks.find((x) => x.id === id);
    openForm(t ? "编辑事项" : "新建事项", "TASK",
      field("title","事项","text",{req:1,ph:"如：量血压、复查"}, t?.title) +
      field("category","类型","seg",{options:["事项","复查","测量","运动","习惯"]}, t?.category || "事项") +
      field("kind","重复","seg",{options:[["once","一次"],["daily","每天"],["weekly","每周几"],["interval","每隔 N 天"],["monthly","每月"]]}, t?.kind || "once") +
      field("due_date","日期 / 起始","date",{}, t?.due_date || todayStr()) +
      field("time","时间","time",{}, t?.time) +
      field("weekdays","每周哪几天","weekdays",{}, t?.weekdays) +
      field("interval_n","间隔天数","number",{}, t?.interval_n ?? 2) +
      field("notes","备注","textarea",{}, t?.notes) +
      field("active","有效","check",{}, t ? t.active : 1),
      async (_fd, form) => {
        const b = readForm(form); if (!b.title) throw new Error("请填事项"); b.member_id = mid;
        await api[t ? "put" : "post"](t ? "tasks/" + t.id : "tasks", b); await afterSave();
      },
      t ? { label: "删除事项", confirm: "删除这个事项？", run: async () => { await api.del("tasks/" + t.id); await afterSave(); } } : undefined,
    );
    return;
  }
  if (kind === "vital") {
    const v = bag.measurements.find((x) => x.id === id);
    const typ = String(v?.type || "体重");
    openForm(v ? "编辑测量" : "记一次测量", "VITAL",
      field("type","项目","seg",{options:Object.keys(VT)}, typ) +
      field("value","数值","number",{req:1}, v?.value) +
      field("value2","第二个数（血压填舒张压）","number",{}, v?.value2) +
      field("unit","单位","text",{}, v?.unit || VT[typ]) +
      field("measured_at","时间","datetime-local",{}, String(v?.measured_at || "").replace(" ", "T").slice(0, 16) || new Date().toISOString().slice(0, 16)) +
      field("note","备注","text",{}, v?.note),
      async (_fd, form) => {
        const b = readForm(form); if (b.value === "" || b.value == null) throw new Error("请填数值");
        b.member_id = mid; b.measured_at = String(b.measured_at || "").replace("T", " ");
        await api[v ? "put" : "post"](v ? "measurements/" + v.id : "measurements", b); await afterSave();
      },
      v ? { label: "删除", confirm: "删除这条测量？", run: async () => { await api.del("measurements/" + v.id); await afterSave(); } } : undefined,
    );
    const form = document.querySelector<HTMLFormElement>("#hf");
    form?.addEventListener("change", (e) => {
      const t = e.target as HTMLInputElement;
      if (t.name === "type") {
        const u = form.querySelector<HTMLInputElement>("[name=unit]");
        if (u) u.value = VT[t.value] || "";
      }
    });
    return;
  }
  if (kind === "device") {
    const d = bag.devices.find((x) => x.id === id);
    openForm(d ? "设备" : "添加设备", "DEVICE",
      field("name","名称","text",{req:1}, d?.name) +
      field("type","类型","seg",{options:DEV_TYPES}, d?.type || "手环手表") +
      field("brand","品牌 / App","text",{ph:"如：某品牌健康 App"}, d?.brand) +
      field("status","同步状态","seg",{options:["未连接","手动记录","已同步"]}, d?.status || "手动记录") +
      field("last_sync","上次同步/抄录","datetime-local",{}, String(d?.last_sync || "").replace(" ", "T").slice(0, 16)) +
      field("notes","备注","textarea",{}, d?.notes),
      async (_fd, form) => {
        const b = readForm(form); if (!b.name) throw new Error("请填名称");
        b.member_id = mid; b.last_sync = String(b.last_sync || "").replace("T", " ");
        await api[d ? "put" : "post"](d ? "devices/" + d.id : "devices", b); await afterSave();
      },
      d ? { label: "删除设备", confirm: "删除设备？", run: async () => { await api.del("devices/" + d.id); await afterSave(); } } : undefined,
    );
    return;
  }
  if (kind === "member") {
    const m = id ? bag.members.find((x) => x.id === id) : undefined;
    openForm(m ? "编辑档案" : "添加家人", "MEMBER",
      field("name","姓名/称呼","text",{req:1,ph:"例如：我、爸爸"}, m?.name) +
      field("relation","关系","seg",{options:["本人","配偶","父亲","母亲","子女","其他"]}, m?.relation || "其他") +
      field("gender","性别","select",{options:["","男","女"]}, m?.gender) +
      field("birth_date","出生日期","date",{}, m?.birth_date) +
      field("height_cm","身高 cm","number",{}, m?.height_cm) +
      field("weight_kg","体重 kg","number",{}, m?.weight_kg) +
      field("blood_type","血型","select",{options:["","A","B","AB","O","A Rh-","B Rh-","AB Rh-","O Rh-"]}, m?.blood_type) +
      field("allergies","过敏史","textarea",{ph:"药物 / 食物 / 其他"}, m?.allergies) +
      field("conditions","长期病情","textarea",{}, m?.conditions) +
      field("history","既往史 / 手术史","textarea",{}, m?.history) +
      field("family_history","家族史","textarea",{}, m?.family_history) +
      field("emergency_contact","紧急联系人","text",{}, m?.emergency_contact) +
      field("insurance","医保 / 商保","text",{}, m?.insurance) +
      field("notes","备注","textarea",{}, m?.notes) +
      field("color","头像颜色","color",{}, m?.color || COLORS[bag.members.length % COLORS.length]),
      async (_fd, form) => {
        const b = readForm(form); if (!b.name) throw new Error("请填姓名");
        const x = await api[m ? "put" : "post"](m ? "members/" + m.id : "members", b) as Member;
        if (!m) { bag.mid = x.id; localStorage.setItem(MID_KEY, String(x.id)); }
        await loadMembers(); await afterSave();
      },
      m && bag.members.length > 1 ? { label: "删除成员", confirm: `删除「${m.name}」及其所有记录？不可恢复`, run: async () => { await api.del("members/" + m.id); bag.mid = 0; localStorage.removeItem(MID_KEY); await loadMembers(); await afterSave(); } } : undefined,
    );
  }
}

async function openMetrics(rid: number) {
  const r = bag.records.find((x) => x.id === rid) || (await api.get<Record<string, unknown>>("records/" + rid));
  const metrics = (r.metrics as Array<{ name: string; value: string; unit: string; ref: string }>) || [];
  const txt = metrics.map((x) => [x.name, x.value, x.unit, x.ref].join("\t")).join("\n");
  openForm("录入检验指标", "LAB VALUES",
    `<p class="log-note">每行一项：项目、结果、单位、参考范围，用 Tab、两个空格或逗号分隔。可从报告文本里复制表格行。</p>
     <label class="field"><span>指标</span><textarea name="m" class="metrics-box" placeholder="示例项目A\t5.2\tmmol/L\t3.9-6.1">${escapeHtml(txt)}</textarea></label>
     <p id="mprev" class="log-note">识别到 ${metrics.length} 项</p>`,
    async (_fd, form) => {
      const parsed = parseMetrics(String(new FormData(form).get("m") || ""));
      await api.put("records/" + rid, { metrics: parsed });
      await loadLibrary();
      const rec = records.find((it) => it.kind === "record" && it.ref.id === rid);
      hooks.afterReload(rec?.id);
      hooks.notify("已保存 " + parsed.length + " 项");
    },
  );
  document.querySelector("[name=m]")?.addEventListener("input", (e) => {
    const n = parseMetrics((e.target as HTMLTextAreaElement).value).length;
    const p = document.getElementById("mprev"); if (p) p.textContent = `识别到 ${n} 项`;
  });
}

/* ---------- Me / lists markup for settings & hash pages ---------- */

export function meMarkup() {
  const m = currentMember();
  return `<div class="me-block">
    <h3>当前成员</h3>
    <p>${escapeHtml(m?.name || "—")} · ${escapeHtml(m?.relation || "")}</p>
    ${m?.allergies ? `<p class="allergy">过敏：${escapeHtml(String(m.allergies))}</p>` : ""}
    <div class="health-actions">
      <button type="button" class="export-button" data-edit="member" data-id="${m?.id || ""}">编辑档案</button>
    </div>
    <h3>我的家人</h3>
    <div class="member-list">${bag.members.map((x) => `<button type="button" class="member-item ${x.id === bag.mid ? "on" : ""}" data-switch="${x.id}"><i style="background:${escapeHtml(String(x.color || COLORS[0]))}"></i>${escapeHtml(x.name)}<small>${escapeHtml(x.relation || "")}</small></button>`).join("")}
    <button type="button" class="export-button" data-edit="member" data-id="">添加家人</button></div>
    <h3>设备</h3>
    <div class="device-list">${bag.devices.length ? bag.devices.map((d) => `<button type="button" class="member-item" data-edit="device" data-id="${d.id}">${escapeHtml(String(d.name))}<small>${escapeHtml(String(d.status || "未连接"))} · ${escapeHtml(String(d.brand || d.type || ""))}</small></button>`).join("") : "<p id='devices-empty'>连接硬件设备：目前只做状态记录，不对接第三方账号。</p>"}
    <button type="button" class="export-button" data-edit="device" data-id="">添加设备</button></div>
    <h3>数据</h3>
    <div class="health-actions">
      ${DEMO ? '<button type="button" class="export-button" data-act="demo-export">导出演示数据（JSON）</button><button type="button" class="export-button" data-act="demo-reset">重置演示数据</button>' : '<a class="export-button" href="/api/export" download>导出全部数据（JSON）</a>'}
      <button type="button" class="export-button" data-act="logout">退出登录</button>
      <button type="button" class="export-button" data-act="logout-all">退出所有设备</button>
    </div>
    ${DEMO ? '<p class="log-note demo-note">DEMO · 演示数据：这是纯前端静态演示，全部为虚构示例，修改只保存在你这个浏览器里（localStorage），不会上传。附件仅在本页会话内可见。</p>' : ""}<p class="log-note">本站只做档案与用药记录，不提供诊断或用药建议，不替代就医。界面基于 RhineLabUI（MIT，Copyright LBEILC）适配。</p>
  </div>`;
}

export function settingsHealthExtra() {
  return `<div class="settings-list health-settings">${meMarkup()}</div>`;
}

export async function handleGlobalHealthClick(el: HTMLElement) {
  if (el.dataset.act === "demo-export") { demoExport(); return true; }
  if (el.dataset.act === "demo-reset") {
    if (!confirm("清除你在演示里做的所有修改，恢复初始演示数据？")) return true;
    demoReset(); location.reload(); return true;
  }
  if (el.dataset.act === "logout") {
    await api.logout(); location.reload(); return true;
  }
  if (el.dataset.act === "logout-all") {
    if (!confirm("退出所有设备上的登录？")) return true;
    await api.logoutAll(); location.reload(); return true;
  }
  if (el.dataset.switch) { await switchMember(Number(el.dataset.switch)); return true; }
  if (el.dataset.edit) { await openEditor(el.dataset.edit, el.dataset.id ? Number(el.dataset.id) : undefined); return true; }
  if (el.dataset.nav) { applyHash("#/" + el.dataset.nav, true); return true; }
  return false;
}

/* ---------- Hash router ---------- */

export type RouteResult = {
  lane: number;
  openId?: string;
  list?: "records" | "meds" | "care" | "tasks" | "vitals" | "me" | "family" | "profile" | "devices" | "doctors" | "visits";
  filter?: string;
};

export function parseHash(hash = location.hash): RouteResult {
  const h = (hash || "#/health").replace(/^#/, "");
  const parts = h.split("/").filter(Boolean);
  const a = parts[0] || "health";
  if (a === "meds") return { lane: 3, list: "meds" };
  if (a === "med" && parts[1]) {
    const rec = records.find((r) => r.kind === "medication" && String(r.ref.id) === parts[1]);
    return { lane: 3, openId: rec?.id };
  }
  if (a === "care") return { lane: 2, list: "care" };
  if (a === "records") return { lane: 2, list: "records", filter: parts[1] ? decodeURIComponent(parts[1]) : "" };
  if ((a === "record" || a === "records") && parts[1] && /^\d+$/.test(parts[1])) {
    const rec = records.find((r) => r.kind === "record" && String(r.ref.id) === parts[1]);
    return { lane: 2, openId: rec?.id };
  }
  if (a === "tasks") return { lane: 1, list: "tasks" };
  if (a === "vitals") return { lane: 1, list: "vitals" };
  if (a === "doctors" || a === "visits") return { lane: 4, list: a };
  if (a === "me" || a === "family" || a === "profile" || a === "devices" || a === "settings") return { lane: 0, list: a === "settings" ? "me" : a as RouteResult["list"] };
  if (a === "health") return { lane: 0 };
  return { lane: 0 };
}

export function navSection(lane: number) {
  if (lane === 3) return "meds";
  if (lane === 2 || lane === 4) return "care";
  return "health";
}

export function listModalTitle(list: NonNullable<RouteResult["list"]>) {
  const map: Record<string, [string, string, string]> = {
    records: ["FILE DIRECTORY", "病历夹", "按分类浏览或打开一份档案"],
    care: ["CLINIC", "病历夹", "病历夹、就诊与医生"],
    meds: ["MEDICINE CABINET", "药箱", "正在用的药品"],
    tasks: ["TASKS", "健康事项", "全部事项"],
    vitals: ["VITALS", "体征记录", ""],
    me: ["PROFILE", "我的", ""],
    family: ["FAMILY", "我的家人", "点一下切换当前成员"],
    profile: ["PROFILE", "健康档案", "病史摘要"],
    devices: ["DEVICES", "设备", "连接硬件设备"],
    doctors: ["DOCTORS", "我的医生", ""],
    visits: ["VISITS", "就诊记录", ""],
  };
  return map[list] || ["DIRECTORY", "资料库", ""];
}

export function listModalBody(list: NonNullable<RouteResult["list"]>, filter = "") {
  const [en, cn] = listModalTitle(list);
  let body = "";
  if (list === "care") {
    body = `<div class="category-filters">${["", ...CATS].map((c) => `<button type="button" data-hash="#/records/${encodeURIComponent(c)}">${c || "全部"}</button>`).join("")}</div>
      <div class="result-header"><span>FILE / 档案</span><span>DEPARTMENT</span><span>DATE</span></div>
      <div class="search-results">${listRecords(filter)}</div>
      <div class="health-actions"><button type="button" class="solid-button" data-edit="record" data-id="">新建记录</button>
      <button type="button" class="export-button" data-hash="#/doctors">医生</button>
      <button type="button" class="export-button" data-hash="#/visits">就诊</button></div>`;
  } else if (list === "records") {
    body = `<div class="tabs-inline" id="record-cats">${["", ...CATS].map((c) => `<button type="button" data-cat="${escapeHtml(c)}" data-hash="#/records/${encodeURIComponent(c)}" class="${c === filter ? "on" : ""}">${c || "全部"}</button>`).join("")}</div>
      <div class="result-header"><span>FILE / 档案</span><span>DEPARTMENT</span><span>DATE</span></div>
      <div class="search-results">${listRecords(filter)}</div>
      <div class="health-actions"><button type="button" class="solid-button" data-act="new-record" data-edit="record" data-id="">新建记录</button></div>`;
  } else if (list === "meds") {
    const act = bag.medications.filter((m) => m.active);
    body = `<h3>正在用</h3><div class="search-results">${act.map((m) => listRow(records.find((r) => r.kind === "medication" && r.ref.id === m.id), String(m.name), String(m.spec || ""), m.active ? "在用" : "")).join("") || "<p>没有正在用的药品。</p>"}
      <h3>全部</h3><div class="search-results">${bag.medications.map((m) => listRow(records.find((r) => r.kind === "medication" && r.ref.id === m.id), String(m.name), String(m.spec || ""), m.active ? "在用" : "已停")).join("")}</div>
      <div class="health-actions"><button type="button" class="solid-button" data-act="new-med" data-edit="medication" data-id="">添加药品</button></div>`;
  } else if (list === "tasks") {
    body = `<h2 id="tasks-heading">全部事项</h2><div class="search-results">${bag.tasks.map((t) => listRow(records.find((r) => r.kind === "task" && r.ref.id === t.id) || records.find((r) => r.kind === "task" && r.title === t.title), String(t.title), String(t.kind), t.active ? "" : "停用")).join("") || "<p>还没有事项。</p>"}
      <div class="health-actions"><button type="button" class="solid-button" data-edit="task" data-id="">新建事项</button></div>`;
  } else if (list === "vitals") {
    const rows = bag.measurements.slice(0, 40).map((v) => `<tr><td>${escapeHtml(String(v.measured_at || "").slice(0, 16))}</td><td>${escapeHtml(String(v.type))}</td><td>${escapeHtml(v.value2 != null ? `${v.value}/${v.value2}` : String(v.value))} ${escapeHtml(String(v.unit || ""))}</td></tr>`).join("");
    body = `<div class="tbl-wrap"><table class="tbl"><tr><th>时间</th><th>项目</th><th>数值</th></tr>${rows || "<tr><td colspan=3>还没有记录</td></tr>"}</table></div>
      <div class="health-actions"><button type="button" class="solid-button" data-act="new-vital" data-edit="vital" data-id="">记一笔</button></div>`;
  } else if (list === "doctors") {
    body = `<div class="search-results">${bag.doctors.map((d) => listRow(records.find((r) => r.kind === "doctor" && r.ref.id === d.id), String(d.name), String(d.hospital || ""), String(d.department || ""))).join("") || "<p>还没有医生记录</p>"}
      <div class="health-actions"><button type="button" class="solid-button" data-edit="doctor" data-id="">添加医生</button></div>`;
  } else if (list === "visits") {
    body = `<div class="search-results">${bag.visits.map((v) => listRow(records.find((r) => r.kind === "visit" && r.ref.id === v.id), `${v.visit_date || ""} ${v.hospital || ""}`, String(v.department || ""), String(v.reason || ""))).join("") || "<p>还没有就诊记录</p>"}
      <div class="health-actions"><button type="button" class="solid-button" data-edit="visit" data-id="">记一次</button></div>`;
  } else if (list === "devices") {
    body = `<h2>连接硬件设备</h2>${meMarkup()}`;
  } else if (list === "profile") {
    const m = currentMember();
    body = `<h2>病史摘要</h2>
      <dl class="metadata"><div><dt>称呼</dt><dd>${escapeHtml(m?.name || "—")}</dd></div>
      <div><dt>过敏史</dt><dd>${escapeHtml(String(m?.allergies || "无记录"))}</dd></div>
      <div><dt>长期病情</dt><dd>${escapeHtml(String(m?.conditions || "无记录"))}</dd></div>
      <div><dt>既往史</dt><dd>${escapeHtml(String(m?.history || "无记录"))}</dd></div>
      <div><dt>家族史</dt><dd>${escapeHtml(String(m?.family_history || "无记录"))}</dd></div></dl>
      <div class="health-actions"><button type="button" class="export-button" data-edit="member" data-id="${m?.id || ""}">编辑</button></div>`;
  } else if (list === "family") {
    body = `<p>点一下切换当前成员</p><div class="member-list">${bag.members.map((x) => `<button type="button" class="member-item ${x.id === bag.mid ? "on" : ""}" data-switch="${x.id}"><i style="background:${escapeHtml(String(x.color || COLORS[0]))}"></i>${escapeHtml(x.name)}${x.id === bag.mid ? " <span class='pill'>当前</span>" : ""}<small>${escapeHtml(x.relation || "")}</small></button>`).join("")}
      <button type="button" class="solid-button" data-edit="member" data-id="">添加</button></div>`;
  } else {
    body = meMarkup();
  }
  return { en, cn, body };
}

function listRecords(filter: string) {
  const rows = bag.records.filter((r) => !filter || r.category === filter);
  return rows.map((r) => listRow(records.find((it) => it.kind === "record" && it.ref.id === r.id), String(r.title), String(r.hospital || r.department || ""), String(r.record_date || ""))).join("") || "<p>这个分类还没有档案。</p>";
}

function listRow(rec: ArchiveRecord | undefined, title: string, mid: string, right: string) {
  const open = rec ? `data-open-id="${escapeHtml(rec.id)}"` : "";
  return `<button type="button" class="result-row" ${open}><span>${escapeHtml(title)}</span><span>${escapeHtml(mid)}</span><span>${escapeHtml(right)}</span></button>`;
}

let applyHashImpl: (hash: string, push?: boolean) => void = () => {};
export function setApplyHash(fn: typeof applyHashImpl) { applyHashImpl = fn; }
export function applyHash(hash: string, push = false) {
  if (push && location.hash !== hash) history.pushState(null, "", hash);
  applyHashImpl(hash, false);
}

export function firstFileInLane(lane: number) {
  return columnFiles(lane)[0] ?? 0;
}


export function showDirectory(
  list: NonNullable<RouteResult["list"]>,
  filter: string,
  onOpen: (id: string) => void,
) {
  const { en, cn, body } = listModalBody(list, filter);
  const root = formRoot();
  root.innerHTML = `<div class="modal-backdrop health-form-backdrop"><section class="terminal-modal" role="dialog" aria-modal="true" aria-label="${escapeHtml(cn)}">
    <div class="modal-top"><span>HEALTH DATABASE / ${escapeHtml(en)}</span><button type="button" data-close-form>CLOSE <span>×</span></button></div>
    <h2>${escapeHtml(en)}<small>${escapeHtml(cn)}</small></h2>
    ${body}
  </section></div>`;
  const close = () => closeForm();
  root.querySelector("[data-close-form]")?.addEventListener("click", close);
  root.querySelector(".health-form-backdrop")?.addEventListener("click", (e) => { if (e.target === e.currentTarget) close(); });
  root.addEventListener("click", (ev) => {
    const el = (ev.target as Element).closest<HTMLElement>("[data-open-id],[data-hash],[data-edit],[data-switch],[data-act]");
    if (!el) return;
    if (el.dataset.openId) { close(); onOpen(el.dataset.openId); return; }
    if (el.dataset.hash) { close(); applyHash(el.dataset.hash, true); }
  });
}

export { ApiError, openEditor };

