import { DEFAULT_CREDIT_PLAN } from '@gduthelp/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import {
  connectGdutAuth,
  disconnectGdutAuth,
  syncAllFromGdut,
  useGdutAuthStore,
} from '../../lib/gdut-auth';
import { isNative } from '../../lib/platform';
import { useCreditPlan } from '../../lib/queries';
import { formatRelativeSyncTime } from '../../lib/scores-sync';
import { toast } from '../../lib/toast-store';
import { SettingsRow, StatusDot, ToggleRow } from './settings-ui';

/**
 * 「我的 → 广工统一认证」：
 * 一次登录广工统一身份认证，全局复用于课表、考试、绩点、学分、体测、空教室与公选课目录；
 * 自动开启持久 Cookie 保护、CAS 静默无感续期与前台 15 分钟保活，最大程度减少重复认证。
 * 渲染成「校园与学业」列表里的几行。
 */
export function GdutAuthCard() {
  const qc = useQueryClient();
  const creditPlan = useCreditPlan().data ?? DEFAULT_CREDIT_PLAN;
  const { status, lastVerifiedAt, lastSyncAllAt, autoClearAfterSync, setAutoClearAfterSync } = useGdutAuthStore();
  const [connecting, setConnecting] = useState(false);
  const [syncingAll, setSyncingAll] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);

  const handleConnect = async () => {
    if (!isNative) {
      toast.info('请在安卓 App 内完成广工统一认证（本机直连学校，不上传密码）');
      return;
    }
    setConnecting(true);
    try {
      toast.info('登录时建议勾选学校页面的「免登录 / 记住登录」，可长时间免重复认证');
      const ok = await connectGdutAuth();
      if (ok) {
        toast.success('广工统一认证已连接，全应用教务功能均可直接复用');
      } else {
        toast.info('已取消广工统一认证');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '打开统一认证页失败');
    } finally {
      setConnecting(false);
    }
  };

  const handleSyncAll = async () => {
    setSyncingAll(true);
    const res = await syncAllFromGdut(qc, creditPlan);
    setSyncingAll(false);
    if (res.ok) {
      toast.success(res.summary);
    } else if (!res.cancelled) {
      toast.error(res.summary);
    }
  };

  const handleDisconnect = async () => {
    setDisconnecting(true);
    await disconnectGdutAuth();
    setDisconnecting(false);
    toast.success('已清除本机保存的广工统一认证会话');
  };

  const statusText =
    status === 'connected'
      ? autoClearAfterSync
        ? '已连接 · 用完即焚'
        : '已连接 · 持久保活'
      : status === 'expired'
        ? '会话需续期'
        : autoClearAfterSync
          ? '用完即焚 · 每次清除'
          : '未连接';
  const tone = status === 'connected' ? 'ok' : status === 'expired' ? 'warn' : 'off';
  const times = [
    lastVerifiedAt ? `会话校验 ${formatRelativeSyncTime(lastVerifiedAt)}` : null,
    lastSyncAllAt ? `全量同步 ${formatRelativeSyncTime(lastSyncAllAt)}` : null,
  ].filter(Boolean);

  const summaryRow = (
    <SettingsRow
      title="广工统一认证"
      description={
        <>
          本机直连教务同步课表、考试、绩点、学分与空教室；密码和学校 Cookie 不上传
          {times.length > 0 && <span className="num mt-0.5 block text-fg-subtle">{times.join(' · ')}</span>}
          {!isNative && (
            <span className="mt-0.5 block text-fg-subtle">网页端受跨域限制，请在安卓 App 里同步；网页各模块仍可粘贴 / 表格导入</span>
          )}
        </>
      }
      control={
        <span className="inline-flex shrink-0 items-center gap-1.5 self-start pt-0.5 text-caption text-fg-muted">
          <StatusDot tone={tone} />
          {isNative ? statusText : status === 'connected' || status === 'expired' ? statusText : '仅 App'}
        </span>
      }
    />
  );

  if (!isNative) return summaryRow;

  return (
    <>
      {summaryRow}
      <SettingsRow
        title={status === 'connected' ? '重新认证 / 续期' : '连接广工认证'}
        description="建议勾选学校页面的「免登录 / 记住登录」"
        value={status === 'connected' ? '续期' : '连接'}
        action
        loading={connecting}
        onClick={() => void handleConnect()}
      />
      <SettingsRow
        title="一键同步全部学业数据"
        description="课表、考试、绩点、学分、体测一次拉齐"
        value="同步"
        action
        loading={syncingAll}
        onClick={() => void handleSyncAll()}
      />
      <ToggleRow
        title="同步后清除教务会话"
        description={
          autoClearAfterSync
            ? '用完即焚：全量同步完立刻清空本机学校 Cookie，适合公用设备'
            : '持久保活：保留 14 天会话并 CAS 静默续期；退出账号或「清除本地 Cookie」随时清空'
        }
        checked={autoClearAfterSync}
        onChange={(checked) => {
          setAutoClearAfterSync(checked);
          if (checked) {
            void disconnectGdutAuth({ keepSyncMeta: true });
            toast.success('已开启用完即焚，并清空当前本机教务 Cookie');
          } else {
            toast.info('已切换为持久会话模式，下次认证后自动保活');
          }
        }}
      />
      <SettingsRow title="清除本地 Cookie" danger noChevron loading={disconnecting} onClick={() => void handleDisconnect()} />
    </>
  );
}
