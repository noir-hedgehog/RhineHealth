#!/usr/bin/env python3
"""写入一套明显虚构的演示数据（仅本地开发/截图用，不要在生产库上跑）。
用法：MEDICAL_DATA_DIR=./demo-data python3 scripts/seed_demo.py
"""
import json, os, sqlite3, sys
from datetime import date, timedelta, datetime
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.abspath(os.environ.get("MEDICAL_DATA_DIR", os.path.join(ROOT, "demo-data")))
if os.environ.get("MEDICAL_ALLOW_SEED") != "1" and "demo" not in DATA:
    sys.exit("为防误写生产库：数据目录名里必须含 demo，或设置 MEDICAL_ALLOW_SEED=1")
os.environ.setdefault("MEDICAL_PASSWORD", "seed-only")
os.environ["MEDICAL_DATA_DIR"] = DATA
sys.path.insert(0, ROOT)
import server  # noqa: E402  建表
server.init_db()
c = sqlite3.connect(server.DB_PATH); c.execute("PRAGMA foreign_keys=ON")
for t in ["task_checks","tasks","dose_logs","medications","attachments","records","visits","doctors","measurements","devices","members"]:
    c.execute("DELETE FROM %s" % t)
T = date.today(); D = lambda n: (T + timedelta(days=n)).isoformat(); now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
def ins(t, **kw):
    if t not in ("dose_logs", "task_checks"):
        kw.setdefault("created_at", now); kw.setdefault("updated_at", now)
    for k, v in kw.items():
        if isinstance(v, list): kw[k] = json.dumps(v, ensure_ascii=False)
    return c.execute("INSERT INTO %s(%s) VALUES(%s)" % (t, ",".join(kw), ",".join("?"*len(kw))), list(kw.values())).lastrowid
me = ins("members", name="示例·林小满", relation="本人", gender="男", birth_date="1994-05-20", blood_type="O", height_cm=176, weight_kg=70.5,
         allergies="示例：青霉素类（皮疹）\n示例：芒果", conditions="示例：季节性鼻炎", history="示例：2019 年阑尾手术", family_history="示例：父亲高血压",
         emergency_contact="示例·林大山 138****0000", insurance="城镇职工医保（示例）", color="#c4a77d", sort=0)
dad = ins("members", name="示例·林大山", relation="父亲", gender="男", birth_date="1962-09-01", conditions="示例：高血压（自记）", color="#b9a3d9", sort=1)
mom = ins("members", name="示例·周小禾", relation="母亲", gender="女", birth_date="1965-03-12", color="#9fbf8f", sort=2)
m1 = ins("medications", member_id=me, name="维生素D3 软胶囊（示例）", spec="400IU×60粒", form="胶囊", dose_amount=1, dose_unit="粒", with_food="随餐", schedule_type="daily", times=["08:30"], start_date=D(-20), stock_qty=5, low_stock=7, expiry_date=D(200), purpose="示例：自行补充")
m2 = ins("medications", member_id=me, name="鼻喷雾剂（示例）", spec="120喷", form="喷雾", dose_amount=2, dose_unit="喷", schedule_type="daily", times=["08:00","21:00"], start_date=D(-10), end_date=D(20), stock_qty=96, expiry_date=D(20), purpose="示例：按门诊医嘱", prescriber="示例医院 耳鼻喉科")
m3 = ins("medications", member_id=me, name="益生菌粉（示例）", spec="2g×20袋", form="颗粒", dose_amount=1, dose_unit="袋", with_food="饭后", schedule_type="weekly", weekdays=[1,3,5], times=["13:00"], stock_qty=12)
ins("medications", member_id=me, name="退热贴（示例）", form="外用", dose_amount=1, dose_unit="贴", schedule_type="prn", times=[], stock_qty=6)
ins("medications", member_id=dad, name="降压药（示例名）", spec="每片 5mg", dose_amount=1, dose_unit="片", schedule_type="daily", times=["07:30"], stock_qty=40, purpose="示例：按医嘱")
for i in range(1, 7):
    ds = D(-i)
    ins("dose_logs", member_id=me, medication_id=m1, sched_date=ds, sched_time="08:30", status="taken" if i != 3 else "skipped", amount=1, logged_at=ds + " 08:41:00")
    if i < 6:
        for tm in ("08:00", "21:00"):
            if not (i == 2 and tm == "21:00"):
                ins("dose_logs", member_id=me, medication_id=m2, sched_date=ds, sched_time=tm, status="taken", amount=2, logged_at=ds + " " + tm + ":10")
ins("dose_logs", member_id=me, medication_id=m2, sched_date=D(0), sched_time="08:00", status="taken", amount=2, logged_at=D(0) + " 08:05:00")
d1 = ins("doctors", member_id=me, name="示例·王医生", hospital="示例市第一人民医院", department="耳鼻喉科", title="主治医师", notes="示例：周三上午门诊")
d2 = ins("doctors", member_id=me, name="示例·李医生", hospital="示例社区卫生服务中心", department="全科", title="医师")
ins("visits", member_id=me, doctor_id=d1, visit_date=D(-10), hospital="示例市第一人民医院", department="耳鼻喉科", reason="示例：鼻塞两周", result="示例：开了鼻喷雾剂，一个月后复诊", follow_up=D(6))
ins("visits", member_id=me, doctor_id=d2, visit_date=D(-60), hospital="示例社区卫生服务中心", department="全科", reason="示例：年度随访")
ins("records", member_id=me, category="病历", title="耳鼻喉科门诊病历（示例）", record_date=D(-10), hospital="示例市第一人民医院", department="耳鼻喉科", doctor_id=d1, summary="示例：门诊记录，医嘱见正文。", content="主诉：示例文字\n医嘱：示例文字", tags="鼻炎 示例")
ins("records", member_id=me, category="处方", title="门诊处方（示例）", record_date=D(-10), hospital="示例市第一人民医院", doctor_id=d1, summary="鼻喷雾剂 ×1（示例）")
ins("records", member_id=me, category="体检报告", title="年度体检（示例数据）", record_date=D(-38), hospital="示例体检中心", summary="示例：数值为虚构，仅演示表格格式。",
    metrics=[{"name":"示例指标A","value":"5.4","unit":"mmol/L","ref":"3.9-6.1"},{"name":"示例指标B","value":"7.2","unit":"mmol/L","ref":"0-5.2"},{"name":"示例指标C","value":"118","unit":"g/L","ref":"130-175"},{"name":"示例指标D","value":"阴性","unit":"","ref":"阴性"}])
ins("records", member_id=me, category="报告单", title="血常规（示例）", record_date=D(-10), hospital="示例市第一人民医院")
ins("records", member_id=dad, category="住院记录", title="出院小结（示例）", record_date=D(-400), hospital="示例市中心医院")
ins("tasks", member_id=me, title="早上量一次血压", category="测量", kind="daily", due_date=D(-30), time="07:40")
ins("tasks", member_id=me, title="散步 30 分钟", category="运动", kind="daily", due_date=D(-30), time="19:30")
t3 = ins("tasks", member_id=me, title="耳鼻喉科复诊（示例）", category="复查", kind="once", due_date=D(0), time="09:30")
ins("tasks", member_id=me, title="整理药箱、清过期药", category="事项", kind="monthly", due_date=D(0))
ins("task_checks", task_id=1, check_date=D(0), done_at=D(0) + " 07:45:00")
for i, (w, s, dd, hr) in enumerate([(70.5, None, None, None), (70.9, 118, 76, 68), (71.2, 121, 79, 72)]):
    ts = D(-i * 3) + " 07:4%d:00" % i
    ins("measurements", member_id=me, type="体重", value=w, unit="kg", measured_at=ts, source="体脂秤（示例）")
    if s: ins("measurements", member_id=me, type="血压", value=s, value2=dd, unit="mmHg", measured_at=ts)
    if hr: ins("measurements", member_id=me, type="心率", value=hr, unit="次/分", measured_at=ts)
ins("devices", member_id=me, name="手环（示例）", type="手环手表", brand="某品牌健康 App", status="手动记录", last_sync=D(0) + " 02:42")
ins("devices", member_id=me, name="体脂秤（示例）", type="体脂秤", brand="—", status="未连接")
c.commit(); print("demo seeded into", server.DB_PATH)
