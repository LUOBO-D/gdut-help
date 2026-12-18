# YouHelp 设计系统：「天光」

2026-12 前端整改用的设计语言。目标是获奖网站水准（Awwwards / Webby / FWA），但**只换设计，不加功能**。
参考稿：`D:\llkiro\design\directions\a-*.html`（方向 A 天光）；样板页：`apps/web/src/features/today/`。

## 1. 一句话

字直接写在天空上；每页只有**一张**磨砂内容页（`ContentSheet`）；内容页里靠**留白和细线**分区，不再一块块叠玻璃卡片。

## 2. 页面骨架

```tsx
<div>
  <PageHeader eyebrow="2026–2027 学年 · 秋季学期" title="学业" action={<HeaderButton …/>} />
  <TextTabs …/>                       {/* 有分页时；写在天空上 */}
  {/* 天空上可以再放一点「主角信息」：大数字、本周第几周、日期条 */}
  <ContentSheet>
    <div className="space-y-7">
      <Section title="接下来" meta="3 节" action={<SectionLink to="/study">课表</SectionLink>}>
        <ul className={ROW_LIST}>…</ul>
      </Section>
      <Section title="…">…</Section>
    </div>
  </ContentSheet>
</div>
```

- `ContentSheet`（`components/ContentSheet.tsx`）：手机上满屏宽、铺到屏幕底，底栏浮在上面；电脑上是圆角面板。**每页最多一张。**
- 内容页里的 `GlassCard` / `.glass*` 会**自动**变成安静的分组底色（`--group-bg`，无模糊、无描边、无投影）。只有真正需要「成组」的东西才用分组（一张主推商家、一块表单）；列表优先用细线行。
- 地图页、小游戏棋盘这种全屏 / 强交互区域可以不用内容页，但页头和按钮照样用本系统的组件。

## 3. 组件（都在 `apps/web/src/components/`）

| 组件 | 用途 |
|---|---|
| `PageHeader` | `eyebrow`（标题上方小字）、`title`（32px 大标题）、`subtitle`（最多两行说明）、`action`（右上角）、`back`（子页面返回，如 `{ to: '/', label: '今天' }`） |
| `HeaderButton` | 页头右上角的图标按钮，必须给 `label`；主要操作（添加）用 `tone="accent"`；最多三个 |
| `TextTabs` | 一级分页：文字 + 下划线，写在天空上。**不要再用橙色胶囊** |
| `Segmented` | 二级切换：小号分段控件（按天/整周、绩点/学分/体测/四六级） |
| `ContentSheet` / `Section` / `SectionLink` / `ROW_LIST` | 内容页、分区、分区右上角链接、细线列表 class |
| `Button` | `primary`：每屏最多一个；`ghost`：安静的次要按钮 |
| `Sheet` | 弹层（已改成实心磨砂，里面的卡片也自动变安静） |
| `DateTimeField` | 日期 / 时间选择：显示「12月19日 周六 20:00」，点开系统选择器。**替换所有裸 `<input type="date|datetime-local|time">`** |
| `Field` / `Chip` / `Switch` / `Toast` / `Skeleton` | 照旧 |
| `icons.tsx` | 线条图标（24 网格、1.8 线宽、圆头）。缺图标就在自己的功能目录里按同样规格画，不要用 emoji |

## 4. 字号阶梯（Tailwind 类，已带行高和字重）

| 类 | 尺寸 | 用在 |
|---|---|---|
| `text-display` | 32/38 粗 | 页面大标题 |
| `text-title` | 22/28 粗 | 区块里的大字、弹层主角 |
| `text-headline` | 17/24 半粗 | 行标题、主推项 |
| `text-body` | 15/22 | 正文、列表行 |
| `text-callout` | 14/20 | 次要正文、按钮 |
| `text-caption` | 13/18 | 行的副信息 |
| `text-label` | 12.5/16 半粗 | 分区小标题、eyebrow |
| `text-micro` | 11/14 | 底栏文字、刻度 |

- 不再随手写 `text-[13px]` / `text-xs`；不小于 11px。
- 数字一律加 `num`（Geist 等宽数字）：时间、分数、温度、价格、计数。
- 主角数字可以用细体大字：`num text-[52px] font-[250] tracking-[-0.05em]`（温度、周数、绩点）。
- 课名、标题宁可两行（`line-clamp-2`）也不要被截成「工学…」。

## 5. 颜色角色（CSS 变量，随天气 × 时段自动换）

| 变量 / 类 | 角色 |
|---|---|
| `text-fg` / `text-fg-muted` / `text-fg-subtle` | 主 / 次 / 弱 三级文字 |
| `border-hairline` / `divide-hairline` / `bg-hairline` | 细线 |
| `bg-group`、`--group-bg-hover` | 内容页里的安静分组底色 |
| `--seg-active` | 分段控件里选中的那一格 |
| `text-accent` / `bg-accent` | **只给**：主要操作按钮、「现在 / 正在进行」、文字链接 |
| `text-danger` / `bg-danger` | 逾期、错误、未读提醒 |
| `bg-emerald-500` / `bg-amber-500` | 进行中 / 即将到来的小圆点，少量 |

- 选中态（分页、筛选、日期）用 **墨色**（`text-fg` + 下划线或 `--seg-active` 底），不用橙色填充。
- 徽标、标签不用橙色实底；需要强调时用小圆点或 `text-fg` 加粗。
- 不写死颜色（`#fff`、`bg-white/30`、`text-orange-*`）；需要时用上面的变量。课程色块（`session.color`）只做细条或小方块，不做大面积饱和底色上的白字。

## 6. 动效

- 页面切换已由 `AppShell` 统一做（新页面顺方向滑进 18px、天空转向），页面里**不要**再做整页进场动画。
- 页面内：列表 / 分区可以轻轻依次浮上来（`opacity` + `y` 8–10px，0.3s 内，间隔 ≤ 0.05s）。
- 只动 `transform` / `opacity`；**不要**新增 `backdrop-filter` 层，不要给模糊做动画，不要让两层磨砂叠着动（安卓 WebView 会掉帧）。
- 弹簧和时长用 `motion/presets.ts`；`MotionConfig reducedMotion="user"` 已全局处理「减少动态效果」。

## 7. 微交互

- 按下反馈：可点的大块用 `pressable`（缩到 0.96）或 `active:` 底色；图标按钮用 `HeaderButton`。
- 不要悬浮按钮压在列表或底栏上；新建类操作放进页头（`HeaderButton tone="accent"`）。
- 空状态写一句人话 + 一个能点的下一步。
- 表单：`Field` + `.field`；日期时间用 `DateTimeField`；一屏只有一个主按钮。

## 8. 响应式

- 手机 390px 为主；电脑 ≥1280px 有左侧导航，内容最宽 `max-w-5xl`。
- 电脑上内容页是圆角面板；宽的时候用 `xl:grid-cols-12` 分两栏，别让一列短内容拉满 1000px 宽。
- 横向放不下的分页 / 日期条允许横向滚动（`no-scrollbar`），不要换行挤成两排。

## 9. 导航（已完成，页面里不用管）

- 底栏 4 个入口：今天 · 学业 · 校园 · 吃什么；「待办」并入「今天」（整页 `/todo` 还在，从「今天」的待办分区进）；「我的」在今天页右上角头像。
- 选中标记是一颗小太阳（夜里是月亮），沿弧线飞到新的一格；天空和页面一起朝同一方向转。
- 键盘弹出时底栏收起；点当前这一格回到顶部。

## 10. 自查清单（每页改完都过一遍）

1. 排版留白：一屏里有没有一块块同样的卡片？分区之间是不是靠留白和细线？
2. 视觉层级：一眼先看到什么？同一信息有没有写两遍？
3. 色彩：橙色是不是只出现在主要操作和「现在」上？
4. 动效：有没有多余的动画？有没有叠着动的磨砂？
5. 微交互：按下有没有反馈？有没有东西挡住内容？
6. 响应式：390px 有没有被截断的字？1440px 有没有拉得太宽？
7. 原创性：这页和「天光」的其他页像不像一家人？
