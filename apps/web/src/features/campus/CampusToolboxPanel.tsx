import {
  GDUT_CAMPUS_SERVICES,
  type CampusNetworkScope,
  type CampusServiceCategory,
  type CampusServiceLink,
  type CampusWechatEntry,
} from '@gduthelp/shared';
import { useMemo, useState, type ComponentType, type SVGProps } from 'react';
import { useNavigate } from 'react-router';
import { ROW_LIST, Section } from '../../components/ContentSheet';
import {
  BookOpenIcon,
  ChevronRightIcon,
  CopyIcon,
  ExternalLinkIcon,
  NavigationIcon,
  PhoneIcon,
  SearchIcon,
  XIcon,
} from '../../components/icons';
import { toast } from '../../lib/toast-store';
import { GiftIcon, GridIcon, TrainIcon, WrenchIcon } from './CampusIcons';

type CategoryFilter = 'all' | CampusServiceCategory;
type IconComp = ComponentType<SVGProps<SVGSVGElement> & { size?: number }>;

const CATEGORY_META: { id: CampusServiceCategory; title: string; short: string; icon: IconComp }[] = [
  { id: 'benefits', title: '正版软件与广工学生福利', short: '福利正版', icon: GiftIcon },
  { id: 'academic', title: '论文文献、图书与学习直达', short: '论文学习', icon: BookOpenIcon },
  { id: 'life', title: '校园生活、缴费报修与黄页', short: '生活报修', icon: WrenchIcon },
  { id: 'transit', title: '地铁公交与跨校区出行', short: '出行换乘', icon: TrainIcon },
];

/** 网络范围：一颗小圆点 + 字，不再用彩色胶囊 */
const NETWORK_BADGE: Record<CampusNetworkScope, { label: string; dot: string }> = {
  public: { label: '公网直达', dot: 'bg-emerald-500' },
  campus: { label: '仅校园网', dot: 'bg-amber-500' },
  vpn: { label: '校外接入', dot: 'bg-fg-subtle' },
};

const WECHAT_PREFIX: Record<CampusWechatEntry['type'], string> = {
  official: '复制公众号',
  miniprogram: '复制小程序',
  wecom: '复制企微名',
};

/** 行里的次要操作：安静的小按钮 */
const ACTION = 'inline-flex h-8 items-center gap-1 rounded-full bg-group px-3 text-caption font-medium text-fg transition-colors hover:bg-[var(--group-bg-hover)]';

/**
 * 广工实用百宝箱：
 * 收录广工正版软件、学生邮箱与开发者教育福利、CARSI 免 VPN 下论文、电精灵/校园卡/企业微信等高频刚需，
 * 每项均配备直达入口或一键复制公众号 + 可展开分步获取教程。
 */
export function CampusToolboxPanel() {
  const navigate = useNavigate();
  const [keyword, setKeyword] = useState('');
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const trimmed = keyword.trim().toLowerCase();

  const filtered = useMemo(() => {
    return GDUT_CAMPUS_SERVICES.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (!trimmed) return true;
      const haystack = [
        item.title,
        item.subtitle,
        item.detail,
        item.badge ?? '',
        item.phone ?? '',
        item.wechat?.name ?? '',
        item.wechat?.copyText ?? '',
        ...(item.steps ?? []),
        item.note ?? '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(trimmed);
    });
  }, [category, trimmed]);

  const sections = useMemo(() => {
    return CATEGORY_META.map((meta) => ({
      ...meta,
      items: filtered.filter((item) => item.category === meta.id),
    })).filter((s) => s.items.length > 0);
  }, [filtered]);

  const counts = useMemo(() => {
    const out: Record<string, number> = { all: GDUT_CAMPUS_SERVICES.length };
    for (const item of GDUT_CAMPUS_SERVICES) out[item.category] = (out[item.category] ?? 0) + 1;
    return out;
  }, []);

  const toggleExpanded = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`已复制${label}：${text}`);
    } catch {
      toast.info(`${label}：${text}`);
    }
  };

  const filters: { id: CategoryFilter; short: string; icon: IconComp }[] = [
    { id: 'all', short: '全部', icon: GridIcon },
    ...CATEGORY_META.map((m) => ({ id: m.id, short: m.short, icon: m.icon })),
  ];

  return (
    <div className="space-y-7">
      {/* 搜索 + 分类：一排图标，一眼能扫 */}
      <div className="space-y-4">
        <div className="flex h-11 items-center gap-2 rounded-2xl bg-group px-3.5">
          <SearchIcon size={16} className="shrink-0 text-fg-muted" />
          <input
            type="search"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="搜百宝箱：邮箱、WPS、GitHub、知网…"
            aria-label="搜索校园服务"
            className="min-w-0 flex-1 bg-transparent text-body outline-none placeholder:text-fg-subtle"
          />
          {keyword && (
            <button type="button" onClick={() => setKeyword('')} aria-label="清空搜索" className="text-fg-muted hover:text-fg">
              <XIcon size={15} />
            </button>
          )}
        </div>

        <div className="grid grid-cols-5 gap-1 xl:max-w-xl" role="radiogroup" aria-label="分类">
          {filters.map(({ id, short, icon: CatIcon }) => {
            const active = category === id;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setCategory(id)}
                className="group flex flex-col items-center gap-1.5 rounded-2xl py-1.5"
              >
                <span
                  className={`grid size-12 place-items-center rounded-2xl transition-colors ${
                    active ? 'bg-fg text-fg-inverse' : 'bg-group text-fg group-hover:bg-[var(--group-bg-hover)]'
                  }`}
                >
                  <CatIcon size={22} />
                </span>
                <span className={`text-label ${active ? 'text-fg' : 'font-medium text-fg-muted'}`}>
                  {short}
                  <span className="num ml-0.5 text-micro text-fg-subtle">{counts[id] ?? 0}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {sections.length === 0 ? (
        <p className="py-8 text-center text-callout text-fg-muted">
          没有找到「{keyword.trim()}」，试试搜「邮箱」「知网」「电精灵」或「WPS」
        </p>
      ) : (
        sections.map((section) => (
          <Section key={section.id} title={section.title} meta={section.items.length}>
            <ul className={`${ROW_LIST} xl:grid xl:grid-cols-2 xl:gap-x-10 xl:divide-y-0`}>
              {section.items.map((item) => (
                <ServiceRow
                  key={item.id}
                  item={item}
                  expanded={Boolean(expandedIds[item.id]) || Boolean(trimmed && item.steps?.length)}
                  onToggleSteps={() => toggleExpanded(item.id)}
                  onCopy={copyText}
                  onNavigateMap={(q) => void navigate(`/map?q=${encodeURIComponent(q)}`)}
                />
              ))}
            </ul>
          </Section>
        ))
      )}
    </div>
  );
}

function ServiceRow({
  item,
  expanded,
  onToggleSteps,
  onCopy,
  onNavigateMap,
}: {
  item: CampusServiceLink;
  expanded: boolean;
  onToggleSteps: () => void;
  onCopy: (text: string, label: string) => Promise<void>;
  onNavigateMap: (query: string) => void;
}) {
  const net = item.network ? NETWORK_BADGE[item.network] : null;
  const hasGuide = Boolean((item.steps && item.steps.length > 0) || item.note);

  return (
    <li className="py-3.5 xl:border-b xl:border-hairline">
      <div className="flex items-start justify-between gap-3">
        <h3 className="min-w-0 text-headline">{item.title}</h3>
        <div className="flex shrink-0 items-center gap-2 pt-1 text-micro font-medium text-fg-muted">
          {item.badge && <span className="font-semibold text-fg">{item.badge}</span>}
          {net && (
            <span className="inline-flex items-center gap-1">
              <span className={`size-1.5 rounded-full ${net.dot}`} aria-hidden="true" />
              {net.label}
            </span>
          )}
        </div>
      </div>
      <p className="mt-0.5 text-callout text-fg-muted">{item.subtitle}</p>
      <p className="mt-1 text-caption text-fg-subtle">{item.detail}</p>

      {/* 直达操作：入口是文字链接，其余是安静的小按钮 */}
      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        {item.url && (
          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-8 items-center gap-1 pr-2 text-callout font-semibold text-accent transition-opacity hover:opacity-80"
          >
            {item.urlLabel ?? '打开入口'}
            <ExternalLinkIcon size={13} />
          </a>
        )}

        {item.wechat && (
          <button
            type="button"
            onClick={() => void onCopy(item.wechat!.copyText, WECHAT_PREFIX[item.wechat!.type].replace('复制', ''))}
            className={ACTION}
          >
            <CopyIcon size={13} />
            {WECHAT_PREFIX[item.wechat.type]}：{item.wechat.copyText}
          </button>
        )}

        {item.phone && (
          <>
            <a href={`tel:${item.phone}`} className={`${ACTION} num`}>
              <PhoneIcon size={13} />
              {item.phone}
            </a>
            <button type="button" onClick={() => void onCopy(item.phone!, '电话')} className={`${ACTION} text-fg-muted`}>
              <CopyIcon size={13} />
              复制电话
            </button>
          </>
        )}

        {item.extraLinks?.map((extra) => (
          <a key={extra.url} href={extra.url} target="_blank" rel="noopener noreferrer" className={`${ACTION} text-fg-muted`}>
            <ExternalLinkIcon size={12} />
            {extra.label}
          </a>
        ))}

        {item.mapQuery && (
          <button type="button" onClick={() => onNavigateMap(item.mapQuery!)} className={ACTION}>
            <NavigationIcon size={13} />
            3D 导航
          </button>
        )}
      </div>

      {/* 可展开的分步实操教程 */}
      {hasGuide && (
        <div className="mt-2">
          <button
            type="button"
            onClick={onToggleSteps}
            aria-expanded={expanded}
            className="inline-flex h-8 items-center gap-1 text-caption font-medium text-fg-muted transition-colors hover:text-fg"
          >
            <ChevronRightIcon size={14} className={`transition-transform duration-200 ${expanded ? 'rotate-90' : ''}`} />
            <span className="num">
              {expanded ? '收起获取教程' : `查看获取教程${item.steps?.length ? `（${item.steps.length} 步）` : ''}`}
            </span>
          </button>

          {expanded && (
            <div className="mt-1 space-y-2 rounded-2xl bg-group p-3.5">
              {item.steps && item.steps.length > 0 && (
                <ol className="space-y-2">
                  {item.steps.map((step, i) => (
                    <li key={i} className="flex items-start gap-2.5 text-caption text-fg">
                      <span className="num w-4 shrink-0 pt-px text-right text-caption font-semibold text-fg-subtle">{i + 1}</span>
                      <span className="min-w-0 flex-1">{step}</span>
                    </li>
                  ))}
                </ol>
              )}
              {item.note && (
                <p className="flex gap-2 border-t border-hairline pt-2 text-caption text-fg-muted">
                  <span className="mt-[7px] size-1.5 shrink-0 rounded-full bg-amber-500" aria-hidden="true" />
                  <span>提示：{item.note}</span>
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </li>
  );
}
