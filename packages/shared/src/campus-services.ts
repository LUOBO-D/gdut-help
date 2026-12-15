/**
 * 广东工业大学校园空教室解析、节次推算与实用百宝箱数据。
 *
 * 包含：
 * 1. 教务系统（乘方教务）空教室 JSON / HTML 解析器 + 教学楼归类；
 * 2. 当前节次块推算（用于空教室查询默认直达「当前空闲」）；
 * 3. 广工常驻自习空间、跨校区校车与地铁出行、正版软件与学术福利、校园电话黄页与报修入口。
 */
import { matchCampusBuilding } from './campus-map.js';
import { periodsFor } from './gdut.js';

export interface PeriodBlock {
  /** 传给教务空教室查询的节次编码，例如 '0102' */
  code: string;
  label: string;
  startPeriod: number;
  endPeriod: number;
  /** 起止时间文案，例如 '08:30–10:05' */
  timeRange: string;
}

export function periodBlocksFor(campusId?: string | null): PeriodBlock[] {
  const periods = periodsFor(campusId);
  const pairs: [number, number, string][] = [
    [1, 2, '0102'],
    [3, 4, '0304'],
    [5, 6, '0506'],
    [7, 8, '0708'],
    [9, 10, '0910'],
    [11, 12, '1112'],
  ];
  return pairs.map(([s, e, code]) => {
    const startP = periods[s - 1];
    const endP = periods[e - 1];
    return {
      code,
      label: `${s}-${e} 节`,
      startPeriod: s,
      endPeriod: e,
      timeRange: startP && endP ? `${startP.start}–${endP.end}` : '',
    };
  });
}

/** 推算给定北京时间此刻所处或即将开始的 2 节连堂块（默认用于空教室查询） */
export function currentPeriodBlock(now: Date = new Date(), campusId?: string | null): PeriodBlock {
  const bj = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  const mins = bj.getUTCHours() * 60 + bj.getUTCMinutes();
  const blocks = periodBlocksFor(campusId);
  const periods = periodsFor(campusId);

  const toMin = (hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number) as [number, number];
    return h * 60 + m;
  };

  for (const b of blocks) {
    const endP = periods[b.endPeriod - 1];
    if (endP && mins < toMin(endP.end)) {
      return b;
    }
  }
  return blocks[blocks.length - 1]!;
}

export interface EmptyClassroom {
  /** 教室全称，例如 '教3-305' */
  name: string;
  /** 所属教学楼分组，例如 '教3'、'大教室'、'工学一号馆' */
  building: string;
  /** 座位数（教务返回时提供） */
  seats: number | null;
  /** 场地类型（如多媒体教室、智慧教室） */
  roomType: string | null;
  /** 校区名 */
  campus: string | null;
  /** 关联的 3D 校园地图建筑 ID（支持一键去自习导航） */
  mapBuildingId: string | null;
}

export interface EmptyRoomsInferenceResponse {
  source: 'timetable';
  rooms: EmptyClassroom[];
  occupiedCount: number;
  totalKnownRooms: number;
}

const clean = (v: unknown): string | null => {
  if (v === null || v === undefined) return null;
  const s = String(v).replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').trim();
  return s && s !== 'null' && s !== 'undefined' && s !== '-' && s !== '--' ? s : null;
};

export function inferBuildingGroup(roomName: string, rawBuilding: string | null = null): string {
  if (rawBuilding) return rawBuilding;
  const mTeach = /(教[1-6一二三四五六])/.exec(roomName);
  if (mTeach) return mTeach[1]!;
  if (/大教室/.test(roomName)) return '大教室';
  const mGong = /(工学[一二三四1-4]号?馆)/.exec(roomName);
  if (mGong) return mGong[1]!;
  const mLab = /(实验[一二三四1-4]号?楼?)/.exec(roomName);
  if (mLab) return mLab[1]!;
  const dash = roomName.split(/[-—]/)[0];
  return dash && dash.length <= 10 ? dash : '其他教学楼';
}

type RawRecord = Record<string, unknown>;

const ROOM_ALIASES = {
  name: ['jxcdmc', 'cdmc', 'jsmc', 'jsm', 'roomName', 'name', '教室名称', '场地名称', '教室', '教学场地'],
  building: ['jxlmc', 'lhmc', 'building', '教学楼', '楼栋'],
  seats: ['zws', 'kszws', 'skzws', 'seats', 'capacity', '座位数', '容量'],
  roomType: ['cdlbmc', 'jslbmc', 'roomType', 'type', '教室类型', '场地类别'],
  campus: ['xqmc', 'campus', '校区'],
} as const;

function pickRoomField(rec: RawRecord, field: keyof typeof ROOM_ALIASES): string | null {
  const keys = Object.keys(rec);
  for (const alias of ROOM_ALIASES[field]) {
    const hit = keys.find((k) => k.toLowerCase() === alias.toLowerCase());
    if (hit !== undefined) {
      const val = clean(rec[hit]);
      if (val !== null) return val;
    }
  }
  return null;
}

function collectRoomJson(node: unknown, out: RawRecord[], depth = 0) {
  if (depth > 6 || node === null || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const item of node) collectRoomJson(item, out, depth + 1);
    return;
  }
  const rec = node as RawRecord;
  if (pickRoomField(rec, 'name') !== null) {
    out.push(rec);
    return;
  }
  for (const val of Object.values(rec)) collectRoomJson(val, out, depth + 1);
}

function parseRoomHtml(html: string): RawRecord[] {
  const rows = [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)];
  if (rows.length < 2) return [];
  const cellsOf = (r: string) => [...r.matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((m) => clean(m[1]) ?? '');
  const headerIdx = rows.findIndex((r) => cellsOf(r[1]!).some((c) => /教室|场地|名称/.test(c)));
  if (headerIdx < 0) return [];
  const headers = cellsOf(rows[headerIdx]![1]!);
  const out: RawRecord[] = [];
  for (let i = headerIdx + 1; i < rows.length; i++) {
    const cells = cellsOf(rows[i]![1]!);
    if (cells.length < 1) continue;
    const rec: RawRecord = {};
    headers.forEach((h, idx) => {
      if (h && cells[idx] !== undefined) rec[h] = cells[idx];
    });
    if (pickRoomField(rec, 'name')) out.push(rec);
  }
  return out;
}

/** 解析广工教务空教室查询结果（JSON 或 HTML 表格） */
export function parseEmptyClassrooms(raw: string): EmptyClassroom[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];

  let rawRecords: RawRecord[] = [];
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      collectRoomJson(JSON.parse(trimmed) as unknown, rawRecords);
    } catch {
      return [];
    }
  } else if (/<tr\b/i.test(trimmed)) {
    rawRecords = parseRoomHtml(trimmed);
  }

  const dedup = new Map<string, EmptyClassroom>();
  for (const rec of rawRecords) {
    const name = pickRoomField(rec, 'name');
    if (!name) continue;
    const building = inferBuildingGroup(name, pickRoomField(rec, 'building'));
    const seatsRaw = pickRoomField(rec, 'seats');
    const seatsNum = seatsRaw ? Number(seatsRaw.replace(/[^\d]/g, '')) : NaN;
    const seats = Number.isFinite(seatsNum) && seatsNum > 0 ? seatsNum : null;
    const matched = matchCampusBuilding(name) ?? matchCampusBuilding(building);

    dedup.set(name, {
      name,
      building,
      seats,
      roomType: pickRoomField(rec, 'roomType'),
      campus: pickRoomField(rec, 'campus'),
      mapBuildingId: matched?.id ?? null,
    });
  }

  return [...dedup.values()].sort(
    (a, b) => a.building.localeCompare(b.building, 'zh-CN') || a.name.localeCompare(b.name, 'zh-CN'),
  );
}

// ============================================================
// 广工校园常驻自习空间 & 实用百宝箱数据
// ============================================================

export interface StudySpot {
  id: string;
  name: string;
  area: string;
  hours: string;
  tip: string;
  mapQuery: string;
  tags: string[];
}

export const GDUT_STUDY_SPOTS: readonly StudySpot[] = [
  {
    id: 'lib',
    name: '大学城图书馆',
    area: '中环西路南侧核心区',
    hours: '08:00–22:30',
    tip: '二至七楼均有空调与插座，考试周建议提前通过图书馆公众号预约座位或研修室',
    mapQuery: '图书馆',
    tags: ['空调', '插座充足', '最安静'],
  },
  {
    id: 'teach34',
    name: '教学楼 3 / 4 号楼',
    area: '教学区中段',
    hours: '07:30–22:30',
    tip: '离一饭/二饭和图书馆都近，没课的教室默认开放通宵前自习，下课顺路最省时间',
    mapQuery: '教3',
    tags: ['免预约', '下课顺路', '有空调'],
  },
  {
    id: 'teach12',
    name: '教学楼 1 / 2 号楼',
    area: '教学区东侧',
    hours: '07:30–22:30',
    tip: '高层小教室通常更安静，适合刷题、线上会议或背诵',
    mapQuery: '教1',
    tags: ['免预约', '高层安静'],
  },
  {
    id: 'teach56',
    name: '教学楼 5 / 6 号楼',
    area: '教学区西侧',
    hours: '07:30–22:30',
    tip: '靠近生活西区和三饭/四饭，西区同学晚自习步行回宿舍最近',
    mapQuery: '教5',
    tags: ['近西区', '免预约'],
  },
  {
    id: 'big',
    name: '大教室（阶梯教室）',
    area: '教学区南侧',
    hours: '07:30–22:00',
    tip: '空间开阔座位多，适合午休间隙临时写作业或看网课',
    mapQuery: '大教室',
    tags: ['座位多', '免预约'],
  },
  {
    id: 'gong',
    name: '工学馆 / 实验楼公共区',
    area: '实验教学区',
    hours: '08:00–22:00',
    tip: '大厅与部分楼层设有讨论桌，适合小组讨论与做实验报告',
    mapQuery: '工学一号馆',
    tags: ['可讨论', '近实验楼'],
  },
];

export type CampusServiceCategory = 'benefits' | 'academic' | 'life' | 'transit';

/** 网络环境提示：公网直达 / 仅校园网 / 校外接入工具 */
export type CampusNetworkScope = 'public' | 'campus' | 'vpn';

export interface CampusWechatEntry {
  type: 'official' | 'miniprogram' | 'wecom';
  /** 展示名称，例如「电精灵」「广东工大校园卡 (GDUTCARD)」 */
  name: string;
  /** 一键复制给同学去微信搜索的精准关键词或微信号 */
  copyText: string;
}

export interface CampusExtraLink {
  label: string;
  url: string;
}

export interface CampusServiceLink {
  id: string;
  category: CampusServiceCategory;
  title: string;
  subtitle: string;
  badge?: string;
  network?: CampusNetworkScope;
  url?: string;
  urlLabel?: string;
  extraLinks?: CampusExtraLink[];
  wechat?: CampusWechatEntry;
  phone?: string;
  mapQuery?: string;
  detail: string;
  /** 分步实操获取/办理教程，告别只放官网通告栏 */
  steps?: string[];
  /** 避坑提示或补充说明 */
  note?: string;
}

export const GDUT_CAMPUS_SERVICES: readonly CampusServiceLink[] = [
  // ============================================================
  // 一、正版软件与广工学生专属福利
  // ============================================================
  {
    id: 'gdut-mail',
    category: 'benefits',
    title: '广工学生邮箱（领教育福利钥匙）',
    subtitle: '新邮箱 @mails.gdut.edu.cn · 旧邮箱 @mail2.gdut.edu.cn',
    badge: '必先开通',
    network: 'public',
    url: 'https://mails.gdut.edu.cn/',
    urlLabel: '新邮箱登录',
    extraLinks: [{ label: '旧邮箱 (mail2)', url: 'https://mail.mail2.gdut.edu.cn/' }],
    detail: '在校生专属 .edu.cn 教育邮箱，是申请 GitHub、JetBrains、Notion、Figma 等全部正版学生福利的核心凭证。',
    steps: [
      '关注并加入「广东工业大学」企业微信后，系统自动分配新邮箱（姓名拼音+数字@mails.gdut.edu.cn）。',
      '手机端在企业微信底部「邮件」直接收发；电脑端打开 mails.gdut.edu.cn，用企业微信/微信扫码或手机验证码登录。',
      '老生原有「学号@mail2.gdut.edu.cn」旧邮箱仍可继续使用，同样属于官方 .edu.cn 邮箱。',
    ],
    note: '配置 Foxmail 等第三方客户端需在网页端「设置 → 邮箱绑定 → 安全登录」生成客户端专用密码。',
  },
  {
    id: 'gdut-software',
    category: 'benefits',
    title: '广工校内正版软件平台',
    subtitle: 'WPS Office (Win/Linux) · 中望 CAD · 数科版式办公套件',
    badge: '内嵌激活',
    network: 'campus',
    url: 'https://ms.gdut.edu.cn/soft',
    urlLabel: '直达下载页',
    detail: '学校官方正版软件分发站点，提供内嵌学校授权的免费安装包，下载安装即享正版（无需找破解工具）。',
    steps: [
      '先连接广工校园网；若在校外，先登录学生 VPN（stuvpn.gdut.edu.cn）接入内网。',
      '打开 ms.gdut.edu.cn/soft，点击右上角「登录」完成统一身份认证。',
      '按需下载 WPS Office、中望 CAD 或数科版式办公套件，安装包已内嵌授权，装完即可使用。',
    ],
    note: '经核实，该平台当前仅提供上述 3 款正版软件，暂未提供免费的 Windows / Microsoft Office / MATLAB 校内激活。',
  },
  {
    id: 'github-pack',
    category: 'benefits',
    title: 'GitHub 学生开发者大礼包',
    subtitle: 'Copilot 免费 · 域名 · 云额度 · Termius · 1Password',
    badge: '程序员神券',
    network: 'public',
    url: 'https://education.github.com/pack',
    urlLabel: '去申请礼包',
    detail: '面向在校大学生的顶级免费开发权益合集，覆盖 AI 编程助手、正版工具与云服务额度。',
    steps: [
      '登录 GitHub，在 Settings → Emails 中添加并验证你的广工学生邮箱（@mails.gdut.edu.cn 或 @mail2.gdut.edu.cn）。',
      '在学信网下载《教育部学籍在线验证报告》（建议中英文版均备好）或拍清晰学生证照片。',
      '打开申请页选学校「Guangdong University of Technology」，定位保持在校内提交证明，审核通常数小时至 3 天通过。',
    ],
  },
  {
    id: 'jetbrains-edu',
    category: 'benefits',
    title: 'JetBrains 全家桶免费正版',
    subtitle: 'IDEA · PyCharm · CLion · WebStorm · DataGrip 专业版',
    badge: '1 分钟秒过',
    network: 'public',
    url: 'https://www.jetbrains.com/academy/student-pack/',
    urlLabel: '立即领授权',
    detail: '广工工科/计算机写代码必备，在校期间全部旗舰 IDE 专业版免费使用，每年可免费续期。',
    steps: [
      '打开申请页点击「Apply now」，认证方式选择「University email address」。',
      '填写你的广工学生邮箱（@mails.gdut.edu.cn 或 @mail2.gdut.edu.cn）并提交。',
      '打开企业微信「邮件」点击 JetBrains 确认链接，绑定账号后在 IDE 内登录即可激活（也可直接关联 GitHub 学生包秒过）。',
    ],
  },
  {
    id: 'notion-figma-edu',
    category: 'benefits',
    title: 'Notion Plus & Figma 教育免费版',
    subtitle: '笔记协作无限制 · 专业原型设计免费升级',
    badge: '设计/笔记',
    network: 'public',
    url: 'https://www.notion.com/product/notion-for-education',
    urlLabel: 'Notion 教育版',
    extraLinks: [{ label: 'Figma 教育版', url: 'https://www.figma.com/education/' }],
    detail: '做课程笔记、毕设文档、小组原型设计零门槛升级付费专业版。',
    steps: [
      'Notion：用广工 .edu.cn 邮箱注册或在 Settings → Plans 选择「Get free education plan」自动解锁 Plus 套餐。',
      'Figma：打开教育申请页登录账号，选择 Higher Education 并填写广工学生邮箱提交认证，即可免费开通 Professional 团队空间。',
    ],
  },
  {
    id: 'apple-edu',
    category: 'benefits',
    title: 'Apple 中国高校教育优惠',
    subtitle: 'Mac / iPad 教育直降 · 暑期返校季常赠耳机/笔',
    badge: '购机省钱',
    network: 'public',
    url: 'https://www.apple.com.cn/cn-edu/store',
    urlLabel: '教育商店直达',
    detail: 'Apple 官方高校折扣通道，全年购买 Mac 与 iPad 享学生专享价，7–9 月返校季常叠加赠品。',
    steps: [
      '打开教育商店链接，按页面指引通过支付宝「校园派」或 UNiDAYS 完成在校生学籍认证。',
      '认证通过后直接在该页面下单，或持学生证/学信网证明到线下 Apple Store 享同等教育价。',
    ],
  },
  {
    id: 'cloud-student',
    category: 'benefits',
    title: '阿里云 / 腾讯云高校学生优惠',
    subtitle: '学生专享云服务器与体验额度（课设 / 毕设部署）',
    badge: '云主机福利',
    network: 'public',
    url: 'https://university.aliyun.com/',
    urlLabel: '阿里云高校计划',
    extraLinks: [{ label: '腾讯云校园优惠', url: 'https://cloud.tencent.com/act/campus' }],
    detail: '做 Web 课设、毕业设计或练 Linux 运维时，凭在校生身份可领免费体验券或特惠轻量应用服务器。',
    steps: [
      '打开任一平台链接登录账号，按提示完成实名认证与支付宝/学信网学生身份核验。',
      '在活动页领取高校学生无门槛代金券或选购年度特惠学生机即可部署项目。',
    ],
  },
  {
    id: 'gdut-mirrors',
    category: 'benefits',
    title: '广工开源软件镜像站',
    subtitle: 'Ubuntu · Debian · PyPI (pip) · Anaconda 内网高速源',
    badge: '内网满速',
    network: 'campus',
    url: 'https://mirrors.gdut.edu.cn/',
    urlLabel: '打开镜像站',
    detail: '广工校内自建开源镜像服务，装 Linux 镜像、配 Python/Node 依赖速度拉满，告别外网超时。',
    steps: [
      '连接校园网打开 mirrors.gdut.edu.cn。',
      '在首页找到对应系统或包管理器（如 pip / apt / conda），点击右侧帮助图标一键复制换源命令。',
    ],
  },

  // ============================================================
  // 二、写论文、电子书与学习直达
  // ============================================================
  {
    id: 'cnki-carsi',
    category: 'academic',
    title: '知网（CNKI）免 VPN 校外免费下论文',
    subtitle: 'CARSI 官方直连 · 寒暑假/宿舍用流量也能下',
    badge: '写论文神器',
    network: 'public',
    url: 'https://fsso.cnki.net/',
    urlLabel: '知网机构登录',
    detail: '无需装 VPN 客户端！直接走教育部 CARSI 统一认证，校外免费下载广工图书馆已购的知网期刊与硕博论文。',
    steps: [
      '打开 fsso.cnki.net（中国知网 CARSI 专属登录入口）。',
      '在高校搜索框输入并选择「广东工业大学」，点击「前往」。',
      '跳转至广工统一身份认证（authserver.gdut.edu.cn），用学号和密码登录并同意授权。',
      '自动跳回知网首页，右上角显示「广东工业大学」即可直接免费下载文献。',
    ],
  },
  {
    id: 'carsi-databases',
    category: 'academic',
    title: 'IEEE / Springer / 万方外文数据库',
    subtitle: 'CARSI 外文总入口 · 图书馆全库导航',
    badge: '科研文献',
    network: 'public',
    url: 'https://ds.carsi.edu.cn/',
    urlLabel: 'CARSI 总入口',
    extraLinks: [{ label: '广工电子资源总库', url: 'https://opac.gdut.edu.cn/#/dataBaseNav' }],
    detail: '直达 IEEE Xplore、ScienceDirect、Web of Science、Springer、万方等广工已购学术资源。',
    steps: [
      '校外优先打开 ds.carsi.edu.cn，查找对应数据库并选「广东工业大学」统一认证直登。',
      '若目标外文库暂未接入 CARSI，先连学生 VPN（stuvpn.gdut.edu.cn），再从「广工电子资源总库」点击进入。',
    ],
  },
  {
    id: 'jd-reading',
    category: 'academic',
    title: '京东读书专业版（免费 20 万+ 电子书）',
    subtitle: '广工图书馆官方已购 · 校内外不限 IP 畅读',
    badge: '免费看书',
    network: 'public',
    detail: '覆盖计算机、经管、考研、文学等 20 万+ 正版电子书，绑定广工身份后手机/平板免费随时读。',
    steps: [
      '在手机应用商店搜索并安装「京东读书专业版」（注意不是普通版京东读书）。',
      '打开 App 点注册/登录 → 机构选择「广东工业大学」。',
      '通过广工统一身份认证登录后绑定个人手机号，即可校内外永久免广告免费畅读。',
    ],
  },
  {
    id: 'opac',
    category: 'academic',
    title: '图书馆馆藏查书 & 我的借阅',
    subtitle: '查索书号/楼层 · 查到期时间 · 线上续借',
    network: 'public',
    url: 'https://opac.gdut.edu.cn/',
    urlLabel: '馆藏检索',
    extraLinks: [{ label: '我的图书馆', url: 'https://opac.gdut.edu.cn/#/personalExternal/0' }],
    mapQuery: '图书馆',
    detail: '支持按书名、作者、ISBN 查各校区在馆状态与索书号，也能直接查看借阅清单和到期提醒。',
  },
  {
    id: 'stuvpn',
    category: 'academic',
    title: '广工学生专属校外 VPN',
    subtitle: '校外访问正版软件平台与内网数据库',
    badge: '学生专用',
    network: 'vpn',
    url: 'https://stuvpn.gdut.edu.cn/',
    urlLabel: '打开学生 VPN',
    detail: '寒暑假在家或校外用流量需要访问 ms.gdut.edu.cn 或仅限内网的科研库时使用。',
    steps: [
      '打开 stuvpn.gdut.edu.cn（注意：学生请用 stuvpn，vpn.gdut.edu.cn 为教职工专用）。',
      '使用广工统一身份认证账号（学号+密码）登录，按页面指引完成客户端或网页接入。',
    ],
  },
  {
    id: 'second-class',
    category: 'academic',
    title: '第二课堂时长查询（企微 / 学工 / i志愿）',
    subtitle: '企微工作台查二课时长 · 学工查劳动实践 · i志愿查志愿证明',
    badge: '二课直达',
    network: 'public',
    url: 'https://nic.gdut.edu.cn/info/1029/1861.htm',
    urlLabel: '企微入口攻略',
    extraLinks: [
      { label: '学工系统（劳动/实践）', url: 'https://xsgl.gdut.edu.cn/student' },
      { label: 'i志愿（志愿时长）', url: 'https://www.izyz.org.cn/' },
      { label: '教务创新项', url: 'https://jxfw.gdut.edu.cn/' },
    ],
    wechat: {
      type: 'wecom',
      name: '广东工业大学（企微工作台）',
      copyText: '广东工业大学',
    },
    detail: '广工第二课堂时长由「广东工业大学」企业微信工作台内授权展示；劳动实践与志愿服务时长分别可在学工系统与 i志愿 核对。',
    steps: [
      '打开手机「企业微信」→ 进入「广东工业大学」→ 底部「工作台」→ 点开「第二课堂」查看实时时长（未加入可点上方「企微入口攻略」激活）。',
      '社会实践、劳动教育与综合测评记录，直接点上方「学工系统（劳动/实践）」用统一身份认证查看。',
      '志愿服务时长官方证明点上方「i志愿（志愿时长）」或微信搜「i志愿」小程序查询。',
    ],
  },
  {
    id: 'study-portals',
    category: 'academic',
    title: '高频学习直达（蕴瑜 / 查重 / 大创 / 校历）',
    subtitle: '教务高频子系统一步直达，不绕官网首页',
    network: 'public',
    url: 'https://courses.gdut.edu.cn/',
    urlLabel: '蕴瑜课堂',
    extraLinks: [
      { label: '官方教学日历', url: 'https://jwc.gdut.edu.cn/jxrl.htm' },
      { label: '论文查重盲审', url: 'https://cloud.fanyu.com/organ/lib/gdut' },
      { label: '大创系统', url: 'http://dcxt.gdut.edu.cn/CXCY/A' },
      { label: '电子签章核验', url: 'https://dzqz.gdut.edu.cn/verifier' },
    ],
    detail: '精选教务处官网下最常用的学习与毕业业务直达入口，省去层层翻公告栏。',
  },
  {
    id: 'career',
    category: 'academic',
    title: '广工就业指导与宣讲会',
    subtitle: '进校宣讲会排期 · 双选会 · 三方与实习',
    network: 'public',
    url: 'https://career.gdut.edu.cn/',
    urlLabel: '查看招聘',
    detail: '汇总广工专属校招岗位、进校企业宣讲会时间地点与毕业就业手续。',
  },

  // ============================================================
  // 三、校园生活、缴费报修与黄页
  // ============================================================
  {
    id: 'dorm-electricity',
    category: 'life',
    title: '大学城宿舍电费充值',
    subtitle: '微信关注「电精灵」在线查余额与交电费',
    badge: '高频必备',
    network: 'public',
    wechat: {
      type: 'official',
      name: '电精灵',
      copyText: '电精灵',
    },
    detail: '大学城宿舍实时查剩余电量与在线缴电费的官方通道，避免半夜跳闸断电。',
    steps: [
      '点击下方「复制公众号」打开微信搜索并关注「电精灵」。',
      '进入公众号底部菜单，绑定「广东工业大学 → 对应楼栋与宿舍房间号」。',
      '选择充值金额微信支付，一般几分钟内自动下发到宿舍电表。',
    ],
  },
  {
    id: 'campus-card',
    category: 'life',
    title: '校园卡微信充值 · 挂失与补卡',
    subtitle: '公众号 GDUTCARD · 东十 / 西七服务点',
    badge: '一卡通',
    network: 'public',
    wechat: {
      type: 'official',
      name: '广东工大校园卡 (GDUTCARD)',
      copyText: 'GDUTCARD',
    },
    phone: '020-39322360',
    mapQuery: '东十',
    detail: '手机微信一键充饭卡、自助挂失解挂；补卡前往东十栋西侧一楼（39322360）或西七栋西侧一楼（39322361）。',
    steps: [
      '微信搜索关注「广东工大校园卡」（微信号 GDUTCARD），输入学号与校园卡密码绑定。',
      '校园卡初始密码一般为身份证后 6 位数字（末位为字母则往前顺推 1 位；港澳台/护照为 888888）。',
      '微信充值完成后，到食堂/超市任意联网 POS 机刷一次卡即自动完成圈存到账。',
    ],
  },
  {
    id: 'gdut-wecom',
    category: 'life',
    title: '广工企业微信（校内微应用 & 通知）',
    subtitle: '查收学生邮箱 · 请假审批 · 校内各类微应用总入口',
    badge: '全校总入口',
    network: 'public',
    url: 'https://nic.gdut.edu.cn/info/1029/1861.htm',
    urlLabel: '官方激活攻略',
    wechat: {
      type: 'wecom',
      name: '广东工业大学（企业微信）',
      copyText: '广东工业大学',
    },
    detail: '广工移动端核心工作台：激活后自动开通学生邮箱，可一站使用请假、办事与第二课堂等校内微应用。',
    steps: [
      '打开官方激活攻略扫码，用统一身份认证（首次需点右下角「账号激活」填学号、姓名、身份证号）完成认证。',
      '绑定常用手机号并加入「广东工业大学」，下载「企业微信」App 登录。',
      '进入底部「工作台」使用校内微应用，底部「邮件」自动关联 @mails.gdut.edu.cn 邮箱。',
    ],
  },
  {
    id: 'campus-net',
    category: 'life',
    title: '校园网开户 · 续费 · 故障报修',
    subtitle: 'selfmanager 自助缴费 · 公众号 GDUTNIC · 39323866',
    badge: '宽带/Wi-Fi',
    network: 'public',
    url: 'https://selfmanager.gdut.edu.cn/',
    urlLabel: '自助缴费查账',
    extraLinks: [{ label: '宿舍网络排障指南', url: 'https://nic.gdut.edu.cn/info/1029/2747.htm' }],
    wechat: {
      type: 'official',
      name: '广东工业大学网络中心 (GDUTNIC)',
      copyText: 'GDUTNIC',
    },
    phone: '020-39323866',
    mapQuery: '实验三号楼',
    detail: '登录自助平台查余额、续费与改密码；宿舍断网或认证异常可微信报障或每日 08:00–21:30 致电。',
    steps: [
      '开户/续费/改密码：打开 selfmanager.gdut.edu.cn，用校园网上网账号和密码登录办理。',
      '报修：关注公众号「GDUTNIC」在线报障，或拨打 020-39323866，大学城现场服务点在实验三号楼 712 室。',
    ],
  },
  {
    id: 'gdut-classroom-mini',
    category: 'life',
    title: '教学楼自习室 & 储物柜预约',
    subtitle: '微信小程序「工大课室」· 课室报修',
    network: 'public',
    wechat: {
      type: 'miniprogram',
      name: '工大课室',
      copyText: '工大课室',
    },
    detail: '广工课室管理中心官方小程序，支持公共自习室固定座位申请、教学楼智能储物柜预约与设备报修。',
    steps: [
      '点击下方复制「工大课室」，在微信顶部搜索打开同名小程序。',
      '在「教室预约」办理公共自习室座位或储物柜；日常找临时没课教室可直接用 App「空教室」。',
    ],
  },
  {
    id: 'xsgl-student',
    category: 'life',
    title: '学工系统（请假 / 医保 / 综测 / 奖助）',
    subtitle: 'xsgl.gdut.edu.cn 学生端 · 支持统一认证',
    network: 'public',
    url: 'https://xsgl.gdut.edu.cn/student',
    urlLabel: '打开学工系统',
    extraLinks: [{ label: '心理咨询预约', url: 'http://psy.gdut.edu.cn/user/login.do' }],
    detail: '办理学生请假、综合测评填报、奖助学金与困难认定、劳动教育记录、学生医保与勤工助学。',
  },
  {
    id: 'hospital',
    category: 'life',
    title: '校医院就诊 & 公费医保报销',
    subtitle: '24 小时医护值班 · 公费医疗转诊与报销指引',
    badge: '24h 值班',
    network: 'public',
    url: 'https://xyy.gdut.edu.cn/ylbx.htm',
    urlLabel: '医保报销专栏',
    extraLinks: [
      {
        label: '报销流程 PDF',
        url: 'https://xyy.gdut.edu.cn/system/_content/download.jsp?urltype=news.DownloadAttachUrl&owner=1943007490&wbfileid=14347192',
      },
    ],
    mapQuery: '校医院',
    detail: '位于东区北侧紧邻一饭与东区服务中心，日常看病、校外就医开转诊单及公费医保报销必备。',
    steps: [
      '常规看病直接携带校园卡/身份证到大学城校医院挂号就诊。',
      '需去校外三甲医院就医时，除急诊外务必先在校医院开具转诊单，否则可能无法按比例报销。',
      '点击「报销流程 PDF」查看最新报销所需材料清单与周四上午集中报销预约方式。',
    ],
  },
  {
    id: 'security-phone',
    category: 'life',
    title: '保卫处值班电话（大学城）',
    subtitle: '校园应急安全 · 失物求助 · 户政咨询',
    badge: '应急',
    phone: '020-39322109',
    mapQuery: '保卫处',
    detail: '校内遇到突发安全状况、交通事故或紧急求助时请第一时间拨打。',
  },
  {
    id: 'jwc-phone',
    category: 'life',
    title: '教务处学务科 / 教务科',
    subtitle: '学籍成绩 39322661 · 排课教室 39322660 · 行政楼 320',
    phone: '020-39322661',
    mapQuery: '行政楼',
    detail: '选课排课、教室借用咨询教务科（020-39322660）；成绩单、学籍异动咨询学务科（020-39322661）。',
  },

  // ============================================================
  // 四、出行与跨校区换乘
  // ============================================================
  {
    id: 'metro4',
    category: 'transit',
    title: '地铁 4 / 7 号线 · 大学城南站',
    subtitle: '往黄村末班约 23:15 · 往南沙客运港约 23:40',
    badge: '进市区最快',
    mapQuery: '大学城南',
    detail: '从广工东区/教学区骑行或坐 381/382 公交约 8–12 分钟直达大学城南地铁口（可换乘 7 号线去广州南站）。',
  },
  {
    id: 'ring-bus',
    category: 'transit',
    title: '大学城环岛公交（381 / 382 / 番201）',
    subtitle: '中环西路与外环西路串联各高校、GOGO 与地铁口',
    mapQuery: '广工',
    detail: '晚间回校或去 GOGO 新天地、贝岗、广外/中大商圈首选，高峰期约 6–10 分钟一班。',
    steps: [
      '去大学城南地铁口或 GOGO 新天地：在广工东区/教学区外环西路站坐 381 / 382 路。',
      '实时到站可用微信「乘车码」小程序或高德地图查下一班车距站时间，避免久等。',
    ],
  },
  {
    id: 'cross-campus-transit',
    category: 'transit',
    title: '广工跨校区地铁路线 & 班车说明',
    subtitle: '大学城 ↔ 东风路 / 龙洞校区交通速查',
    network: 'public',
    url: 'https://www.gdut.edu.cn/info/1902/9559.htm',
    urlLabel: '官方班车时刻',
    mapQuery: '行政楼',
    detail: '跨校区往返首选地铁；学校交通班车主要面向教职工通勤及大型双选会/活动专线。',
    steps: [
      '大学城 ↔ 东风路校区：大学城南坐 4 号线至车陂南换 5 号线，在区庄/淘金站下车步行即达（约 50 分钟）。',
      '大学城 ↔ 龙洞校区：大学城南坐 4 号线至黄村/车陂南换乘至 6 号线植物园/龙洞站（约 55–65 分钟）。',
      '如需查看教工班车或大型招聘会专线发车表，可点上方「官方班车时刻」。',
    ],
  },
];
