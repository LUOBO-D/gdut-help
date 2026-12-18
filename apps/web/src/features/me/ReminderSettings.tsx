import { CLASS_REMIND_OPTIONS, type DeliveryResult } from '@gduthelp/shared';
import { useMutation } from '@tanstack/react-query';
import { lazy, Suspense, useEffect, useState } from 'react';
import { ROW_LIST, Section } from '../../components/ContentSheet';
import { api, ApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth-store';
import { isNative } from '../../lib/platform';
import { disablePush, enablePush, PUSH_STATE_TEXT, pushState, type PushState } from '../../lib/push';
import { toast } from '../../lib/toast-store';
import { Footnote, OptionGroup, RowBlock, SettingsRow, ToggleRow } from './settings-ui';
import { useUpdateProfile } from './useUpdateProfile';

// 只有 App 里才加载，网页端不下载本地通知插件
const NativeNotifySettings = lazy(() => import('./NativeNotifySettings').then((m) => ({ default: m.NativeNotifySettings })));

function describe(r: DeliveryResult): string {
  const push = r.push.sent ? `浏览器推送已发出 ${r.push.sent} 条` : r.push.failed ? '浏览器推送发送失败' : '没有开启浏览器推送的设备';
  const email = r.email === 'sent' ? '邮件已发送' : r.email === 'failed' ? '邮件发送失败' : '邮件提醒已关闭';
  return `站内通知已写入；${push}；${email}。`;
}

/** 提醒与通知：一个分区，推送 / 邮件 / 饭点 / 课前提醒 / 测试 */
export function ReminderSettings() {
  const remindByEmail = useAuth((s) => s.user?.remindByEmail ?? true);
  const remindMeal = useAuth((s) => s.user?.remindMeal ?? false);
  const classRemindMinutes = useAuth((s) => s.user?.classRemindMinutes ?? 0);
  const email = useAuth((s) => s.user?.email);
  const update = useUpdateProfile();
  const [push, setPush] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // App 里不用浏览器推送（安卓 WebView 不支持），改用手机本地通知
    if (!isNative) void pushState().then(setPush);
  }, []);

  const test = useMutation({ mutationFn: () => api<DeliveryResult>('/notifications/test', { method: 'POST' }) });

  const togglePush = async (on: boolean) => {
    setBusy(true);
    try {
      setPush(on ? await enablePush() : await disablePush());
    } catch {
      setPush(await pushState());
    } finally {
      setBusy(false);
    }
  };
  const canToggle = push === 'enabled' || push === 'disabled';

  const setClassRemind = (mins: number) => {
    if (mins === classRemindMinutes) return;
    update.mutate(
      { classRemindMinutes: mins },
      {
        onSuccess: () => toast.success(mins ? `已开启课前 ${mins} 分钟提醒` : '已关闭课前提醒'),
      },
    );
  };

  return (
    <Section title="提醒与通知">
      <ul className={ROW_LIST}>
        {isNative ? (
          <Suspense fallback={<li className="py-3 text-callout text-fg-muted">检测中…</li>}>
            <NativeNotifySettings />
          </Suspense>
        ) : (
          <ToggleRow
            title="浏览器推送"
            description={busy ? '处理中…' : push ? PUSH_STATE_TEXT[push] : '检测中…'}
            checked={push === 'enabled'}
            onChange={(v) => canToggle && !busy && void togglePush(v)}
          />
        )}
        <ToggleRow
          title="邮件提醒"
          description={
            <>
              发到 <span className="num">{email}</span>
              <span className="block">
                {isNative ? 'App 已用手机本地通知提醒，邮件是额外一份，可以关掉' : '安卓上浏览器推送常收不到，建议开着'}
              </span>
            </>
          }
          checked={remindByEmail}
          onChange={(v) => update.mutate({ remindByEmail: v })}
        />
        <ToggleRow
          title="饭点推荐"
          description={
            <>
              午饭 <span className="num">11:30</span>、晚饭 <span className="num">17:20</span> 前推一条，结合天气和课表
            </>
          }
          checked={remindMeal}
          onChange={(v) => update.mutate({ remindMeal: v })}
        />
        <RowBlock
          title="课前提醒"
          description={isNative ? '提前写进手机本地通知，断网也能提醒教室和节次' : '上课前用站内通知 / 浏览器推送 / 邮件提醒教室与节次'}
        >
          <OptionGroup
            label="课前自动提醒"
            layoutId="me-class-remind"
            value={classRemindMinutes}
            options={CLASS_REMIND_OPTIONS.map((mins) => ({
              value: mins as number,
              label: mins === 0 ? '关闭' : <span className="num">提前 {mins} 分</span>,
            }))}
            onChange={setClassRemind}
          />
        </RowBlock>
        <SettingsRow
          title="发一条测试提醒"
          description={
            test.error ? (
              <span className="text-danger">{test.error instanceof ApiError ? test.error.message : '发送失败'}</span>
            ) : test.data ? (
              describe(test.data)
            ) : (
              '检查站内通知、推送和邮件是否都能收到'
            )
          }
          value="发送"
          action
          loading={test.isPending}
          onClick={() => test.mutate()}
        />
      </ul>
      <Footnote>待办和课前提醒到点时，会写入站内通知，并同步到手机本地通知或推送渠道。</Footnote>
    </Section>
  );
}
