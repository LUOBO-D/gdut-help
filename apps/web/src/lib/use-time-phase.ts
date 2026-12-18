import { useEffect, useState } from 'react';

/** 读 <html data-time>（由 RootLayout 的 useScene 写入）并跟着变；给底栏这类只关心昼夜的小组件用 */
export function useHtmlTimePhase(): string | undefined {
  const [phase, setPhase] = useState(() => document.documentElement.dataset.time);
  useEffect(() => {
    const el = document.documentElement;
    const observer = new MutationObserver(() => setPhase(el.dataset.time));
    observer.observe(el, { attributes: true, attributeFilter: ['data-time'] });
    return () => observer.disconnect();
  }, []);
  return phase;
}
