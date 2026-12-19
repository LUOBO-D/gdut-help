# YouHelp · 广工校园生活助手

[English](README.en.md) | 简体中文

> 个人开源项目，**不是**广东工业大学官方产品，与学校无隶属关系。仓库名 `gdut-help`，旧名 GDUT Help。

一个轻量、无广告的个人学习与生活助手：课表、考试、成绩、待办、吃什么和校园地图放在一处。手机优先，有安卓 App，也有网页版 [youhelp.top](https://youhelp.top)，电脑上同样能用。教务直连和部分校园服务目前只适配广东工业大学。

## 核心功能

| 入口 | 内容 |
| --- | --- |
| 今天 | 天气、现在这节课和天光轴、提醒（快截止的待办、考试、选课）、接下来的课、待办、餐食推荐、心情 |
| 学业 | 课表（按天 / 整周；教务导入、分享码、`.ics` 导入）、考试倒计时、成绩（绩点 / 学分 / 体测 / 四六级）、选课评价、校历 |
| 校园 | 3D 校园地图与导航、空教室、广工百宝箱、课间小游戏 |
| 吃什么 | 结合天气、课表空档和心情的每日推荐，口碑榜，共享商家库 |
| 我的 | 校区与学期、提醒与通知、安卓桌面小组件、显示与画质、账号安全与数据导出 |

- **待办与提醒**：能识别中文时间（「明晚 8 点交报告」），支持重复待办，智能提醒会避开上课时间；通过站内信、邮件、浏览器推送和 App 本地通知提醒。
- **课间小游戏**：合个大瓜、扫雷、2048、数独、舒尔特方格，带全校排行榜（服务端回放校验成绩）和每日挑战，见 [docs/GAMES.md](docs/GAMES.md)。
- **隐私**：广工统一认证和教务同步都在手机上直连学校，服务端不保存教务密码和学校 Cookie。
- **界面**：「天光」设计。字写在跟着真实天气和时段变化的 3D 天空上，每页一张磨砂内容页，见 [docs/design-system.md](docs/design-system.md)。

## 快速开始

需要 Node.js 24+ 和 pnpm 12。

```bash
pnpm install
cp apps/server/.env.example apps/server/.env   # 填好两个密钥和数据库地址
pnpm db:up          # 或者不用 Docker：见 docs/DEVELOPMENT.md
pnpm db:migrate
pnpm dev            # http://localhost:5173
```

完整步骤（不装 Docker 的方案、验证码在哪看、手机通过 Tailscale 访问）见 [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)。

## 当前版本

- 安卓安装包 1.0.0（原生版本 11）；网页版和 App 热更新已到 **1.3.1**（2026-12-19：全新设计、四个入口的底栏、小游戏与排行榜）。
- 发布流程（先发管理员灰度，再发给所有人）和线上部署的注意事项见 [docs/HANDOFF.md](docs/HANDOFF.md)。

## 文档目录

| 文档 | 内容 |
| --- | --- |
| [01-overview.md](docs/01-overview.md) | 产品定位、用户场景、功能清单、非功能需求 |
| [02-architecture.md](docs/02-architecture.md) | 总体架构、技术选型、目录结构、部署 |
| [03-backend.md](docs/03-backend.md) | 后端模块设计、数据模型、API、各功能实现方案 |
| [04-frontend.md](docs/04-frontend.md) | 前端工程方案、动效、设备分级与降级 |
| [design-system.md](docs/design-system.md) | 「天光」设计规范：组件、字号、颜色、动效、自查清单 |
| [GAMES.md](docs/GAMES.md) | 课间小游戏、排行榜与每日挑战 |
| [05-roadmap.md](docs/05-roadmap.md) | 开发阶段、风险与合规（早期规划）和进展 |
| [DEVELOPMENT.md](docs/DEVELOPMENT.md) | 本地开发环境、常用命令、接口约定 |
| [DEPLOYMENT.md](docs/DEPLOYMENT.md) | 云端首次部署、加密备份与恢复 |
| [HANDOFF.md](docs/HANDOFF.md) | 交接文档：版本基线、发布流程、操作红线 |
| [REVIEW-2026-12-18.md](docs/REVIEW-2026-12-18.md) | 2026-12 后端架构评审的逐条处理记录 |

## 数据与第三方服务

- 天气：配置了和风天气时优先用它；否则用 [Open-Meteo](https://open-meteo.com/)（CC BY 4.0），再不行用 [MET Norway](https://api.met.no/)（CC BY 4.0）。界面上会显示署名。
- 字体：英文和数字用 [Geist](https://vercel.com/font)（SIL OFL 1.1），随应用打包；中文用系统字体。
- GPU 跑分数据来自 [detect-gpu](https://github.com/pmndrs/detect-gpu)（MIT），随应用打包。
- 课表节次时间已按大学城校区的官方作息核对，其他校区暂用同一份模板，见 `packages/shared/src/gdut.ts`。

## 许可证

[MIT](LICENSE)
