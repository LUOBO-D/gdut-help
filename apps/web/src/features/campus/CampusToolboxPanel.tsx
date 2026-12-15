import {
  GDUT_CAMPUS_SERVICES,
  type CampusNetworkScope,
  type CampusServiceCategory,
  type CampusServiceLink,
  type CampusWechatEntry,
} from '@gduthelp/shared';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { GlassCard } from '../../components/GlassCard';
import {
  ChevronRightIcon,
  CopyIcon,
  ExternalLinkIcon,
  NavigationIcon,
  PhoneIcon,
  SearchIcon,
  XIcon,
} from '../../components/icons';
import { toast } from '../../lib/toast-store';

type CategoryFilter = 'all' | CampusServiceCategory;

const CATEGORY_META: { id: CampusServiceCategory; title: string; short: string }[] = [
  { id: 'benefits', title: '正版软件与广工学生福利', short: '福利正版' },
  { id: 'academic', title: '论文文献、图书与学习直达', short: '论文学习' },
  { id: 'life', title: '校园生活、缴费报修与黄页', short: '生活报修' },
  { id: 'transit', title: '地铁公交与跨校区出行', short: '出行换乘' },
];

const NETWORK_BADGE: Record<CampusNetworkScope, { label: string; className: string }> = {
  public: { label: '公网直达', className: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300' },
  campus: { label: '仅校园网', className: 'bg-amber-500/16 text-amber-700 dark:text-amber-300' },
  vpn: { label: '校外接入', className: 'bg-sky-500/15 text-sky-600 dark:text-sky-300' },
};

const WECHAT_PREFIX: Record<CampusWechatEntry['type'], string> = {
  official: '复制公众号',
  miniprogram: '复制小程序',
  wecom: '复制企微名',
};

/**
 * 广工实用百宝箱：
 * 收录广工正版软件、学生邮箱与开发者教育福利、CARSI 免 VPN 下论文、电精灵/校园卡/企业微信等高频刚需，
 * 每项均配备直达入口或一键复制公众号 + 可展开分步获取教程，告别泛泛的部门通告栏。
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

  return (
    <div className="space-y-4">
      {/* 快捷搜索 + 分类筛选 */}
      <div className="space-y-2.5">
        <div className="glass-thin flex items-center gap-2 rounded-2xl px-3.5 py-2.5">
          <SearchIcon size={16} className="shrink-0 text-fg-muted" />
          <input
            type="search"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="搜学生邮箱、WPS、GitHub、知网、二课、电精灵、医保…"
            className="w-full bg-transparent text-sm outline-none placeholder:text-fg-muted/75"
          />
          {keyword && (
            <button
              type="button"
              onClick={() => setKeyword('')}
              aria-label="清空搜索"
              className="text-fg-muted hover:text-fg"
            >
              <XIcon size={15} />
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setCategory('all')}
            className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
              category === 'all' ? 'bg-accent text-accent-fg' : 'glass-thin text-fg-muted hover:text-fg'
            }`}
          >
            全部 ({GDUT_CAMPUS_SERVICES.length})
          </button>
          {CATEGORY_META.map((meta) => (
            <button
              key={meta.id}
              type="button"
              onClick={() => setCategory(meta.id)}
              className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                category === meta.id ? 'bg-accent text-accent-fg' : 'glass-thin text-fg-muted hover:text-fg'
              }`}
            >
              {meta.short}
            </button>
          ))}
        </div>
      </div>

      {sections.length === 0 ? (
        <GlassCard className="p-6 text-center text-sm text-fg-muted">
          没有找到匹配「{keyword.trim()}」的校园服务，试试搜「邮箱」「知网」「电精灵」或「WPS」
        </GlassCard>
      ) : (
        <div className="space-y-5">
          {sections.map((section) => (
            <section key={section.id} className="space-y-2.5">
              <h2 className="px-1 text-xs font-semibold tracking-wide text-fg-muted">{section.title}</h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {section.items.map((item) => (
                  <ServiceCard
                    key={item.id}
                    item={item}
                    expanded={Boolean(expandedIds[item.id]) || Boolean(trimmed && item.steps?.length)}
                    onToggleSteps={() => toggleExpanded(item.id)}
                    onCopy={copyText}
                    onNavigateMap={(q) => void navigate(`/map?q=${encodeURIComponent(q)}`)}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

function ServiceCard({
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
    <GlassCard className="flex flex-col justify-between gap-3 p-4">
      <div className="space-y-2">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-[15px] font-semibold leading-snug">{item.title}</h3>
          <div className="flex shrink-0 flex-wrap justify-end gap-1">
            {net && (
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${net.className}`}>
                {net.label}
              </span>
            )}
            {item.badge && (
              <span className="rounded-full bg-accent/15 px-2 py-0.5 text-[10px] font-semibold text-accent">
                {item.badge}
              </span>
            )}
          </div>
        </div>

        <p className="text-xs font-medium text-fg-muted">{item.subtitle}</p>
        <p className="text-xs leading-relaxed text-fg-muted/90">{item.detail}</p>

        {/* 可展开的分步实操教程 */}
        {hasGuide && (
          <div className="pt-0.5">
            <button
              type="button"
              onClick={onToggleSteps}
              aria-expanded={expanded}
              className="inline-flex items-center gap-1 text-xs font-semibold text-accent transition-opacity hover:opacity-80"
            >
              <ChevronRightIcon
                size={13}
                className={`transition-transform duration-200 ${expanded ? 'rotate-90' : ''}`}
              />
              <span>
                {expanded ? '收起获取教程' : `查看获取教程${item.steps?.length ? `（${item.steps.length} 步）` : ''}`}
              </span>
            </button>

            {expanded && (
              <div className="surface-subtle mt-2 space-y-2 rounded-2xl p-3 text-xs">
                {item.steps && item.steps.length > 0 && (
                  <ol className="space-y-1.5">
                    {item.steps.map((step, i) => (
                      <li key={i} className="flex items-start gap-2 leading-relaxed text-fg/90">
                        <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full bg-accent/18 font-num text-[10px] font-bold text-accent tabular-nums">
                          {i + 1}
                        </span>
                        <span className="min-w-0 flex-1">{step}</span>
                      </li>
                    ))}
                  </ol>
                )}
                {item.note && (
                  <p className="rounded-xl bg-amber-500/12 px-2.5 py-1.5 text-[11px] leading-relaxed text-amber-700 dark:text-amber-300">
                    提示：{item.note}
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 直达按钮区 */}
      <div className="flex flex-wrap items-center gap-1.5 pt-1">
        {item.url && (
          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-full bg-accent px-3 py-1.5 text-xs font-semibold text-accent-fg transition-opacity hover:opacity-90"
          >
            <ExternalLinkIcon size={12} />
            {item.urlLabel ?? '打开入口'}
          </a>
        )}

        {item.wechat && (
          <button
            type="button"
            onClick={() => void onCopy(item.wechat!.copyText, WECHAT_PREFIX[item.wechat!.type].replace('复制', ''))}
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold transition-opacity hover:opacity-85 ${
              item.url ? 'bg-accent/15 text-accent' : 'bg-accent text-accent-fg'
            }`}
          >
            <CopyIcon size={12} />
            {WECHAT_PREFIX[item.wechat.type]}：{item.wechat.copyText}
          </button>
        )}

        {item.phone && (
          <>
            <a
              href={`tel:${item.phone}`}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-num text-xs font-semibold tabular-nums transition-opacity hover:opacity-90 ${
                item.url || item.wechat ? 'bg-accent/15 text-accent' : 'bg-accent text-accent-fg'
              }`}
            >
              <PhoneIcon size={12} />
              {item.phone}
            </a>
            <button
              type="button"
              onClick={() => void onCopy(item.phone!, '电话')}
              className="surface-subtle surface-subtle-hover inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs text-fg-muted"
            >
              <CopyIcon size={12} />
              复制电话
            </button>
          </>
        )}

        {item.extraLinks?.map((extra) => (
          <a
            key={extra.url}
            href={extra.url}
            target="_blank"
            rel="noopener noreferrer"
            className="surface-subtle surface-subtle-hover inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-medium text-fg-muted hover:text-fg"
          >
            <ExternalLinkIcon size={11} />
            {extra.label}
          </a>
        ))}

        {item.mapQuery && (
          <button
            type="button"
            onClick={() => onNavigateMap(item.mapQuery!)}
            className="surface-subtle surface-subtle-hover inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-medium text-accent"
          >
            <NavigationIcon size={12} />
            3D 导航
          </button>
        )}
      </div>
    </GlassCard>
  );
}
