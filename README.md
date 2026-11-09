# 飞鼠格式 · 网页版（FlyingMouse Web）

从 [`flyingmouse-format`](https://github.com/LaoFeng-mouse/flyingmouse-format) 0.8.4 抽离并重构的**纯网页版**：Vue 3 前端 + Node 后端 + 内置原生转换引擎。一个 Node 进程 + 浏览器即可使用，无 Electron。

## 快速开始

> 首次从 git 克隆、需要完整步骤（含引擎包放置与验证）见 **[START.md](START.md)**。

**所有命令都在项目根目录执行**（`E:\code\file-conversion`），前后端分开启动，两个终端：

```powershell
# 首次：安装前后端依赖
npm run install:all

# 终端 1：后端 API
npm start
# → API ready at http://127.0.0.1:5177

# 终端 2：前端（Vite）
npm run dev
# → ➜  Local:   http://localhost:5173/
#   ➜  Network: http://192.168.1.10:5173/
```

打开 Vite 打印的 **Network** 地址即可；同一个网络里的同事也用它。

要求 **Node.js ≥ 22.13.0**。

| 命令 | 作用 |
| --- | --- |
| `npm run install:all` | 安装后端 + 前端依赖（后端会自动应用 3 份 ExcelJS 补丁） |
| `npm start` | 启动后端 API（默认 `127.0.0.1:5177`） |
| `npm run dev` | 启动前端 Vite（打印 Local / Network 地址） |
| `npm run build` | 构建前端到 `frontend/dist` |
| `npm test` | 运行后端测试（29 项） |
| `npm run pack:engines` | 重新打包 `engines.zip` |

也可以进入子目录后使用简化写法：`cd backend; npm ci; node src/server.js`，或 `cd frontend; npm ci; npm run dev`。

其它要点：

- Vite 已把 `/api`、`/downloads`、`/previews` 代理到 `http://127.0.0.1:5177`，因此**后端不需要暴露到局域网**
- 换后端地址：`$env:VITE_BACKEND="http://192.168.1.10:5177"` 后再 `npm run dev`
- 首次启动若没有 `engines/`，会先解压项目根的 `engines.zip`（约 85 秒）

### 生产构建

```powershell
npm run build    # 产物在 frontend/dist
```

把 `frontend/dist` 交给 Nginx / OSS 等静态托管，后端只跑 API（详见「部署方式」）。

### 转换引擎（自动解压，不依赖外部仓库）

`engines/` 解压后 3.3 GB，其中 9 个单文件超过 100 MB，无法入库，因此以 **本地归档**
`engines.zip`（约 1.2 GB）随发布物提供。归档由本项目自行打包，**不依赖任何第三方仓库**。

| 行为 | 说明 |
| --- | --- |
| 首次启动 | `engines/` 不存在 → 自动解压 `engines.zip`，校验 9 项关键文件后才改名就位 |
| 再次启动 | `engines/` 已存在 → 完全跳过，不会覆盖你手动精简过的引擎 |
| 解压失败 | 清理暂存目录、记录原因，服务继续启动（转换能力降级，`/api/capabilities` 如实反映） |
| 强制重解压 | `node backend/src/server.js --re-extract-engines` |
| 手动解压 | `tar -xf engines.zip`（Windows 10+ 自带 bsdtar），归档内顶层即 `engines/` |

解压成功后会写一份 `engines.archive.json` 收据（归档大小、修改时间、解压时间），便于排查
“引擎到底是不是从归档来的”。

#### 开源分发：引擎放不进 git 怎么办

Git 单文件上限 100 MB、仓库体积建议控制在 1 GB 内，而引擎解压后 3.2 GB、压缩后 1.6 GB，
**注定不能进仓库**。可选方案：

| 方案 | 成本 | 适合 | 主要限制 |
| --- | --- | --- | --- |
| **对象存储直链**（推荐） | 约 0.1 元/GB/月 + 流量 | 面向国内用户 | 需要账号与直链 |
| GitHub Release 附件 | 免费 | 面向海外/有代理 | 单文件 ≤ 2 GB；国内直连慢 |
| Git LFS | 免费额度 1 GB，超出付费 | 不想外包 | 1.6 GB 已超免费额度；克隆需装 LFS |
| 网盘分享 | 免费 | 完全零成本 | 无直链、需客户端、限速 |

本项目用**单个归档 `engines.zip`**（约 1.6 GB）：

1. 把 `engines.zip` 上传到对象存储 / Release 附件 / 网盘，得到一个下载地址；
2. 在 README 或 Release 说明里给出该地址；
3. 用户下载后放到项目根目录，直接启动即可——**服务首次启动会自动解压到 `engines/`**，
   不需要额外的还原命令。

```powershell
# 放到项目根，然后照常启动
# file-conversion/engines.zip
node backend/src/server.js      # 第一次启动会自动解压（约 85 秒）
```

引擎有更新时重新打包：

```powershell
npm --prefix backend run pack:engines            # 生成 engines.zip（约 6 分钟）
npm --prefix backend run pack:engines -- --force # 覆盖已有归档
```

打包脚本会先校验 9 项关键文件齐全，再调用系统 `tar` 打包并打印压缩比。

> 若只是本机自用，`engines/` 目录存在时不会再看 `engines.zip`；删掉 `engines/` 重启即可重新解压。

### 部署方式

前后端始终分开，分两个场景：

| 场景 | 前端 | 后端 | 说明 |
| --- | --- | --- | --- |
| **开发 / 内网共享** | Vite dev server（`0.0.0.0:5173`） | API（`127.0.0.1:5177`） | Vite 代理 `/api`，同事打开 Vite 的 Network 地址 |
| **生产 / 服务器** | `npm run build` 后的静态站 | API（`0.0.0.0:5177`） | 需要 CORS 白名单，或用 Nginx 反代成同源 |

#### 开发 / 内网共享

两个终端，见上方「快速开始」。要点：

- Vite 以 `host: true`（= `0.0.0.0`）启动，控制台会打印 **Local** 与 **Network** 两组地址：

  ```
  ➜  Local:   http://localhost:5173/
  ➜  Network: http://192.168.1.10:5173/
  ```

- 同事在浏览器打开 **Network** 那一行即可，他们不需要装 Node、不需要访问你的后端端口
- `/api`、`/downloads`、`/previews` 由 Vite 代理到 `http://127.0.0.1:5177`，所以**后端保持回环监听**，不用暴露
- 后端换了端口或换到另一台机器：

  ```powershell
  $env:VITE_BACKEND="http://192.168.1.10:5177"
  npm --prefix frontend run dev
  ```

- 想让同网络的人**直接调用 API**（不经 Vite）时，才需要 `FLYINGMOUSE_LAN=1`：

  ```powershell
  $env:FLYINGMOUSE_LAN="1"
  node backend/src/server.js
  # LAN access (same network): http://192.168.1.10:5177
  ```

#### 生产 / 服务器

```powershell
# 前端：构建静态产物
npm --prefix frontend ci
npm --prefix frontend run build      # 产物 frontend/dist

# 后端：只跑 API，对局域网/服务器开放
$env:FLYINGMOUSE_HOST="0.0.0.0"
$env:FLYINGMOUSE_AUTH_TOKEN="换成你自己的长随机串"
$env:FLYINGMOUSE_CORS_ORIGINS="http://files.example.internal"   # 前端所在来源，逗号分隔
node backend/src/server.js
```

前端指定后端地址的两种方式：

```powershell
# 方式一：构建期写死（适合固定部署）
$env:VITE_API_BASE="http://192.168.1.10:5177"
npm --prefix frontend run build

# 方式二：运行时指定（同一份 dist 可指向不同后端）
# http://files.example.internal/?api=http://192.168.1.10:5177&token=你的令牌
```

`?api=` 与 `?token=` 可以只带一个：只连后端就带 `api`，只鉴权就带 `token`。

#### Nginx 反向代理示例

```nginx
server {
  listen 80;
  server_name files.example.internal;

  location / {
    root /var/www/file-conversion;      # frontend/dist 的内容
    try_files $uri /index.html;
  }

  location /api/      { proxy_pass http://127.0.0.1:5177; }
  location /downloads/ { proxy_pass http://127.0.0.1:5177; }
  location /previews/  { proxy_pass http://127.0.0.1:5177; }
}
```

此时前后端同源，**不需要**配 `FLYINGMOUSE_CORS_ORIGINS`，令牌也可交由网关处理。

### 访问控制与运行行为

后端默认只监听本机（`127.0.0.1`），因为 Vite 代理是在本机发起的，**不需要把后端暴露到局域网**。
只有在希望别人直接调用 API、或把后端部署到另一台机器/服务器时，才需要开放监听。

```powershell
# 仅本机（前后端分离开发的默认形态）
node backend/src/server.js

# 允许局域网/服务器直接访问 API
$env:FLYINGMOUSE_LAN="1"
node backend/src/server.js

# 内网 + 访问令牌（更稳妥）
$env:FLYINGMOUSE_LAN="1"
$env:FLYINGMOUSE_AUTH_TOKEN="换成你自己的长随机串"
node backend/src/server.js
```

| 环境变量 | 默认 | 说明 |
| --- | --- | --- |
| `FLYINGMOUSE_LAN` | 空 | **设 `1` = 让后端 API 对局域网开放**（`0.0.0.0`，且允许无令牌），启动时打印可分享地址 |
| `FLYINGMOUSE_HOST` | 由上一项决定 | 显式指定监听地址，优先于 `FLYINGMOUSE_LAN` |
| `FLYINGMOUSE_AUTH_TOKEN` | 空 | 设置后 `/api/*`、`/downloads/*`、`/previews/*` 都需要它 |
| `FLYINGMOUSE_PORTAL_URL` | `http://192.168.9.222:3000` | 云平台统一门户地址；设为空 / `off` 可关闭门户登录 |
| `FLYINGMOUSE_CORS_ORIGINS` | 空 | 允许跨域的前端来源，逗号分隔；`*` 表示任意来源。留空 = 只允许同源 |
| `FLYINGMOUSE_SERVE_FRONTEND` | `0` | 默认纯 API；设 `1` 时后端同时托管 `frontend/dist`（单进程形态，可选） |
| `FLYINGMOUSE_ALLOW_INSECURE_REMOTE` | 空 | 非回环地址且无令牌时默认拒绝启动；设 `1` 可显式放行（`FLYINGMOUSE_LAN=1` 已隐含此项） |
| `FLYINGMOUSE_ALLOW_MULTI_INSTANCE` | 空 | 设 `1` 跳过单实例锁 |

**配置写在项目根的 `.env`，该文件随仓库提交**（只放非敏感项，如门户地址、端口）。
令牌之类的私密配置写到 `.env.local`，它不会被提交。优先级：真实环境变量 > `.env` > 代码内置默认值。

```powershell
# .env 里已经写好门户地址，直接启动即可
npm start
```

后端启动时会打印 `Loaded config: .env (N keys)` 与 `Portal auth enabled: <地址>`，
便于确认配置是否生效。

| 行为 | 说明 |
| --- | --- |
| 令牌传递 | 请求头 `Authorization: Bearer <token>`，或查询参数 `?token=<token>` |
| 同源校验 | 写接口校验 `Origin`/`Referer`：同源或出现在 CORS 白名单中才放行，其余 403 |
| 预检请求 | 白名单来源的 `OPTIONS` 直接回 204，并带 `Access-Control-Allow-*` |
| 单实例锁 | 默认只允许一个实例；第二个实例提示 `已有实例在运行（PID x）` 并退出 |
| 优雅退出 | `Ctrl+C` 会停止本次实例登记的子进程、关闭端口、清理独占临时目录并释放锁 |
| 临时目录 | 每个实例独占 `%TEMP%\flyingmouse-format-runtime-<pid>`，多开时不会互相清理上传件与产物 |

> 对外暴露前请注意：这是一个**无用户体系**的文件转换服务。请至少启用令牌，
> 需要更强的隔离就把服务放进内网或反向代理后面。

### 接入云平台统一门户登录（可选）

设置门户地址即启用账号登录，接入的是 `http://192.168.9.222:3000` 那套 cloud-portal：

```powershell
$env:FLYINGMOUSE_PORTAL_URL="http://192.168.9.222:3000"
npm start
```

| 行为 | 说明 |
| --- | --- |
| 登录 | `POST /api/auth/login` `{ "username": "...", "password": "..." }` → 由本服务转发门户，返回 `access_token`（RS256，默认 2 小时） |
| 后续请求 | 请求头 `Authorization: Bearer <access_token>`；下载与预览这类无法加头的请求可用 `?token=` |
| 验签方式 | 用门户 `/.well-known/jwks.json` **本地验签**，不逐次回源；公钥缓存 10 分钟，遇到未知 `kid` 自动刷新一次 |
| 错误透传 | 门户业务码原样返回：`2003` 账号或密码错误、`2004` 账号被禁用 |
| 当前身份 | `GET /api/auth/me` → `{ id, username, role, user_type, exp }` |
| 登出 | `POST /api/auth/logout`（带 Bearer），代理门户吊销该用户的 refresh 会话 |
| 与共享令牌并存 | `FLYINGMOUSE_AUTH_TOKEN` 与门户令牌**任一通过即可**，便于平滑切换 |
| 拦截范围 | 除 `/api/auth/config`、`/api/auth/login` 外的**所有接口**都要求登录：`/`、`/api/*`、`/downloads/*`、`/previews/*` |
| 未登录响应 | `401` + `WWW-Authenticate: Bearer realm="file-conversion"` + `{ error, errorCode }` |
| 请求体解析 | 只有登录接口在鉴权前解析 body；其余接口先鉴权再解析，未登录的大请求不会被处理 |

```powershell
# 登录拿 token
$body = '{"username":"你的账号","password":"你的密码"}'
curl.exe -s -X POST http://127.0.0.1:5177/api/auth/login -H "Content-Type: application/json" --data-binary $body

# 带 token 调用
curl.exe -s http://127.0.0.1:5177/api/capabilities -H "Authorization: Bearer <access_token>"
```

**前端登录页暂未接入**（本次只改后端）：启用门户后，所有 `/api/*`、`/downloads/*`、`/previews/*`
都需要 `Authorization: Bearer <token>`，浏览器端未带令牌会收到 401。
接入方只需要：调 `/api/auth/login` 拿 `access_token`，之后每个请求带上它，收到 401 就回登录页。

### 测试

```powershell
npm --prefix backend test
```

29 个用例覆盖：引擎路径解析、单实例锁（获取 / 占用 / 接管）、同源与令牌鉴权、
能力接口、目标查询、真实转换（Markdown→DOCX/PDF、PDF→PNG）、下载、临时目录隔离、优雅退出。
缺少对应引擎的用例会自动跳过，不会假装通过。

### 重新打包引擎归档

发布新版本前如果引擎有变动：

```powershell
npm --prefix backend run pack:engines            # 生成 engines.zip
npm --prefix backend run pack:engines -- --force # 覆盖已有归档
```

脚本会先校验 9 项关键文件齐全，再调用系统 `tar` 打包，并打印压缩比。

### 重建后端依赖（可选）

`backend/node_modules`（236 MB）是**可从锁文件完整重建**的：

```powershell
npm --prefix backend ci          # 按 package-lock.json 重装精确版本
npm --prefix backend run verify:patches   # 校验 3 份 ExcelJS 兼容补丁
```

`postinstall` 会自动调用 `backend/scripts/patch-dependency-compat.js`，把 ExcelJS 的三处
兼容修复（流式管道返回值、ZIP 元数据顺序、XML 结束检查）应用到新装依赖上，并按
SHA-256 逐份校验；摘要不符会直接失败而不是静默继续。

> 上游还有一份 `temp/rimraf` 补丁，属 electron-builder 工具链专用；网页版不含该工具链，
> 因此规则集为三份 ExcelJS 补丁。

## 目录结构

```
file-conversion/
├── frontend/                  Vue 3 前端（自包含）
│   ├── index.html             Vite 入口
│   ├── package.json           前端独立依赖：vue / vite / @vitejs/plugin-vue
│   ├── vite.config.js
│   ├── public/assets/         鼠鼠状态图、图标、收款码（原样发布到 /assets）
│   ├── src/
│   │   ├── main.js            挂载 Vue 应用
│   │   ├── App.vue            页面骨架
│   │   ├── styles.css         全部样式（浅色 / 深色 / 跟随系统）
│   │   ├── components/
│   │   │   ├── TopBar.vue         品牌区、外观、语言、引擎健康
│   │   │   ├── WorkflowSteps.vue  四步流程指示
│   │   │   ├── DropPanel.vue      拖放区、文件选择、文件夹选择
│   │   │   ├── BatchList.vue      队列条目（排序 / 空白页 / 预览 / 保存）
│   │   │   ├── ControlPanel.vue   目标格式与全部转换选项
│   │   │   ├── ProgressPanel.vue  进度、耗时、失败计数
│   │   │   ├── FormatMatrix.vue   能力格式表
│   │   │   ├── PreviewDrawer.vue  结果预览抽屉
│   │   │   ├── LoginView.vue      门户登录卡片
│   │   │   └── SponsorWidget.vue  打赏组件
│   │   ├── stores/app.js      全部状态与动作（reactive + computed）
│   │   ├── lib/               api / format / preferences / theme
│   │   └── i18n/              中英文案与翻译函数
│   └── dist/                  构建产物（npm run build 生成，不入库）
│
├── backend/                   Node 后端（自包含：源码 + 依赖 + 补丁 + 测试）
│   ├── src/                   入口与 57 个转换/运行时模块（见下）
│   ├── scripts/               依赖补丁应用校验、引擎归档打包
│   ├── tests/                 node:test 用例（鉴权、锁、转换、退出）
│   ├── patches/               3 份 ExcelJS 兼容补丁规则 + 上游许可与说明
│   ├── package.json           后端依赖清单（postinstall 自动打补丁）
│   ├── package-lock.json      锁定精确版本，可 npm ci 完整重建
│   └── node_modules/          后端运行时依赖（236 MB，可重建）
│
│   └── src 内部结构：
│       ├── server.js          入口：路由、能力检测、上传预算、下载登记、优雅退出
│       ├── config.js          引擎路径解析、格式能力表
│       ├── core/      (11)    utils、logger、resource-policy、upload-budget、
│       │                      conversion-cancellation、conversion-progress、
│       │                      owned-tasks、desktop-shutdown、zip-util、
│       │                      instance（监听/令牌/单实例锁）、engine-archive（自解压）
│       ├── pdf/        (21)   pdf.js、pdf-classifier、pdf-table-*、pdf-structure-*、
│       │                      pdf-office-docx/xlsx、pdf-native-*、pdf-inline-*、pdfjs
│       ├── office/     (6)    office-convert/engine/process/quality/readiness/runtime
│       ├── image/      (7)    image、image-conversion、ico-format、bmp-*、
│       │                      design-export、ocr
│       ├── text/       (7)    text-conversion、text-docx、text-encoding、
│       │                      markdown-document/math、ebook、xml-json
│       ├── media/      (2)    media、subtitles
│       └── ofd/        (2)    ofd-convert、ofd-renderer
│
├── engines.zip                引擎归档（1.6 GB，不入库，首次启动自动解压）
├── engines/                   解压后的原生引擎（3.2 GB，由归档生成，不入库）
└── README.md
```

## 前端开发

```powershell
cd frontend
npm install          # 首次
npm run dev          # Vite 开发服务器，/api 代理到 127.0.0.1:5177
npm run build        # 产出 dist/，后端立即生效
```

后端只服务 `frontend/dist`。该目录不存在时，首页返回 503 并显示构建命令，`/api/*` 不受影响。

## 支持的转换

| 类别 | 输入 | 输出 |
| --- | --- | --- |
| 图片 | jpg png webp gif avif tif bmp heic heif ico tga svg jp2 jxl qoi ppm ai psd | 图片 / mp4 webm / txt docx md（OCR） |
| RAW | cr2 cr3 nef arw dng raf rw2 orf pef 等 19 种 | jpg png webp tiff |
| 文本 | txt md html json csv xml yaml log | txt md html json csv epub pdf docx |
| 文档 | doc docx odt rtf wps wpt wpd ofd | pdf docx odt rtf txt html md |
| 表格 | xls xlsx xlsm ods csv tsv et ett | pdf xlsx xls ods csv html |
| 演示 | ppt pptx odp dps dpt | pdf pptx odp html png jpg |
| PDF | pdf | docx xlsx txt html md png jpg webp、拆分 / 合并 / 加密 / 解密 |
| 字幕 | srt vtt ass ssa | srt vtt ass ssa txt |
| 音视频 | mp3 wav flac m4a aac ogg opus wma、mp4 mov mkv webm avi 等 | 普通音频 / 视频容器互转 |
| 电子书 | txt md html ↔ epub | epub、txt md html pdf docx |
| 合并 | 多图 → PDF（可插空白页、调整顺序）、多 PDF 合并 | pdf |

**仅支持普通音乐格式转换**，不支持任何音乐平台的加密专用格式。

## HTTP 接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/capabilities` | 引擎与格式能力总表 |
| POST | `/api/targets` | 按扩展名查可选目标 |
| POST | `/api/convert` | 单文件转换（multipart） |
| POST | `/api/convert-images-to-pdf` | 多图合并 PDF |
| POST | `/api/merge-pdfs` | 多 PDF 合并 |
| GET | `/api/conversion-progress/:id` | 转换进度轮询 |
| POST | `/api/downloads/release` | 释放临时产物 |
| GET | `/downloads/:id` | 下载结果 |
| GET | `/downloads/:id/asset/:name` | Markdown 外置图片 |
| GET | `/previews/:id` | 内联预览 |

```powershell
curl.exe -F "file=@报告.docx" -F "targetFormat=pdf" http://127.0.0.1:5177/api/convert
```

## 与桌面版的差异

| 项目 | 桌面版（Electron） | 本网页版 |
| --- | --- | --- |
| 保存文件 | 系统保存对话框，记住上次目录 | 浏览器下载，由浏览器下载目录决定 |
| 偏好持久化 | `userData/settings.json` | 浏览器 `localStorage` |
| 诊断报告导出 | 有 | 无（日志在 `%TEMP%\flyingmouse-format-debug.log`） |
| Agent skill 接入 | 有 | 无 |
| Office 引擎缓存 | Store 只读目录复制到可写缓存 | 不需要，直接读 `engines/libreoffice` |
| 单实例锁 | 有 | 无 |
| 转换能力 | 全部 | **完全相同** |

## 安全与部署

- 服务**只监听 `127.0.0.1`**，供本机浏览器使用。
- 所有写接口校验 `Origin`/`Referer` 必须严格等于 `http://127.0.0.1:<本次端口>`，跨站请求返回 `403`。
- **没有任何身份认证**。若要给局域网或公网访问，必须自行改造：改监听地址 + 重写 Origin 白名单 + 加认证 + 按会话隔离临时目录。

## 体积与瘦身

| 目录 | 体积 |
| --- | ---: |
| `engines/` | 3.1 GB |
| `backend/` | 237 MB（源码 1 MB + 依赖 236 MB，可重建） |
| `frontend/` | 42 MB（源码 2 MB + 构建依赖 38 MB；`dist` 不入库） |

不需要某些格式时可以删除对应引擎（功能会自动降级，`/api/capabilities` 会如实反映）：

| 删除 | 释放 | 失去 |
| --- | ---: | --- |
| `engines/docstructure/` | 1.73 GB | 扫描件高级 PDF → Word/Excel |
| `engines/libreoffice/` | 587 MB | doc/xls/ppt 互转、md → docx/pdf |
| `engines/docengine/` | 274 MB | 原生 PDF → Word 版式引擎（回落 OCR） |
| `engines/pandoc/` | 223 MB | md → docx/pdf |
| `engines/qpdf/` | 36 MB | PDF 加密 / 解密 |
| `engines/dcraw/` | 2 MB | 相机 RAW 原片 |

保留 `ffmpeg`(217 MB) + `poppler`(105 MB) + `tessdata`(5 MB) 即可覆盖图片、文本、PDF、音视频、字幕、电子书，约 **437 MB**。

## 来源

源码来自 `flyingmouse-format` 0.8.4（提交 `f7d9eab`）：后端转换逻辑原样保留（仅调整引擎与静态目录路径），前端由原生 JS 重写为 Vue 3 单页应用。
