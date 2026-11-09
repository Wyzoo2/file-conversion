# 快速开始（从 git 克隆到跑通）

> 所有命令都在**项目根目录**执行。前后端分开启动，两个终端各跑一个。
> 整套流程约 3–5 分钟（不含下载 1.6 GB 引擎包）。

## 0. 前置

- **Node.js ≥ 22.13.0**（`node -v` 确认）
- 能从发布渠道拿到 **`engines.zip`**（约 1.6 GB，不在 git 里）

## 1. 安装依赖

```powershell
cd file-conversion
npm run install:all      # = npm --prefix backend ci + npm --prefix frontend ci
```

后端安装时会自动应用 3 份 ExcelJS 兼容补丁。

## 2. 放引擎包

把 `engines.zip` 放到**项目根目录**（与 `README.md` 同级），**不要手动解压**：

```
file-conversion/
├── engines.zip   ← 放这里
├── backend/
└── frontend/
```

## 3. 终端 1：启动后端 API

```powershell
npm start
```

首次启动会先解压引擎（约 85 秒，控制台显示 `[engines] extracting ...`），然后输出：

```
API ready at http://127.0.0.1:5177
Frontend is separate. In another terminal run:
  npm --prefix frontend run dev
```

## 4. 终端 2：启动前端

```powershell
npm run dev
```

Vite 会打印两组地址，和普通 Vue 项目一样：

```
  ➜  Local:   http://localhost:5173/
  ➜  Network: http://192.168.1.10:5173/
```

- 自己用 **Local**
- 同一个网络里的同事用 **Network**

前端的 `/api`、`/downloads`、`/previews` 由 Vite 代理到 `http://127.0.0.1:5177`，
所以后端只监听本机即可，不需要额外开放端口。

> 后端不在本机时：`$env:VITE_BACKEND="http://192.168.1.10:5177"` 后再 `npm run dev`。

## 5. 验证是否正常

```powershell
# 接口（经 Vite 代理）
curl.exe -s http://127.0.0.1:5173/api/capabilities

# 后端测试（29 项）
npm test
```

`/api/capabilities` 里 `tools` 的 8 个字段应为 `true`：

```json
{"ffmpeg":true,"libreoffice":true,"pandoc":true,"poppler":true,
 "ocr":true,"pdf":true,"pdfStructure":true,"sharp":true}
```

## 门户登录（默认已启用）

门户地址已经写在代码默认值和项目根的 `.env` 里（`http://192.168.9.222:3000`），
克隆后不用配置就能登录：

```powershell
npm start
```

启动日志出现 `Portal auth enabled: http://192.168.9.222:3000` 即生效。
要换门户地址，改 `.env` 里的 `FLYINGMOUSE_PORTAL_URL`；要关闭登录，
把它设成空或 `off`（也可以用命令行临时覆盖）：

```powershell
$env:FLYINGMOUSE_PORTAL_URL="http://其它地址:3000"
npm start
```

> 本次只改了后端：浏览器端还没有登录界面，所有接口需要带
> `Authorization: Bearer <token>`。先调 `POST /api/auth/login` 拿 token，
> 前端登录页由后续前端改动接入。

## 常见问题

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 打开页面先要求登录 | 后端设置了 `FLYINGMOUSE_PORTAL_URL` | 用门户账号登录；没有账号找门户管理员开通 |
| 登录提示「账号或密码错误」 | 门户返回 2003 | 核对账号密码，门户支持用户名或手机号 |
| 登录后过一会提示「登录已过期」 | 门户令牌 2 小时到期 | 重新登录（当前不做自动续期） |

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| `Cannot find module ...\backend\backend\src\server.js` | 在 `backend` 目录里用了含 `backend/` 的路径 | 回到项目根执行 `npm start`，或在 `backend` 里用 `node src/server.js` |
| `npm ci` 报找不到 lock 文件 | 在 `backend` 里带了 `--prefix backend` | 回到项目根，或在 `backend` 里直接用 `npm ci` |
| 页面打不开 | 没启动前端 | 终端 2 执行 `npm run dev` |
| 页面能开、转换报错 | 没启动后端或端口不对 | 检查终端 1；默认连 `127.0.0.1:5177` |
| 转换全部失败、`tools` 多为 false | 没有 `engines/` 也没有 `engines.zip` | 完成第 2 步后重启后端 |
| 同事打不开 Network 地址 | Windows 防火墙拦了 5173 | 首次启动弹窗点「允许」，或手动放行 5173 |
| `已有实例在运行（PID x）` | 后端上一个实例没退干净 | 关掉旧进程，或临时 `FLYINGMOUSE_ALLOW_MULTI_INSTANCE=1` |
| `EADDRINUSE` | 端口被占 | 后端 `$env:PORT=8080; npm start`；前端 `npm run dev -- --port 5174` |
| 需要身份验证 | 后端设了 `FLYINGMOUSE_AUTH_TOKEN` | 打开 `http://<地址>/?token=你的令牌` |

## 可选：生产部署

```powershell
npm run build      # 产物 frontend/dist
```

把 `frontend/dist` 交给 Nginx / OSS 静态托管；后端监听 `0.0.0.0` 并配置
`FLYINGMOUSE_CORS_ORIGINS` 指向前端来源（若用 Nginx 反代成同源则不需要 CORS）。
详见 [README](README.md) 的「部署方式」。
