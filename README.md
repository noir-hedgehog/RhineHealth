# RhineHealth

> 前段时间试用了蚂蚁阿福，真的很好用，但不太放心把健康数据都扔给xxx，所以做了这个项目。
> 一个**开源版的蚂蚁阿福**：能自己托管、数据在自己手里、**受控**地管理健康数据与吃药等行为。
> Agent友好，可以让agent填充数据，定时记录和提醒。
> An open-source, self-hostable, access-controlled personal/family health record & medication tracker (think "Ant Afu", but you own the data).

**在线演示：[https://noir-hedgehog.github.io/RhineHealth/](https://noir-hedgehog.github.io/RhineHealth/) **
演示里口令随便填，修改只保存在你自己浏览器的 localStorage，不会上传。

## 它是什么

一个个人 / 家庭健康档案站，只做**档案与用药记录**，不提供诊断或用药建议，不替代就医；没有挂号、买药、问诊、AI 诊断等商业功能。

- **受控**：单口令登录，所有 `/api/*` 未登录一律 401；写操作要求自定义请求头；会话 cookie 为 `HttpOnly; SameSite=Strict`，库里只存哈希；登录失败限流；全站 `noindex`；CSP 默认只允许同源，**不用任何 CDN**。
- **可自托管**：后端只用 **Python 3 标准库**（`http.server` + `sqlite3`），无需 pip；数据是一个 SQLite 文件 + 一个附件目录，放哪由你决定。
- **数据归你**：设置里一键导出全部数据（JSON）；每日备份脚本。

## 功能

| 模块 | 内容 |
| --- | --- |
| 今日用药 | 按计划生成当天服药清单，一键「已服 / 跳过 / 撤销」；已服自动扣余量；按需用药（PRN）；近 7 天依从情况 |
| 药箱 | 规格、剂型、用量、规律（每天 / 每周几 / 每隔 N 天 / 按需）、与进餐、疗程、余量与低余量提醒、有效期提醒 |
| 病历夹 | 病历 / 处方 / 体检报告 / 报告单 / 住院记录；正文、检验指标（可粘贴表格行，自动比对参考范围标 ↑↓，只是数值比较，不是解读）、照片 / PDF 附件 |
| 就医 | 医生、就诊记录、复诊提醒 |
| 健康事项 | 一次 / 每天 / 每周几 / 每隔 N 天 / 每月，按日打卡 |
| 体征 | 体重、血压、心率、血糖、体温、血氧、睡眠、步数（手动录入） |
| 家人 | 多成员档案（过敏史、长期病情、紧急联系人等） |
| 界面 | 三维档案阵列、点开升起、360° / 拆解查看、手机底栏导航、可离线（PWA） |

## 演示站（GitHub Pages）

`frontend/` 里有一个纯前端的演示构建：用浏览器内的 mock API（`frontend/src/demo.ts`）代替 `server.py`，数据来自一份明显虚构的示例（`frontend/src/demo-seed.ts`：4 位虚构家人，名字都带「示例」，含体检指标、用药打卡、75 天体征等，日期相对「今天」），页面上有 **DEMO · 演示数据** 标记。它不会、也无法连接任何真实后端。

```bash
cd frontend
npm ci
npm run build:demo        # 输出到仓库根目录 demo-dist/，base 为相对路径，可放在任意子路径下
```

`.github/workflows/pages.yml` 会在推送到 `main` 时自动构建并发布到 GitHub Pages
（仓库 Settings → Pages → Source 选 **GitHub Actions**）。

## 自托管

需要：Python ≥ 3.9；构建前端需要 Node.js ≥ 20。

```bash
# 1. 构建前端 → public/
cd frontend && npm ci && npm run build && cd ..

# 2. 设口令（只放环境变量，推荐存 SHA-256；代码和前端里都没有口令）
export MEDICAL_PASSWORD_SHA256="$(printf '%s' '换成你自己的长口令' | sha256sum | cut -d' ' -f1)"
export MEDICAL_DATA_DIR="$HOME/medical-data"   # 数据目录，务必放在代码目录之外，别进 git

# 3. 启动
python3 server.py        # 默认只监听 127.0.0.1:8091，对外请放在 HTTPS 反向代理后面
```

不设 `MEDICAL_PASSWORD` / `MEDICAL_PASSWORD_SHA256` 时服务拒绝启动。空库首次启动自动建一个成员「我」。

| 环境变量 | 含义 | 默认 |
| --- | --- | --- |
| `MEDICAL_PASSWORD_SHA256` | 口令的 SHA-256（推荐） | — |
| `MEDICAL_PASSWORD` | 口令明文（二选一，两者都设时以 SHA-256 为准） | — |
| `MEDICAL_DATA_DIR` | 数据目录（`medical.db` + `files/`） | `./data` |
| `MEDICAL_HOST` / `MEDICAL_PORT` | 监听地址 / 端口 | `127.0.0.1` / `8091` |
| `MEDICAL_COOKIE_SECURE` | HTTPS 下设为 `1`，cookie 加 `Secure` | `0` |
| `MEDICAL_SESSION_DAYS` | 登录有效天数 | `30` |
| `MEDICAL_MAX_UPLOAD_MB` | 附件大小上限 | `20` |

`deploy/` 里有 systemd、nginx 和 env 的示例模板（域名、路径请自行替换）；`scripts/backup.sh` 做 SQLite 在线快照 + 附件打包。

本地试玩（灌一份虚构数据，目录名必须带 `demo`，防止误写真实库）：

```bash
MEDICAL_DATA_DIR=$PWD/demo-data python3 scripts/seed_demo.py
MEDICAL_DATA_DIR=$PWD/demo-data MEDICAL_PASSWORD=demo-pass-123 python3 server.py   # 仅本地试玩口令
```

### 访问控制与隐私要点

- 登录失败：同一 IP 15 分钟内输错 8 次锁定 15 分钟；改口令后到「设置 → 退出所有设备」。
- 附件也走鉴权，`Cache-Control: private, no-store`；日志只记方法和路径，不记查询串。
- 响应带 `X-Robots-Tag: noindex, nofollow, noarchive`，`robots.txt` 全站 Disallow。
- **仓库里不放任何真实健康数据。** `.gitignore` 已排除数据库、附件、`.env*`；请自行保证备份文件的权限与加密。

## 目录

```
server.py            后端（静态文件 + /api/*，仅标准库）
frontend/            前端源码（TypeScript + Vite + three.js，无 CDN）
  src/demo.ts        演示构建用的浏览器内 mock API（VITE_DEMO=1）
  src/demo-seed.ts   演示用的虚构示例数据（4 位虚构家人、体检/用药/体征，日期相对「今天」）
deploy/              systemd / nginx / env 示例模板
scripts/             备份、虚构数据灌入、冒烟测试
.github/workflows/   GitHub Pages 演示站发布
```

## 数据模型（SQLite）

`members`（成员档案）· `medications`（药品）· `dose_logs`（服药打卡）· `records` + `attachments`（病历夹与附件）· `doctors` / `visits`（医生与就诊）· `tasks` + `task_checks`（健康事项）· `measurements`（体征）· `devices`（设备占位，不对接第三方）· `settings` / `sessions`。表结构见 `server.py` 顶部 `SCHEMA`，更新不会动已有数据（`CREATE TABLE IF NOT EXISTS`）。

## 致谢

前端界面基于 **[RhineLabUI](https://github.com/LBEILC/RhineLabUI)**（作者 **LBEILC**，MIT License）。感谢作者开源了这套出色的三维档案界面——3D 档案阵列、开屏、拖动、升起、拆解与 HUD 布局都来自原项目，本项目在其上把内容换成健康档案并接入后端。原项目的 `LICENSE` 与版权声明保留在 [`frontend/LICENSE`](frontend/LICENSE)，更多第三方内容见 [`NOTICE.md`](NOTICE.md)。本项目与《明日方舟》及其权利方无官方关联。

## 许可

本项目自有代码以 [MIT License](LICENSE) 发布。`frontend/` 是 RhineLabUI 的衍生作品，沿用其 MIT 许可并保留 LBEILC 的版权声明；字体等第三方资源遵循各自许可（见 `NOTICE.md`）。
