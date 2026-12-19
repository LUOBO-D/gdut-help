# YouHelp（gdut-help）AI 交接文档

> 本文档面向接手本项目的开发者与 AI 助手，整理了截至 **V1.0 (`1.0.0`)** 上线后的代码结构、版本基线、生产环境约束、标准灰度发布流程与关键避坑指南（2026-12-19 补充了 1.3.1 的变化，见第 1 节末尾）。文档中不包含任何私钥、口令、服务器直连 IP 或个人邮箱，可安全保留在仓库中。

---

## 1. 项目概览与当前版本基线

- **产品定位**：**YouHelp** 对外官网（`/official`）定位为轻量、无广告的**个人学习与生活助手**（以小字说明当前教务直连与部分校园服务仅适配广东工业大学）。
- **线上入口**：
  - 官网与 Web 端：`https://youhelp.top`
  - 更新清单接口：`https://youhelp.top/api/v1/app/update`
  - 最新官方 APK 下载：`https://youhelp.top/api/v1/app/apk/latest`（下载文件名：`YouHelp-v1.0.0.apk`）
  - 服务健康检查：`https://youhelp.top/api/v1/health`
- **当前正式版本（V1.0）**：
  - `versionName`：`1.0.0`
  - Android `versionCode`：`11`（`apps/web/android/app/build.gradle`）
  - 前端原生版本常量：`NATIVE_APP_VERSION = 11`（`apps/web/src/lib/platform.ts`）
  - Android 包名：`io.github.luobod.gduthelp`（**严禁修改包名或更换发布签名证书**，以保障老用户覆盖安装零数据丢失）
  - V1.0 正式签名 APK SHA-256：`feb4d6cb707a17eb83b395e8a70b21015007a71c9d34718e1163c2e8615eca1c`（`10,730,082` 字节）
- **Git 仓库状态**：
  - 仓库：`https://github.com/LUOBO-D/gdut-help.git`（分支：`main`）
  - V1.0 基线提交：`aecef582f624eb93b373c06169814c1c99462a17`（`docs(official): reposition official site as a personal assistant with GDUT compatibility note`）
  - 1.3.1 发布提交：`ceed1eb3ecb0d1c3e68547fdb6ca87ae2e598a49`（2026-12-19，`main` 已同步）
  - 工作环境：Windows PowerShell 5.1（注意不支持 `&&` / `||`，需使用 `;` 与 `$LASTEXITCODE`）
- **2026-12-19 起的线上版本（1.3.1）**：
  - 网页版与 App 热更新（OTA 稳定通道）都是 `1.3.1`；安卓安装包仍是 `1.0.0`（原生版本 `11`），热更新清单的 `minNativeVersion` 仍为 `11`。
  - 相比 1.0.0 新增：课间小游戏与全校排行榜、每日挑战（后端校验见 [GAMES.md](GAMES.md)）；开屏闪屏修复（`public/boot.js`）；「天光」全新设计（规范见 [design-system.md](design-system.md)）。
  - 导航变化：底栏改为 今天 / 学业 / 校园 / 吃什么 四个入口，待办整页并入「今天」（`/todo` 路由不变）。

---

## 2. 技术栈与 Monorepo 结构

- **包管理与运行时**：`pnpm@12.9.1`、`Node >= 24.15`
- **`packages/shared`（`@gduthelp/shared`）**：
  - 前后端共享 Zod Schema、版本比较（`compareSemver`）、百宝箱配置（`campus-services.ts`）、体测国标/四六级/学分算法与对应单元测试。
- **`apps/server`（`@gduthelp/server`）**：NestJS 12 + Prisma 7.10 + PostgreSQL 16 + Zod 4。
  - 核心模块：`app-update`（自托管 OTA `stable` / `canary` 双通道清单与 APK 分发）、`auth`、`security`（主动防御/蜜罐/子网封禁/持久审计/邮件告警）、`timetable`、`exam`、`grade`、`fitness`、`cet`、`second-class`、`todo`、`notify`、`weather`、`merchant`、`review`、`recommend`、`course-review`、`course-selection`、`mail`、`users`、`health`。
- **`apps/web`（`@gduthelp/web`）**：React 19 + Vite 8 + Tailwind CSS 4 + Three.js + PWA（`src/sw.ts`）+ Capacitor 8 + `@capgo/capacitor-updater`（自托管热更新，已关闭第三方统计与自动更新）。
  - 官网与入口：`apps/web/src/features/official/OfficialPage.tsx`、`apps/web/index.html`、`apps/web/vite.config.ts`
  - 桌面小组件前端配置：`apps/web/src/features/me/WidgetSettingsCard.tsx`、`apps/web/src/lib/widget-bridge.ts`、`apps/web/src/app/AppShell.tsx`（`useWidgetSync`）
  - OTA 客户端更新逻辑：`apps/web/src/lib/ota-updater.ts`、`apps/web/src/components/AppUpdateModal.tsx`
- **`apps/web/android`**（Android 原生工程）：
  - Java 源码目录：`apps/web/android/app/src/main/java/io/github/luobod/gduthelp/`
    - `MainActivity.java`
    - `SecureTokenPlugin.java`：AndroidKeyStore 硬件级令牌加密；启动时插件代理需保持普通对象包装，防止 Capacitor Proxy `.then` 死锁。
    - 桌面小组件家族：`StripWidgetProvider.java`（`4×1`）、`NextClassWidgetProvider.java`（`2×2`）、`DashboardWidgetProvider.java`（`4×2`，随桌面拉伸自动扩展至 `4×4` 全天课表）、`WidgetUpdater.java`、`WidgetBridgePlugin.java`。
    - 小组件特性：支持本地自定义底图（`<= 400 KB`）、底图透明度与卡片底色不透明度双滑块、4 套主题、6 种强调色、3 档字号、放假倒计时、40 字备注、Android 12+ `xml-v31` 预览布局，以及一加/OPPO 等 OEM 机型的一键跳转系统应用设置页。
  - 品牌与图标：应用名统一为 `YouHelp`（`strings.xml`、`capacitor.config.ts`），Android `mipmap-*`、Web PWA `public/icons/` 与官网徽标已替换为统一品牌图标。

---

## 3. 生产环境架构与敏感配置约定

- **云端部署形态**：低内存 Linux VPS（约 `1.6 GB` RAM + `2 GB` Swap），部署目录为 `/srv/gdut_help/docker`，使用 `docker-compose.prod.yml` 运行 `docker-app-1`（前后端一体镜像 `docker-app:latest`）和 `docker-postgres-1`。
- **持久化挂载目录**：`/srv/gdut_help/docker/ota-bundles` 挂载至容器内 `/app/ota-bundles`，包含 `manifest.json`（稳定通道）、`manifest-canary.json`（管理员灰度通道）、`bundle-*.zip` 与 `gdut-help-latest.apk`。更新这些文件**无需重启容器，即时生效**。
- **被 `.gitignore` 保护的本地与云端配置文件（严禁提交至 Git）**：
  - 根目录 `.env.deploy.local`：配置 `DEPLOY_HOST`、`DEPLOY_KEY`、`DEPLOY_OTA_DIR`、`DEPLOY_PUBLIC_URL` 供自动化发布脚本使用。
  - `apps/web/android/keystore.properties` 及对应正式签名 `.jks` / `.keystore`。
  - `apps/web/.env.android.local`：指定安卓包内的 `VITE_API_ORIGIN`。
  - 云端 `/srv/gdut_help/docker/.env.prod`：生产环境变量与 `ADMIN_EMAILS`（管理员邮箱列表）。**在云端调用 `docker compose` 时必须显式传入 `--env-file .env.prod`**。

---

## 4. 关键操作红线（务必遵守）

1. **严禁直接在低内存云服务器上运行 `docker compose ... up -d --build`**：
   - `docker/Dockerfile` 会在 `migrator` 与 `app` 构建阶段并行执行 `pnpm install`，在 `1.6 GB` 内存服务器上极易 OOM 导致 SSH 与公网服务全部假死，只能通过云厂商控制台强制重启实例恢复。
   - **正确的云端更新方法（本地构建 + 分层微补丁，服务器耗时 < 5s、几乎零内存开销）**：
     1. 在本地执行构建：
        - 前端网页版：**务必使用默认 web 模式**（`VITE_APP_VERSION=<ver> pnpm --filter @gduthelp/web build`，不要加 `--mode android`，否则接口路径会硬编码成原生端地址）
        - 如改动共享库或后端：`pnpm --filter @gduthelp/shared build` 和 `pnpm --filter @gduthelp/server build`
     2. 将变更后的编译产物（例如 `apps/web/dist`、`packages/shared/dist`、以及具体更新的后端模块如 `apps/server/dist/app-update`）打 `tar` 上传到服务器 `/tmp`。**注意保留容器内原有的 `/app/apps/server/dist/generated`（Prisma 客户端产物），切勿整包删除覆盖。**
     3. 在云端以当前 `docker-app:latest` 为基础镜像，先打一份 `docker-app:prev` 回滚标签，再用极简 `Dockerfile` 仅 `COPY --chown=node:node` 覆盖变更的 `dist` 目录（写入 `/app/public` 等），`docker build -t docker-app:latest` 后执行：
        ```bash
        cd /srv/gdut_help/docker
        docker compose --env-file .env.prod -f docker-compose.prod.yml up -d --no-build --no-deps --force-recreate app
        ```
     4. 轮询 `docker inspect --format '{{.State.Health.Status}}' docker-app-1` 直到变为 `healthy`，随后验证线上端点。

2. **Windows PowerShell 下严禁把 `pnpm apk:release`（Gradle）输出通过管道传给 `Select-Object`**：
   - Gradle Daemon 子进程会继承标准输出管道句柄，导致命令实际构建完毕但 PowerShell 管道一直挂起不退出。直接运行命令即可。

3. **安全与隐私底线不可放松**：
   - 广工统一身份认证与教务数据同步全部在手机端本地直连学校官网完成，后端严禁采集、缓存或存储用户教务密码与学校 Cookie。
   - `scripts/build-release-apk.mjs` 内置 `aapt2` 与 `apksigner` 安全门禁（强制 `debuggable=false`、`allowBackup=false` 及正式发布证书签名），严禁绕过。

---

## 5. 标准灰度、发布与本地校验命令

项目采用 **Admin Canary（管理员优先灰度）+ Stable（全量稳定）** 双通道机制（后端通过校验 Bearer JWT 中的 `role === 'admin'` 自动识别管理员并返回 `manifest-canary.json`，普通用户始终只走 `manifest.json`）：

### A. 日常校验命令
```powershell
pnpm --filter @gduthelp/shared build
pnpm --filter @gduthelp/web typecheck
pnpm --filter @gduthelp/web exec vitest run
pnpm --filter @gduthelp/web exec oxlint src
pnpm --filter @gduthelp/server exec vitest run src/app-update/app-update.service.spec.ts
```

### B. 纯前端热更新流程（不涉及原生 Java/图标/权限变更）
1. 推送管理员灰度通道预览（`ADMIN_EMAILS` 对应账号率先可见）：
   ```powershell
   pnpm ota:canary <version> "1. 更新说明..." --min-native=11
   ```
2. 管理员真机验收通过后，零重建原子转正给全量用户：
   ```powershell
   pnpm ota:promote
   ```

### C. 含原生改动的大版本发布流程（需要更换 APK）
1. 同步递增 `apps/web/android/app/build.gradle`（`versionCode` / `versionName`）与 `apps/web/src/lib/platform.ts`（`NATIVE_APP_VERSION`）。
2. 构建并通过安全校验后，**先**原子上传新版 APK 到云端（不加 `--upload` 仅本地构建保存于 `apps/server/ota-bundles/gdut-help-latest.apk`）：
   ```powershell
   pnpm apk:release <version> --upload
   ```
3. **确认 APK 上传完成后**，再发布提升 `minNativeVersion` 的更新清单（非紧急安全问题建议不加 `--force-upgrade`，老用户打开 App 会收到带「前往下载新版」按钮的引导弹窗，也可点「暂不更新」）：
   ```powershell
   pnpm ota:cloud <version> "更新说明..." --min-native=<newNativeVersion>
   ```
4. 如同步修改了官网展示信息或后端下载接口，按第 4 节分层微补丁流程同步更新云端 `docker-app-1` 与校验线上接口。

---

## 6. 协作约定与待继续事项

- **协作要求**：
  - 未经用户明确许可，不要擅自推送全量 `stable` OTA、覆盖线上公网 APK 或推送 GitHub；有风险的新改动优先走 `canary` 灰度让管理员账号先行验证。
  - 提交 Git 时严格使用项目作者自身已配置的 Git 身份（`LUOBO-D <306408383+LUOBO-D@users.noreply.github.com>`），**不要附加 AI 署名或 `Co-authored-by`**。
  - 官网与公开文案保持“轻量个人助手”基调，广工适配细节仅作简短兼容标注。
- **后续方向**：
  - **校园网直连体验**：广工校园网环境连通性问题此前已暂缓，待用户进一步确定方案后再推进。
  - **通用能力演进**：非广工用户的通用课表导入与个人生活/效率工具模块可持续完善；纯前端迭代基于 V1.0（`minNativeVersion=11`）走 `ota:canary` → `ota:promote` 即可。
