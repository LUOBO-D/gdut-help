# YouHelp · Campus life assistant for GDUT

English | [简体中文](README.md)

> A personal open-source project. It is **not** an official product of Guangdong University of Technology (GDUT) and is not affiliated with the university. The repository is called `gdut-help`; the app used to be called GDUT Help.

YouHelp is a light, ad-free assistant for study and daily life. It keeps your timetable, exams, grades, to-dos, meal ideas and a campus map in one place. It is built for phones first: there is an Android app and a web version at [youhelp.top](https://youhelp.top), which also works on a computer. The direct connection to the academic system and some campus services only support GDUT for now.

The app itself is in Chinese.

## Features

| Tab | What it covers |
| --- | --- |
| Today (今天) | Weather, the class happening now with a day rail, reminders (to-dos due soon, exams, course selection), upcoming classes, to-dos, a meal pick and your mood |
| Study (学业) | Timetable (day and week views; import from the academic system, a share code or an `.ics` file), exam countdowns, grades (GPA, credits, fitness test, CET-4/6), course reviews and the school calendar |
| Campus (校园) | A 3D campus map with directions, free classrooms, the GDUT toolbox and mini-games |
| Food (吃什么) | A daily pick based on the weather, gaps in your timetable and your mood, a ratings leaderboard and a shared list of places to eat |
| Me (我的) | Campus and semester, reminders and notifications, Android home-screen widgets, display and graphics quality, account security and data export |

- **To-dos and reminders**: understands Chinese time phrases such as 「明晚 8 点交报告」 ("hand in the report at 8 pm tomorrow"), supports repeating to-dos, and smart reminders avoid class time. Reminders arrive as in-app messages, email, browser push or Android local notifications.
- **Mini-games**: 合个大瓜 (a Suika-style fruit-merging game), Minesweeper, 2048, Sudoku and the Schulte table, with campus-wide leaderboards (the server replays each game to verify the score) and daily challenges. See [docs/GAMES.md](docs/GAMES.md).
- **Privacy**: GDUT single sign-on and academic data sync run on your phone and talk to the university directly. The server never stores your academic password or university cookies.
- **Design**: the "Daylight" (天光) design. Text sits on a 3D sky that follows the real weather and time of day, and each page has one frosted content sheet. See [docs/design-system.md](docs/design-system.md).

## Quick start

You need Node.js 24+ and pnpm 12.

```bash
pnpm install
cp apps/server/.env.example apps/server/.env   # fill in the two secrets and the database URL
pnpm db:up          # or skip Docker: see docs/DEVELOPMENT.md
pnpm db:migrate
pnpm dev            # http://localhost:5173
```

The full steps (running without Docker, where to find the sign-in code, opening the app on your phone through Tailscale) are in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

## Current version

- The Android installer is 1.0.0 (native version 11). The web version and the app's over-the-air update are at **1.3.1** (2026-12-19: a new design, a four-tab bottom bar, mini-games and leaderboards).
- The release flow (admins get a canary build first, then everyone) and notes on the production server are in [docs/HANDOFF.md](docs/HANDOFF.md).

## Documentation

The documents are written in Chinese.

| Document | Contents |
| --- | --- |
| [01-overview.md](docs/01-overview.md) | Product positioning, user scenarios, feature list, non-functional requirements |
| [02-architecture.md](docs/02-architecture.md) | Architecture, tech stack, directory layout, deployment |
| [03-backend.md](docs/03-backend.md) | Backend modules, data model, API, how each feature is built |
| [04-frontend.md](docs/04-frontend.md) | Frontend engineering, motion, device tiers and fallbacks |
| [design-system.md](docs/design-system.md) | The "Daylight" design system: components, type scale, colours, motion, review checklist |
| [GAMES.md](docs/GAMES.md) | Mini-games, leaderboards and daily challenges |
| [05-roadmap.md](docs/05-roadmap.md) | Development stages, risks and compliance (the early plan) and progress |
| [DEVELOPMENT.md](docs/DEVELOPMENT.md) | Local development setup, common commands, API conventions |
| [DEPLOYMENT.md](docs/DEPLOYMENT.md) | First-time server deployment, encrypted backups and restore |
| [HANDOFF.md](docs/HANDOFF.md) | Handoff guide: version baseline, release flow, operating rules |
| [REVIEW-2026-12-18.md](docs/REVIEW-2026-12-18.md) | Item-by-item record of the December 2026 backend review |

## Data and third-party services

- Weather: QWeather when it is configured; otherwise [Open-Meteo](https://open-meteo.com/) (CC BY 4.0), with [MET Norway](https://api.met.no/) (CC BY 4.0) as the fallback. The app shows the attribution.
- Fonts: [Geist](https://vercel.com/font) (SIL OFL 1.1) for Latin letters and numbers, bundled with the app. Chinese text uses the system fonts.
- GPU benchmark data comes from [detect-gpu](https://github.com/pmndrs/detect-gpu) (MIT) and is bundled with the app.
- Class period times have been checked against the official schedule of the Higher Education Mega Center (大学城) campus. Other campuses use the same template for now; see `packages/shared/src/gdut.ts`.

## License

[MIT](LICENSE)
