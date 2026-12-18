import { CAMPUSES } from '@gduthelp/shared';
import { useAuth } from '../../lib/auth-store';
import { OptionGroup, RowBlock, SettingsRow } from './settings-ui';
import { useUpdateProfile } from './useUpdateProfile';

/** 校区：决定天气查询地点和课表节次时间。只有一个校区时就是一行当前值 */
export function CampusPicker() {
  const campusId = useAuth((s) => s.user?.campusId);
  const update = useUpdateProfile();
  const description = update.isError ? <span className="text-danger">保存失败，请稍后再试</span> : '决定天气地点和课表的节次时间';

  if (CAMPUSES.length === 1) {
    const only = CAMPUSES[0]!;
    return (
      <SettingsRow
        title="校区"
        description={description}
        value={campusId === only.id ? only.name : `设为${only.name}`}
        action={campusId !== only.id}
        onClick={campusId === only.id ? undefined : () => update.mutate({ campusId: only.id })}
      />
    );
  }

  return (
    <RowBlock title="校区" description={description}>
      <OptionGroup
        label="我的校区"
        layoutId="me-campus"
        value={campusId ?? null}
        options={CAMPUSES.map((c) => ({ value: c.id, label: c.name }))}
        onChange={(id) => update.mutate({ campusId: id })}
      />
    </RowBlock>
  );
}
