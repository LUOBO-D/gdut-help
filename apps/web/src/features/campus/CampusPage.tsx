import { findCampus } from '@gduthelp/shared';
import { useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { ContentSheet } from '../../components/ContentSheet';
import { MapIcon, NavigationIcon, SearchIcon } from '../../components/icons';
import { HeaderButton, PageHeader } from '../../components/PageHeader';
import { TextTabs } from '../../components/TextTabs';
import { useAuth } from '../../lib/auth-store';
import { GamesPanel } from '../games/GamesPanel';
import { CampusToolboxPanel } from './CampusToolboxPanel';
import { EmptyClassroomPanel } from './EmptyClassroomPanel';

type CampusTab = 'rooms' | 'toolbox' | 'games';

const TABS = [
  { id: 'rooms', label: '空教室' },
  { id: 'toolbox', label: '百宝箱' },
  { id: 'games', label: '小游戏' },
] as const;

const QUICK_MAP_CHIPS = ['图书馆', '一饭', '二饭', '教3', '大教室', '校医院'] as const;

function parseCampusTab(raw: string | null): CampusTab | null {
  if (raw === 'rooms' || raw === 'toolbox' || raw === 'games') return raw;
  return null;
}

/**
 * 校园：天空上写页头、3D 地图搜索和常去地点、三个分页；
 * 分页内容（空教室 / 百宝箱 / 小游戏）放进一张内容页。
 */
export function CampusPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [localTab, setLocalTab] = useState<CampusTab>('rooms');
  const [mapQuery, setMapQuery] = useState('');
  const campusName = findCampus(useAuth((s) => s.user)?.campusId)?.name;

  const activeTab: CampusTab = parseCampusTab(searchParams.get('tab')) ?? localTab;

  const switchTab = (next: CampusTab) => {
    setLocalTab(next);
    if (searchParams.has('tab')) {
      const sp = new URLSearchParams(searchParams);
      sp.delete('tab');
      setSearchParams(sp, { replace: true });
    }
  };

  const handleMapSearch = (e: FormEvent) => {
    e.preventDefault();
    const q = mapQuery.trim();
    if (q) {
      void navigate(`/map?q=${encodeURIComponent(q)}`);
    } else {
      void navigate('/map');
    }
  };

  return (
    <div>
      {/* 不写副标题：下面的搜索框自己就说明了「搜个地方、进 3D 地图导航」，天空上少一行，内容页更靠上 */}
      <PageHeader
        eyebrow={campusName ?? '广东工业大学'}
        title="校园"
        action={
          <HeaderButton label="进入 3D 校园地图" to="/map">
            <MapIcon size={22} />
          </HeaderButton>
        }
      />

      {/* 3D 地图：搜一个地方直接导航，或点常去的地点 */}
      <form onSubmit={handleMapSearch} className="mt-4 flex h-12 items-center gap-2 rounded-2xl bg-group pl-3.5 pr-1.5 xl:max-w-xl">
        <SearchIcon size={17} className="shrink-0 text-fg-muted" />
        <input
          type="search"
          value={mapQuery}
          onChange={(e) => setMapQuery(e.target.value)}
          placeholder="去哪？教3-305、二饭、图书馆…"
          aria-label="在 3D 校园地图里搜地点"
          className="min-w-0 flex-1 bg-transparent text-body outline-none placeholder:text-fg-subtle"
        />
        <button
          type="submit"
          className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl px-2.5 text-callout font-semibold text-accent transition-colors hover:bg-group"
        >
          <NavigationIcon size={15} />
          导航
        </button>
      </form>
      <div className="no-scrollbar -mx-4 mt-2.5 flex items-center gap-1.5 overflow-x-auto px-4 xl:mx-0 xl:px-0">
        <span className="shrink-0 pr-1 text-caption text-fg-muted">常去</span>
        {QUICK_MAP_CHIPS.map((place) => (
          <button
            key={place}
            type="button"
            onClick={() => void navigate(`/map?q=${encodeURIComponent(place)}`)}
            className="h-8 shrink-0 rounded-full bg-group px-3 text-caption font-medium text-fg transition-colors hover:bg-[var(--group-bg-hover)]"
          >
            {place}
          </button>
        ))}
      </div>

      <TextTabs items={TABS} value={activeTab} onChange={switchTab} layoutId="campus-tab" label="校园服务" className="mt-4" />

      <ContentSheet className="mt-4">
        {activeTab === 'rooms' && <EmptyClassroomPanel />}
        {activeTab === 'toolbox' && <CampusToolboxPanel />}
        {activeTab === 'games' && <GamesPanel />}
      </ContentSheet>
    </div>
  );
}
