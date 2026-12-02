/**
 * Fictional sample data for the static demo. EVERYTHING here is made up:
 * names, hospitals, doctors, lab values and drug names are placeholders.
 * Dates are relative to "today" so the demo always looks current.
 */
type Row = Record<string, any>;
export type Ins = (table: string, row: Row) => number;

/** Small deterministic PRNG so every visitor sees the same curves. */
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const HOSP = "示例市第一人民医院";
const COMM = "示例社区卫生服务中心";
const CHILD_H = "示例市儿童医院";
const EXAM = "示例体检中心";
const m = (name: string, value: string, unit: string, ref: string, flag?: string) => (flag ? { name, value, unit, ref, flag } : { name, value, unit, ref });

export function buildDemoSeed(ins: Ins, T: Date, D: (n: number) => string) {
  const r = rng(20261202);
  const jitter = (a: number) => (r() - 0.5) * 2 * a;
  const round = (x: number, d = 1) => Math.round(x * 10 ** d) / 10 ** d;
  const hhmm = (h: number, mi: number) => `${String(h).padStart(2, "0")}:${String(mi).padStart(2, "0")}`;
  const born = (years: number, mmdd: string) => `${T.getFullYear() - years - (mmdd > `${String(T.getMonth() + 1).padStart(2, "0")}-${String(T.getDate()).padStart(2, "0")}` ? 1 : 0)}-${mmdd}`;

  /* ---------------- members ---------------- */
  const me = ins("members", { name: "示例·林小满", relation: "本人", gender: "男", birth_date: born(34, "05-20"), blood_type: "O", height_cm: 176, weight_kg: 72.6,
    allergies: "示例：青霉素类（皮疹）\n示例：芒果", conditions: "示例：季节性鼻炎；体重偏高，正在控制", history: "示例：2019 年阑尾手术", family_history: "示例：父亲高血压、糖尿病",
    emergency_contact: "示例·林大山 138****0000", insurance: "城镇职工医保（示例）", color: "#c4a77d", sort: 0 });
  const dad = ins("members", { name: "示例·林大山", relation: "父亲", gender: "男", birth_date: born(64, "09-01"), blood_type: "A", height_cm: 170, weight_kg: 74.8,
    allergies: "示例：无已知药物过敏", conditions: "示例：高血压；2 型糖尿病（饮食+药物控制）", history: "示例：400 天前因胸闷住院观察 3 天", family_history: "示例：无",
    emergency_contact: "示例·周小禾 139****0000", insurance: "城乡居民医保（示例）", notes: "示例：每天早晨测血压、空腹血糖", color: "#b9a3d9", sort: 1 });
  const mom = ins("members", { name: "示例·周小禾", relation: "母亲", gender: "女", birth_date: born(61, "03-12"), blood_type: "B", height_cm: 158, weight_kg: 57.6,
    allergies: "示例：海鲜（轻微）", conditions: "示例：轻度贫血；骨量偏低", history: "示例：无", family_history: "示例：无",
    emergency_contact: "示例·林大山 138****0000", insurance: "城乡居民医保（示例）", color: "#9fbf8f", sort: 2 });
  const kid = ins("members", { name: "示例·林小米", relation: "女儿", gender: "女", birth_date: born(6, "11-08"), blood_type: "O", height_cm: 116, weight_kg: 21.4,
    allergies: "示例：尘螨（轻度）", conditions: "示例：过敏性鼻炎（缓解期）", history: "示例：无", family_history: "示例：无",
    emergency_contact: "示例·林小满 137****0000", insurance: "少儿医保（示例）", notes: "示例：疫苗按免疫规划接种", color: "#e08a7a", sort: 3 });

  /* ---------------- doctors ---------------- */
  const dEnt = ins("doctors", { member_id: me, name: "示例·王医生", hospital: HOSP, department: "耳鼻喉科", title: "主治医师", notes: "示例：周三上午门诊" });
  const dGp = ins("doctors", { member_id: me, name: "示例·李医生", hospital: COMM, department: "全科", title: "医师" });
  const dEnd = ins("doctors", { member_id: dad, name: "示例·陈医生", hospital: HOSP, department: "内分泌科", title: "副主任医师", notes: "示例：每月第二个周四出诊" });
  const dCard = ins("doctors", { member_id: dad, name: "示例·赵医生", hospital: HOSP, department: "心内科", title: "主任医师" });
  const dOrt = ins("doctors", { member_id: mom, name: "示例·孙医生", hospital: HOSP, department: "骨科", title: "主治医师" });
  const dHem = ins("doctors", { member_id: mom, name: "示例·吴医生", hospital: COMM, department: "全科", title: "医师" });
  const dPed = ins("doctors", { member_id: kid, name: "示例·何医生", hospital: CHILD_H, department: "儿科", title: "主治医师", notes: "示例：发热门诊请先预约" });
  const dVac = ins("doctors", { member_id: kid, name: "示例·冯医生", hospital: COMM, department: "预防接种门诊", title: "护师" });

  /* ---------------- medications ---------------- */
  const vitD = ins("medications", { member_id: me, name: "维生素D3 软胶囊（示例）", spec: "400IU×60粒", form: "胶囊", dose_amount: 1, dose_unit: "粒", with_food: "随餐", schedule_type: "daily", times: ["08:30"], start_date: D(-60), stock_qty: 5, low_stock: 7, expiry_date: D(200), purpose: "示例：自行补充" });
  const spray = ins("medications", { member_id: me, name: "鼻喷雾剂（示例）", spec: "120喷", form: "喷雾", dose_amount: 2, dose_unit: "喷", schedule_type: "daily", times: ["08:00", "21:00"], start_date: D(-10), end_date: D(20), stock_qty: 96, expiry_date: D(20), purpose: "示例：按门诊医嘱", prescriber: "示例医院 耳鼻喉科" });
  const probio = ins("medications", { member_id: me, name: "益生菌粉（示例）", spec: "2g×20袋", form: "颗粒", dose_amount: 1, dose_unit: "袋", with_food: "饭后", schedule_type: "weekly", weekdays: [1, 3, 5], times: ["13:00"], stock_qty: 12 });
  ins("medications", { member_id: me, name: "退热贴（示例）", form: "外用", dose_amount: 1, dose_unit: "贴", schedule_type: "prn", times: [], stock_qty: 6 });
  ins("medications", { member_id: me, name: "滴眼液（示例）", spec: "10ml", form: "滴剂", dose_amount: 1, dose_unit: "滴", schedule_type: "daily", times: ["12:00"], start_date: D(-75), end_date: D(-62), stock_qty: 0, active: 0, purpose: "示例：疗程已结束", notes: "示例：已停用，保留记录" });
  const bp = ins("medications", { member_id: dad, name: "降压片A（示例名）", spec: "每片 5mg", form: "片", dose_amount: 1, dose_unit: "片", schedule_type: "daily", times: ["07:30"], start_date: D(-300), stock_qty: 40, low_stock: 7, expiry_date: D(300), purpose: "示例：按医嘱降压", prescriber: "示例医院 心内科" });
  const sugar = ins("medications", { member_id: dad, name: "降糖片B（示例名）", spec: "每片 0.5g", form: "片", dose_amount: 1, dose_unit: "片", with_food: "随餐", schedule_type: "daily", times: ["08:00", "19:00"], start_date: D(-200), stock_qty: 11, low_stock: 7, expiry_date: D(25), purpose: "示例：按医嘱控糖", prescriber: "示例医院 内分泌科", notes: "示例：随餐服用" });
  const statin = ins("medications", { member_id: dad, name: "调脂片C（示例名）", spec: "每片 10mg", form: "片", dose_amount: 1, dose_unit: "片", schedule_type: "daily", times: ["21:30"], start_date: D(-200), stock_qty: 33, purpose: "示例：按医嘱调脂" });
  const calcium = ins("medications", { member_id: mom, name: "钙+维生素D 片（示例）", spec: "60片/瓶", form: "片", dose_amount: 1, dose_unit: "片", with_food: "饭后", schedule_type: "daily", times: ["12:30"], start_date: D(-90), stock_qty: 38, expiry_date: D(400), purpose: "示例：骨量偏低，医嘱补充" });
  const iron = ins("medications", { member_id: mom, name: "补铁剂（示例）", spec: "每片 50mg", form: "片", dose_amount: 1, dose_unit: "片", with_food: "饭后", schedule_type: "daily", times: ["08:00"], start_date: D(-50), end_date: D(40), stock_qty: 24, low_stock: 7, purpose: "示例：轻度贫血，3 个月后复查", prescriber: "示例社区 全科" });
  ins("medications", { member_id: mom, name: "关节贴（示例）", form: "外用", dose_amount: 1, dose_unit: "贴", schedule_type: "prn", times: [], stock_qty: 8 });
  const vAD = ins("medications", { member_id: kid, name: "维生素AD滴剂（示例）", spec: "30粒/盒", form: "胶囊", dose_amount: 1, dose_unit: "粒", schedule_type: "daily", times: ["08:00"], start_date: D(-120), stock_qty: 19, low_stock: 7, expiry_date: D(280), purpose: "示例：儿保建议" });
  const kProb = ins("medications", { member_id: kid, name: "儿童益生菌（示例）", spec: "1g×30袋", form: "颗粒", dose_amount: 1, dose_unit: "袋", schedule_type: "interval", interval_days: 2, times: ["19:30"], start_date: D(-40), stock_qty: 14 });
  ins("medications", { member_id: kid, name: "退热糖浆（示例）", spec: "100ml", form: "糖浆", dose_amount: 5, dose_unit: "ml", schedule_type: "prn", times: [], stock_qty: 62, expiry_date: D(18), purpose: "示例：发热时按医嘱使用", notes: "示例：每次用量以医生/说明书为准" });

  /* dose history: 28 days, with a few skipped and a few missed (no log) */
  const logDaily = (mid: number, mem: number, times: string[], amt: number, days: number, missRate: number, skipRate: number, every = 1, wd?: number[]) => {
    for (let i = 1; i <= days; i++) {
      const dt = new Date(T.getFullYear(), T.getMonth(), T.getDate() - i);
      if (every > 1 && i % every !== 0) continue;
      if (wd && !wd.includes(dt.getDay() || 7)) continue;
      const ds = D(-i);
      for (const tm of times) {
        const x = r();
        if (x < missRate) continue; // missed: nothing logged
        const [h, mi] = tm.split(":").map(Number);
        const late = Math.floor(r() * 25);
        const when = hhmm(h + Math.floor((mi + late) / 60), (mi + late) % 60);
        if (x < missRate + skipRate) ins("dose_logs", { member_id: mem, medication_id: mid, sched_date: ds, sched_time: tm, status: "skipped", amount: 0, logged_at: `${ds} ${when}:00`, note: "" });
        else ins("dose_logs", { member_id: mem, medication_id: mid, sched_date: ds, sched_time: tm, status: "taken", amount: amt, logged_at: `${ds} ${when}:00`, note: "" });
      }
    }
  };
  logDaily(vitD, me, ["08:30"], 1, 28, 0.1, 0.07);
  logDaily(spray, me, ["08:00", "21:00"], 2, 10, 0.06, 0.04);
  logDaily(probio, me, ["13:00"], 1, 28, 0.1, 0.0, 1, [1, 3, 5]);
  logDaily(bp, dad, ["07:30"], 1, 28, 0.04, 0.0);
  logDaily(sugar, dad, ["08:00", "19:00"], 1, 28, 0.1, 0.03);
  logDaily(statin, dad, ["21:30"], 1, 28, 0.14, 0.0);
  logDaily(calcium, mom, ["12:30"], 1, 28, 0.12, 0.03);
  logDaily(iron, mom, ["08:00"], 1, 28, 0.07, 0.04);
  logDaily(vAD, kid, ["08:00"], 1, 28, 0.05, 0.0);
  logDaily(kProb, kid, ["19:30"], 1, 28, 0.05, 0.0, 2);
  // today: a couple already done, the rest left pending so the check-off is visible
  ins("dose_logs", { member_id: me, medication_id: spray, sched_date: D(0), sched_time: "08:00", status: "taken", amount: 2, logged_at: D(0) + " 08:05:00", note: "" });
  ins("dose_logs", { member_id: dad, medication_id: bp, sched_date: D(0), sched_time: "07:30", status: "taken", amount: 1, logged_at: D(0) + " 07:36:00", note: "" });

  /* ---------------- visits ---------------- */
  ins("visits", { member_id: me, doctor_id: dEnt, visit_date: D(-10), hospital: HOSP, department: "耳鼻喉科", reason: "示例：鼻塞两周", result: "示例：开了鼻喷雾剂，一个月后复诊", follow_up: D(6) });
  ins("visits", { member_id: me, doctor_id: dGp, visit_date: D(-60), hospital: COMM, department: "全科", reason: "示例：年度随访，体重管理建议" });
  ins("visits", { member_id: me, doctor_id: dGp, visit_date: D(-210), hospital: COMM, department: "全科", reason: "示例：上半年体检解读" });
  ins("visits", { member_id: dad, doctor_id: dEnd, visit_date: D(-25), hospital: HOSP, department: "内分泌科", reason: "示例：糖尿病季度复诊", result: "示例：调整饮食，继续原方案，下次复查糖化血红蛋白", follow_up: D(4) });
  ins("visits", { member_id: dad, doctor_id: dCard, visit_date: D(-85), hospital: HOSP, department: "心内科", reason: "示例：血压控制复诊", result: "示例：继续用药，每日自测血压" });
  ins("visits", { member_id: dad, doctor_id: dEnd, visit_date: D(-115), hospital: HOSP, department: "内分泌科", reason: "示例：糖尿病季度复诊" });
  ins("visits", { member_id: mom, doctor_id: dOrt, visit_date: D(-52), hospital: HOSP, department: "骨科", reason: "示例：骨密度检查结果咨询", result: "示例：补钙+晒太阳，半年后复查", follow_up: D(120) });
  ins("visits", { member_id: mom, doctor_id: dHem, visit_date: D(-48), hospital: COMM, department: "全科", reason: "示例：贫血复查建议", result: "示例：补铁 3 个月后复查血常规", follow_up: D(40) });
  ins("visits", { member_id: kid, doctor_id: dPed, visit_date: D(-12), hospital: CHILD_H, department: "儿科", reason: "示例：发热两天", result: "示例：观察 + 对症处理，三天后好转", notes: "示例：体温最高 38.6℃" });
  ins("visits", { member_id: kid, doctor_id: dVac, visit_date: D(-95), hospital: COMM, department: "预防接种门诊", reason: "示例：疫苗接种", follow_up: D(20) });

  /* ---------------- records ---------------- */
  ins("records", { member_id: me, category: "体检报告", title: "年度体检（示例数据）", record_date: D(-38), hospital: EXAM, department: "健康管理科", summary: "示例：数值全部为虚构。总胆固醇、低密度脂蛋白、尿酸、体重指数偏高；其余项目在参考范围内。",
    content: "总检结论（示例）：\n1. 血脂偏高，建议复查并调整饮食。\n2. 尿酸偏高，多饮水。\n3. 体重指数偏高，建议每周运动 3 次以上。\n\n以上均为虚构的演示文字，不构成任何医疗建议。", tags: "体检 血脂 示例 附件示例",
    metrics: [m("空腹血糖", "5.4", "mmol/L", "3.9-6.1"), m("总胆固醇", "5.9", "mmol/L", "0-5.2"), m("低密度脂蛋白", "3.8", "mmol/L", "0-3.4"), m("高密度脂蛋白", "1.2", "mmol/L", "1.0-2.0"), m("甘油三酯", "2.1", "mmol/L", "0-1.7"),
      m("尿酸", "452", "μmol/L", "208-428"), m("丙氨酸氨基转移酶", "28", "U/L", "9-50"), m("肌酐", "78", "μmol/L", "57-111"), m("血红蛋白", "148", "g/L", "130-175"), m("白细胞", "6.2", "10^9/L", "3.5-9.5"),
      m("体重指数 BMI", "24.9", "kg/m²", "18.5-23.9"), m("收缩压", "126", "mmHg", "90-139"), m("舒张压", "81", "mmHg", "60-89"), m("尿蛋白", "阴性", "", "阴性")] });
  ins("records", { member_id: me, category: "体检报告", title: "上半年体检（示例数据）", record_date: D(-210), hospital: EXAM, department: "健康管理科", summary: "示例：与年度体检对照用，部分指标偏高。",
    metrics: [m("空腹血糖", "5.2", "mmol/L", "3.9-6.1"), m("总胆固醇", "5.6", "mmol/L", "0-5.2"), m("低密度脂蛋白", "3.5", "mmol/L", "0-3.4"), m("甘油三酯", "1.9", "mmol/L", "0-1.7"), m("尿酸", "431", "μmol/L", "208-428"), m("体重指数 BMI", "25.6", "kg/m²", "18.5-23.9")] });
  ins("records", { member_id: me, category: "病历", title: "耳鼻喉科门诊病历（示例）", record_date: D(-10), hospital: HOSP, department: "耳鼻喉科", doctor_id: dEnt, summary: "示例：门诊记录，医嘱见正文。", content: "主诉：鼻塞两周（示例）\n检查：鼻黏膜充血（示例）\n医嘱：鼻喷雾剂规律使用，一个月后复诊（示例）", tags: "鼻炎 示例" });
  ins("records", { member_id: me, category: "处方", title: "门诊处方（示例）", record_date: D(-10), hospital: HOSP, doctor_id: dEnt, summary: "鼻喷雾剂 ×1（示例）" });
  ins("records", { member_id: me, category: "报告单", title: "血常规（示例）", record_date: D(-10), hospital: HOSP, doctor_id: dEnt, summary: "示例：各项均在参考范围附近。", tags: "附件示例",
    metrics: [m("白细胞", "6.8", "10^9/L", "3.5-9.5"), m("红细胞", "5.0", "10^12/L", "4.3-5.8"), m("血红蛋白", "149", "g/L", "130-175"), m("血小板", "238", "10^9/L", "125-350"), m("嗜酸性粒细胞比例", "6.1", "%", "0.4-5.0")] });

  ins("records", { member_id: dad, category: "体检报告", title: "秋季体检（示例数据）", record_date: D(-25), hospital: HOSP, department: "体检中心", summary: "示例：空腹血糖、糖化血红蛋白、血压偏高；肾功能在参考范围内。",
    content: "总检结论（示例）：\n1. 血糖控制一般，建议继续规律服药并监测。\n2. 血压偏高，坚持每日自测。\n3. 低密度脂蛋白偏高。\n\n以上均为虚构的演示文字。", tags: "体检 血糖 血压 示例 附件示例",
    metrics: [m("空腹血糖", "7.4", "mmol/L", "3.9-6.1"), m("糖化血红蛋白", "7.1", "%", "4.0-6.0"), m("总胆固醇", "5.5", "mmol/L", "0-5.2"), m("低密度脂蛋白", "3.6", "mmol/L", "0-3.4"), m("甘油三酯", "1.6", "mmol/L", "0-1.7"),
      m("肌酐", "84", "μmol/L", "57-111"), m("尿素氮", "5.9", "mmol/L", "3.1-8.0"), m("尿微量白蛋白", "18", "mg/L", "0-30"), m("收缩压", "148", "mmHg", "90-139"), m("舒张压", "92", "mmHg", "60-89"), m("心电图", "窦性心律", "", "窦性心律")] });
  ins("records", { member_id: dad, category: "报告单", title: "糖化血红蛋白（示例）", record_date: D(-85), hospital: HOSP, department: "检验科", summary: "示例：上一次季度复查。", metrics: [m("糖化血红蛋白", "7.6", "%", "4.0-6.0"), m("空腹血糖", "8.1", "mmol/L", "3.9-6.1")] });
  ins("records", { member_id: dad, category: "病历", title: "内分泌科复诊记录（示例）", record_date: D(-25), hospital: HOSP, department: "内分泌科", doctor_id: dEnd, summary: "示例：继续原方案，饮食运动配合。", content: "病情：糖尿病季度复诊（示例）\n医嘱：规律服药；每日监测空腹血糖；4 周后复查（示例）", tags: "糖尿病 示例" });
  ins("records", { member_id: dad, category: "处方", title: "门诊处方（示例）", record_date: D(-25), hospital: HOSP, doctor_id: dEnd, summary: "降糖片B、降压片A、调脂片C（示例名）" });
  ins("records", { member_id: dad, category: "住院记录", title: "出院小结（示例）", record_date: D(-400), hospital: "示例市中心医院", summary: "示例：胸闷观察 3 天，检查未见急性问题，出院带药。", content: "入院原因：胸闷（示例）\n住院天数：3（示例）\n出院医嘱：规律用药，定期复查（示例）" });

  ins("records", { member_id: mom, category: "体检报告", title: "骨密度与血常规（示例数据）", record_date: D(-52), hospital: HOSP, department: "体检中心", summary: "示例：血红蛋白偏低，骨密度 T 值提示骨量偏低。",
    metrics: [m("血红蛋白", "108", "g/L", "115-150"), m("红细胞", "3.8", "10^12/L", "3.8-5.1"), m("血清铁", "7.2", "μmol/L", "9.0-30.4"), m("骨密度 T 值", "-1.8", "SD", "-1.0-2.0"), m("钙", "2.21", "mmol/L", "2.11-2.52"), m("空腹血糖", "5.1", "mmol/L", "3.9-6.1"), m("收缩压", "122", "mmHg", "90-139")] });
  ins("records", { member_id: mom, category: "病历", title: "骨科门诊记录（示例）", record_date: D(-52), hospital: HOSP, department: "骨科", doctor_id: dOrt, summary: "示例：补钙、增加户外活动，半年后复查骨密度。", content: "医嘱（示例）：钙+维生素D 每日一次；每日户外活动 30 分钟。" });
  ins("records", { member_id: mom, category: "报告单", title: "血常规复查（示例）", record_date: D(-48), hospital: COMM, department: "检验科", summary: "示例：血红蛋白较前略有回升。", metrics: [m("血红蛋白", "111", "g/L", "115-150"), m("红细胞", "3.9", "10^12/L", "3.8-5.1"), m("血小板", "221", "10^9/L", "125-350")] });

  ins("records", { member_id: kid, category: "病历", title: "儿科发热门诊（示例）", record_date: D(-12), hospital: CHILD_H, department: "儿科", doctor_id: dPed, summary: "示例：发热两天，对症处理后好转。", content: "主诉：发热两天，最高 38.6℃（示例）\n医嘱：多饮水、观察精神状态；体温≥38.5℃时按医嘱退热（示例）。", tags: "发热 示例" });
  ins("records", { member_id: kid, category: "报告单", title: "血常规 + C 反应蛋白（示例）", record_date: D(-12), hospital: CHILD_H, department: "检验科", summary: "示例：提示病毒感染可能，仅为虚构数值。", tags: "附件示例",
    metrics: [m("白细胞", "11.2", "10^9/L", "4.0-10.0"), m("中性粒细胞比例", "42", "%", "40-75"), m("淋巴细胞比例", "48", "%", "20-50"), m("血红蛋白", "128", "g/L", "110-150"), m("C 反应蛋白", "9", "mg/L", "0-8")] });
  ins("records", { member_id: kid, category: "病历", title: "预防接种记录（示例）", record_date: D(-95), hospital: COMM, department: "预防接种门诊", doctor_id: dVac, summary: "示例：按计划接种，无不良反应。", content: "接种项目（示例）：加强免疫 ×1\n观察 30 分钟，无不良反应（示例）。" });
  ins("records", { member_id: kid, category: "体检报告", title: "入学体检（示例数据）", record_date: D(-150), hospital: CHILD_H, department: "儿童保健科", summary: "示例：生长发育在正常范围内。",
    metrics: [m("身高", "114", "cm", "108-122"), m("体重", "20.6", "kg", "17.0-24.0"), m("视力（右）", "1.0", "", "0.8-1.5"), m("视力（左）", "1.0", "", "0.8-1.5"), m("血红蛋白", "126", "g/L", "110-150")] });

  /* ---------------- tasks ---------------- */
  const t1 = ins("tasks", { member_id: me, title: "早上量一次血压", category: "测量", kind: "daily", due_date: D(-80), time: "07:40" });
  const t2 = ins("tasks", { member_id: me, title: "散步 30 分钟", category: "运动", kind: "daily", due_date: D(-80), time: "19:30" });
  ins("tasks", { member_id: me, title: "耳鼻喉科复诊（示例）", category: "复查", kind: "once", due_date: D(6), time: "09:30" });
  ins("tasks", { member_id: me, title: "整理药箱、清过期药", category: "事项", kind: "monthly", due_date: D(0) });
  ins("tasks", { member_id: me, title: "每周称一次体重", category: "测量", kind: "weekly", weekdays: [1], due_date: D(-80), time: "07:30" });
  ins("tasks", { member_id: me, title: "复查血脂（示例）", category: "复查", kind: "once", due_date: D(45), notes: "示例：体检后 3 个月复查" });
  const d1 = ins("tasks", { member_id: dad, title: "测空腹血糖", category: "测量", kind: "daily", due_date: D(-80), time: "07:00" });
  const d2 = ins("tasks", { member_id: dad, title: "测血压并记录", category: "测量", kind: "daily", due_date: D(-80), time: "07:10" });
  ins("tasks", { member_id: dad, title: "内分泌科复诊（示例）", category: "复查", kind: "once", due_date: D(4), time: "09:00" });
  ins("tasks", { member_id: dad, title: "去社区续方、取药", category: "事项", kind: "once", due_date: D(9) });
  ins("tasks", { member_id: dad, title: "检查双脚（示例）", category: "事项", kind: "weekly", weekdays: [3], due_date: D(-80) });
  ins("tasks", { member_id: mom, title: "户外散步晒太阳 30 分钟", category: "运动", kind: "daily", due_date: D(-80), time: "16:00" });
  ins("tasks", { member_id: mom, title: "复查血常规（示例）", category: "复查", kind: "once", due_date: D(40) });
  ins("tasks", { member_id: mom, title: "量体重", category: "测量", kind: "weekly", weekdays: [7], due_date: D(-80) });
  const k1 = ins("tasks", { member_id: kid, title: "晚上刷牙", category: "事项", kind: "daily", due_date: D(-80), time: "20:30" });
  ins("tasks", { member_id: kid, title: "预约疫苗加强针（示例）", category: "复查", kind: "once", due_date: D(20) });
  ins("tasks", { member_id: kid, title: "周末户外活动 2 小时", category: "运动", kind: "weekly", weekdays: [6, 7], due_date: D(-80) });
  for (let i = 1; i <= 14; i++) {
    if (r() > 0.15) ins("task_checks", { task_id: t1, check_date: D(-i), done_at: `${D(-i)} 07:4${i % 10}:00` });
    if (r() > 0.35) ins("task_checks", { task_id: t2, check_date: D(-i), done_at: `${D(-i)} 19:5${i % 10}:00` });
    if (r() > 0.05) ins("task_checks", { task_id: d1, check_date: D(-i), done_at: `${D(-i)} 07:0${i % 10}:00` });
    if (r() > 0.1) ins("task_checks", { task_id: d2, check_date: D(-i), done_at: `${D(-i)} 07:1${i % 10}:00` });
    if (r() > 0.1) ins("task_checks", { task_id: k1, check_date: D(-i), done_at: `${D(-i)} 20:4${i % 10}:00` });
  }
  ins("task_checks", { task_id: t1, check_date: D(0), done_at: D(0) + " 07:45:00" });
  ins("task_checks", { task_id: d1, check_date: D(0), done_at: D(0) + " 07:06:00" });
  ins("task_checks", { task_id: d2, check_date: D(0), done_at: D(0) + " 07:14:00" });

  /* ---------------- vitals: 75 days, manually entered ---------------- */
  const DAYS = 75;
  const meas = (mem: number, type: string, i: number, hh: number, mi: number, value: number, unit: string, value2?: number, source = "手动", note = "") =>
    ins("measurements", { member_id: mem, type, value, value2: value2 ?? null, unit, measured_at: `${D(-i)} ${hhmm(hh, mi)}:00`, source, note });
  for (let i = DAYS; i >= 0; i--) {
    const p = (DAYS - i) / DAYS; // 0 → 1 over time
    const wkend = [0, 6].includes(new Date(T.getFullYear(), T.getMonth(), T.getDate() - i).getDay());
    // me: weight slowly down, BP stable-ish, HR/sleep/steps from the wristband
    if (r() > 0.12) meas(me, "体重", i, 7, 40, round(74.4 - 1.8 * p + jitter(0.35)), "kg", undefined, "体脂秤（示例）");
    if (i % 2 === 0 || i < 7) meas(me, "血压", i, 7, 42, Math.round(129 - 5 * p + jitter(5)), "mmHg", Math.round(84 - 3 * p + jitter(3)), "血压仪（示例）", i % 14 === 0 ? "晨起静坐 5 分钟后" : "");
    meas(me, "心率", i, 7, 45, Math.round(70 - 3 * p + jitter(4)), "次/分", undefined, "手环（示例）");
    meas(me, "睡眠", i, 7, 30, round(6.3 + 0.4 * p + (wkend ? 0.9 : 0) + jitter(0.5)), "小时", undefined, "手环（示例）");
    if (i >= 1) meas(me, "步数", i, 23, 0, Math.round((6200 + 1800 * p + (wkend ? 1800 : 0)) + jitter(2200)), "步", undefined, "手环（示例）");
    if (i % 5 === 0) meas(me, "血氧", i, 7, 44, Math.round(98 + jitter(1)), "%", undefined, "手环（示例）");
    // dad: fasting glucose trending down, BP high but improving
    meas(dad, "血糖", i, 7, 5, round(7.9 - 0.9 * p + jitter(0.5)), "mmol/L", undefined, "血糖仪（示例）", "空腹");
    if (i % 4 === 0) meas(dad, "血糖", i, 10, 0, round(9.9 - 1.0 * p + jitter(0.8)), "mmol/L", undefined, "血糖仪（示例）", "餐后 2 小时");
    meas(dad, "血压", i, 7, 12, Math.round(146 - 9 * p + jitter(6)), "mmHg", Math.round(94 - 6 * p + jitter(4)), "血压仪（示例）");
    if (i % 2 === 0) meas(dad, "心率", i, 7, 13, Math.round(74 + jitter(5)), "次/分", undefined, "血压仪（示例）");
    if (i % 7 === 0) meas(dad, "体重", i, 7, 20, round(76.0 - 1.2 * p + jitter(0.3)), "kg", undefined, "体脂秤（示例）");
    // mom
    if (i % 3 === 0) meas(mom, "血压", i, 8, 10, Math.round(121 + jitter(6)), "mmHg", Math.round(77 + jitter(4)), "血压仪（示例）");
    if (i % 7 === 0) meas(mom, "体重", i, 8, 0, round(57.9 - 0.3 * p + jitter(0.25)), "kg", undefined, "体脂秤（示例）");
    if (i % 2 === 1) meas(mom, "睡眠", i, 7, 20, round(5.9 + 0.6 * p + jitter(0.6)), "小时", undefined, "手动");
    if (i % 2 === 1 && i >= 1) meas(mom, "步数", i, 22, 0, Math.round(5200 + 900 * p + jitter(1500)), "步", undefined, "手动");
    // kid: temperature every 3 days, a fever episode ~12 days ago
    if (i % 3 === 0 && (i < 9 || i > 14)) meas(kid, "体温", i, 8, 0, round(36.6 + jitter(0.25)), "℃", undefined, "手动");
  }
  const fever: Array<[number, number, number, number, string]> = [[14, 21, 30, 37.8, "傍晚有点烫"], [13, 2, 10, 38.4, "夜间"], [13, 8, 0, 38.6, "早晨，已就诊"], [13, 14, 0, 38.1, "服药后"], [12, 8, 0, 37.5, ""], [11, 8, 0, 37.0, ""], [10, 8, 0, 36.7, "恢复"]];
  for (const [i, h, mi, v, n] of fever) meas(kid, "体温", i, h, mi, v, "℃", undefined, "手动", n);
  meas(kid, "体重", 60, 8, 30, 20.9, "kg", undefined, "手动"); meas(kid, "体重", 30, 8, 30, 21.1, "kg", undefined, "手动"); meas(kid, "体重", 2, 8, 30, 21.4, "kg", undefined, "手动");

  /* ---------------- devices (placeholders: no real sync) ---------------- */
  ins("devices", { member_id: me, name: "手环（示例）", type: "手环手表", brand: "某品牌健康 App", status: "手动记录", last_sync: D(0) + " 02:42", notes: "示例：数据由人工录入，自动导入尚在计划中" });
  ins("devices", { member_id: me, name: "体脂秤（示例）", type: "体脂秤", brand: "—", status: "手动记录" });
  ins("devices", { member_id: me, name: "血压仪（示例）", type: "血压仪", brand: "—", status: "手动记录" });
  ins("devices", { member_id: dad, name: "血糖仪（示例）", type: "血糖仪", brand: "—", status: "手动记录", last_sync: D(0) + " 07:06" });
  ins("devices", { member_id: dad, name: "血压仪（示例）", type: "血压仪", brand: "—", status: "手动记录" });
  ins("devices", { member_id: mom, name: "血压仪（示例）", type: "血压仪", brand: "—", status: "未连接" });
  ins("devices", { member_id: kid, name: "电子体温计（示例）", type: "其他", brand: "—", status: "手动记录" });
}

/* ---------------- placeholder attachments (generated in the browser) ---------------- */
export function placeholderPdf(): Blob {
  const body = "BT /F1 18 Tf 60 740 Td (DEMO SAMPLE REPORT - FICTIONAL DATA) Tj 0 -30 Td /F1 12 Tf (This file is generated placeholder. Not a real medical document.) Tj 0 -22 Td (Item A    5.4    mmol/L    3.9-6.1) Tj 0 -18 Td (Item B    7.2    mmol/L    0-5.2   H) Tj ET";
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${body.length} >>\nstream\n${body}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n"; const offs: number[] = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(o => String(o).padStart(10, "0") + " 00000 n \n").join("");
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new Blob([out], { type: "application/pdf" });
}
export function placeholderImage(label: string): Blob {
  const rows = [["Item A", "5.4", "3.9-6.1", ""], ["Item B", "7.2", "0-5.2", "H"], ["Item C", "118", "130-175", "L"], ["Item D", "NEG", "NEG", ""]];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="420" viewBox="0 0 640 420"><rect width="640" height="420" fill="#f3efe6"/><rect x="24" y="24" width="592" height="372" fill="none" stroke="#8b7a5c" stroke-width="2"/>`
    + `<text x="48" y="70" font-family="monospace" font-size="22" fill="#2b2b2b">DEMO SAMPLE - ${label}</text><text x="48" y="98" font-family="monospace" font-size="14" fill="#a33">FICTIONAL PLACEHOLDER IMAGE</text>`
    + rows.map((x, i) => `<text x="48" y="${150 + i * 46}" font-family="monospace" font-size="20" fill="#333">${x[0]}</text><text x="260" y="${150 + i * 46}" font-family="monospace" font-size="20" fill="${x[3] ? "#b3261e" : "#333"}">${x[1]} ${x[3]}</text><text x="440" y="${150 + i * 46}" font-family="monospace" font-size="16" fill="#777">${x[2]}</text><line x1="48" y1="${164 + i * 46}" x2="592" y2="${164 + i * 46}" stroke="#bbb"/>`).join("")
    + `</svg>`;
  return new Blob([svg], { type: "image/svg+xml" });
}
