import { dayOffset } from '@gduthelp/shared';
import { useReducedMotion } from 'motion/react';
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { Link, useLocation } from 'react-router';
import { isNavItemActive, TABS } from '../app/nav';
import { hapticLight } from '../lib/native-ux';
import { useTodos } from '../lib/queries';
import { useNow } from '../lib/use-now';
import { useHtmlTimePhase } from '../lib/use-time-phase';
import { MoonIcon } from './icons';

const NON_TEXT_INPUTS = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file', 'image']);

function isTextEntry(el: Element | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable || el.tagName === 'TEXTAREA') return true;
  return el instanceof HTMLInputElement && !NON_TEXT_INPUTS.has(el.type);
}

/**
 * 手机键盘弹出时为 true：正在输入，并且可视区域比平时矮了一截（键盘顶上来了）。
 * 键盘收起（可视区域恢复）后立刻变回 false，哪怕输入框还聚焦着。
 */
function useSoftKeyboardOpen(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!window.matchMedia?.('(pointer: coarse)').matches) return;
    const vv = window.visualViewport;
    const heightNow = () => vv?.height ?? window.innerHeight;
    let width = window.innerWidth;
    let full = heightNow();
    let timer = 0;
    const compute = () => {
      const h = heightNow();
      if (window.innerWidth !== width) {
        // 横竖屏切换：重新记一次「平时的高度」
        width = window.innerWidth;
        full = h;
      }
      full = Math.max(full, h);
      setOpen(isTextEntry(document.activeElement) && h < full - 120);
    };
    const later = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(compute, 80);
    };
    vv?.addEventListener('resize', compute);
    window.addEventListener('resize', compute);
    document.addEventListener('focusin', later);
    document.addEventListener('focusout', later);
    return () => {
      window.clearTimeout(timer);
      vv?.removeEventListener('resize', compute);
      window.removeEventListener('resize', compute);
      document.removeEventListener('focusin', later);
      document.removeEventListener('focusout', later);
    };
  }, []);
  return open;
}

const ARC_MS = 600;
const SLIDE_EASE = 'cubic-bezier(.45,.05,.25,1)';

/**
 * 手机端底栏：四个入口是同一片天的四个方向。
 * 选中标记是一颗小太阳（夜里是月亮），切换时沿弧线飞到新的一格，并照亮它下面那块玻璃；
 * 天空和页面同时朝同一个方向转（见 AppShell 与 three/Rig.tsx）。
 * 键盘弹出时整条收起；点当前这一格回到页面顶部。
 */
export function TabBar() {
  const { pathname } = useLocation();
  const { data: todos = [] } = useTodos();
  const now = useNow(60_000);
  const hasUrgentTodo = todos.some((t) => !t.completedAt && t.dueAt && dayOffset(new Date(t.dueAt), now) <= 0);
  const keyboardOpen = useSoftKeyboardOpen();
  const reduceMotion = useReducedMotion();
  const night = useHtmlTimePhase() === 'night';
  const activeIndex = TABS.findIndex((item) => isNavItemActive(item, pathname));
  const onMap = pathname.startsWith('/map');

  const listRef = useRef<HTMLUListElement>(null);
  const orbRef = useRef<HTMLSpanElement>(null);
  const orbDotRef = useRef<HTMLSpanElement>(null);
  const poolRef = useRef<HTMLSpanElement>(null);
  const lastX = useRef<number | null>(null);

  useLayoutEffect(() => {
    const list = listRef.current;
    const orb = orbRef.current;
    const dot = orbDotRef.current;
    const pool = poolRef.current;
    if (!list || !orb || !dot || !pool) return;

    const place = (animate: boolean) => {
      const li = activeIndex >= 0 ? (list.children[activeIndex] as HTMLElement | undefined) : undefined;
      if (!li) {
        orb.style.opacity = '0';
        pool.style.opacity = '0';
        lastX.current = null;
        return;
      }
      const x = li.offsetLeft + li.offsetWidth / 2;
      const from = lastX.current;
      const to = `translateX(${x}px)`;
      orb.style.opacity = '1';
      pool.style.opacity = '1';
      if (animate && from !== null && Math.abs(from - x) > 1 && !reduceMotion) {
        const slide = [{ transform: `translateX(${from}px)` }, { transform: to }];
        orb.animate(slide, { duration: ARC_MS, easing: SLIDE_EASE });
        pool.animate(slide, { duration: ARC_MS, easing: SLIDE_EASE });
        pool.firstElementChild?.animate([{ opacity: 1 }, { opacity: 0.15 }, { opacity: 1 }], { duration: ARC_MS });
        dot.animate(
          [
            { transform: 'translateY(0)', easing: 'cubic-bezier(.2,.6,.4,1)' },
            { transform: 'translateY(-22px)', easing: 'cubic-bezier(.6,0,.8,.4)' },
            { transform: 'translateY(0)' },
          ],
          { duration: ARC_MS },
        );
      }
      orb.style.transform = to;
      pool.style.transform = to;
      lastX.current = x;
    };

    place(true);
    const observer = new ResizeObserver(() => place(false));
    observer.observe(list);
    return () => observer.disconnect();
  }, [activeIndex, reduceMotion]);

  const onTab = (e: MouseEvent, isActive: boolean) => {
    if (isActive) {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
      return;
    }
    hapticLight();
  };

  return (
    <nav
      aria-label="主导航"
      aria-hidden={keyboardOpen || undefined}
      className={`fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(env(safe-area-inset-bottom),10px)] transition-[transform,opacity] duration-300 ease-out xl:hidden ${
        keyboardOpen ? 'pointer-events-none translate-y-[140%] opacity-0' : ''
      }`}
    >
      {/* 内容滑到底栏下面之前先淡出，不会被底栏硬生生切断（地图页不画，免得盖住地图） */}
      {!onMap && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 -top-7 bottom-0 -z-10"
          style={{ background: 'linear-gradient(to top, color-mix(in srgb, var(--sheet-solid) 92%, transparent) 45%, transparent)' }}
        />
      )}
      <div className="relative mx-auto max-w-md">
        {/* 小太阳在玻璃后面，只露出一点顶；其余透过磨砂发光 */}
        <span ref={orbRef} aria-hidden className="pointer-events-none absolute left-0 top-0 z-0 opacity-0">
          <span ref={orbDotRef} className="dock-orb absolute -left-2 -top-[7px] block size-4 rounded-full" />
        </span>

        <ul ref={listRef} className="dock-surface relative z-10 flex items-stretch rounded-[24px] p-1.5">
          {TABS.map((item, index) => {
            const { to, label, icon: Icon } = item;
            const isActive = index === activeIndex;
            const Glyph = index === 0 && night ? MoonIcon : Icon;
            return (
              <li key={to} className="min-w-0 flex-1">
                <Link
                  to={to}
                  aria-current={isActive ? 'page' : undefined}
                  onClick={(e) => onTab(e, isActive)}
                  className="relative flex h-[52px] flex-col items-center justify-center gap-[3px] rounded-[18px]"
                >
                  <span className={`relative transition-colors duration-300 ${isActive ? 'text-fg' : 'text-fg-muted'}`}>
                    <Glyph size={22} strokeWidth={isActive ? 2.2 : 1.8} />
                    {to === '/' && hasUrgentTodo && (
                      <span className="absolute -right-1 -top-0.5 size-2 rounded-full bg-danger ring-2 ring-[var(--dock-bg)]" />
                    )}
                  </span>
                  <span
                    className={`whitespace-nowrap text-micro transition-colors duration-300 ${
                      isActive ? 'font-semibold text-fg' : 'text-fg-muted'
                    }`}
                  >
                    {label}
                    {to === '/' && hasUrgentTodo && <span className="sr-only">，有今天截止或逾期的待办</span>}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>

        {/* 小太阳照亮的那块玻璃 */}
        <div aria-hidden className="pointer-events-none absolute inset-0 z-20 overflow-hidden rounded-[24px]">
          <span ref={poolRef} className="absolute left-0 top-0 opacity-0">
            <span className="dock-pool absolute -left-10 top-0 block h-12 w-20" />
          </span>
        </div>
      </div>
    </nav>
  );
}
