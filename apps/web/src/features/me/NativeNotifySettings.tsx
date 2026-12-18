import { LocalNotifications } from '@capacitor/local-notifications';
import type { Todo } from '@gduthelp/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { CHANNEL_ID, syncLocalReminders, TEST_NOTIFICATION_ID } from '../../lib/local-reminders';
import { keys } from '../../lib/queries';
import { SettingsRow, StatusDot } from './settings-ui';

interface Status {
  /** 通知权限（安卓 13 起需要单独授权） */
  display: string;
  /** 「闹钟和提醒」权限（安卓 12 起，没有它提醒可能延后几分钟到十几分钟） */
  exact: string;
  /** 已经写进手机、等待触发的提醒数量 */
  pending: number;
}

async function readStatus(): Promise<Status> {
  const [{ display }, { exact_alarm }, { notifications }] = await Promise.all([
    LocalNotifications.checkPermissions(),
    LocalNotifications.checkExactNotificationSetting(),
    LocalNotifications.getPending(),
  ]);
  return { display, exact: exact_alarm, pending: notifications.length };
}

/** App 里的提醒设置：检查通知和准点权限，引导去系统设置打开（几行细线行，放在「提醒与通知」列表里） */
export function NativeNotifySettings() {
  const qc = useQueryClient();
  const [status, setStatus] = useState<Status | null>(null);
  const [testAt, setTestAt] = useState<Date | null>(null);

  const refresh = useCallback(async () => setStatus(await readStatus()), []);
  useEffect(() => {
    void readStatus().then(setStatus);
    // 从系统设置返回 App 时重新检查
    const onVisible = () => document.visibilityState === 'visible' && void readStatus().then(setStatus);
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  const resync = async () => {
    const todos = qc.getQueryData<Todo[]>(keys.todos);
    if (todos) await syncLocalReminders(todos);
    await refresh();
  };

  const requestDisplay = async () => {
    await LocalNotifications.requestPermissions();
    await resync();
  };

  const openExact = async () => {
    await LocalNotifications.changeExactNotificationSetting();
    await refresh();
  };

  /** 一分钟后弹一条测试通知。可以锁屏、划掉 App 后台来验证 */
  const test = async () => {
    const at = new Date(Date.now() + 60_000);
    // 上一条测试通知还留在通知栏里时，同 id 的新通知只会替换它，不会再响铃，所以先清掉
    const { notifications: delivered } = await LocalNotifications.getDeliveredNotifications();
    const old = delivered.filter((n) => n.id === TEST_NOTIFICATION_ID);
    if (old.length) await LocalNotifications.removeDeliveredNotifications({ notifications: old });
    await LocalNotifications.schedule({
      notifications: [
        {
          id: TEST_NOTIFICATION_ID,
          title: '测试提醒',
          body: '能看到这条，说明手机本地提醒正常',
          channelId: CHANNEL_ID,
          smallIcon: 'ic_stat_notify',
          schedule: { at, allowWhileIdle: true },
          extra: { link: '/me' },
        },
      ],
    });
    setTestAt(at);
    await refresh();
  };

  if (!status) return <li className="py-3 text-callout text-fg-muted">检测中…</li>;
  const displayOk = status.display === 'granted';
  const exactOk = status.exact === 'granted';

  return (
    <>
      <SettingsRow
        title={
          <span className="inline-flex items-center gap-2">
            <StatusDot tone={displayOk ? 'ok' : 'warn'} />
            通知权限
          </span>
        }
        description={displayOk ? '已允许' : '未允许，提醒不会弹出'}
        value={displayOk ? undefined : '去允许'}
        action
        onClick={displayOk ? undefined : () => void requestDisplay()}
      />
      <SettingsRow
        title={
          <span className="inline-flex items-center gap-2">
            <StatusDot tone={exactOk ? 'ok' : 'warn'} />
            闹钟和提醒
          </span>
        }
        description={exactOk ? '已允许，提醒准点弹出' : '未允许，提醒可能延后几分钟'}
        value={exactOk ? undefined : '去设置'}
        action
        onClick={exactOk ? undefined : () => void openExact()}
      />
      <li className="py-3">
        <p className="text-body">
          已写入手机 <span className="num font-semibold">{status.pending}</span> 条
          <span className="text-caption text-fg-muted"> · 未来 7 天</span>
        </p>
        <p className="mt-0.5 text-caption text-fg-muted">
          提醒存在手机里，电脑关机、手机断网也会准时弹出。在电脑上新建的待办，要打开一次 App 才会写进手机。
        </p>
        <details className="group mt-2">
          <summary className="cursor-pointer list-none text-caption font-medium text-accent">一加 / OPPO 手机提醒不准？</summary>
          <p className="mt-1.5 text-caption text-fg-muted">
            设置 → 应用 → YouHelp → 耗电管理，选「允许后台行为」，并打开「自启动」，否则重启手机后提醒可能失效。
            通知 → 待办提醒里打开「横幅通知」「锁屏通知」「响铃」，否则提醒只会安静地出现在通知栏里。
          </p>
        </details>
      </li>
      <SettingsRow
        title="1 分钟后弹一条测试通知"
        description={
          testAt ? (
            <>
              已安排在 <span className="num">{testAt.toLocaleTimeString('zh-CN', { hour12: false })}</span> 弹出，可以先锁屏等待
            </>
          ) : (
            '可以锁屏、划掉后台来验证'
          )
        }
        value="发送"
        action
        disabled={!displayOk}
        onClick={() => void test()}
      />
    </>
  );
}
