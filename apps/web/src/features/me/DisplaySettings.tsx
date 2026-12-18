import { useState } from 'react';
import { QUALITY_LABEL, type QualityPreference } from '../../three/quality';
import { useEffectiveQuality, useQualityStore } from '../../three/quality-store';
import { enableGyro, GYRO_ERRORS } from '../../three/use-parallax-input';
import { OptionGroup, RowBlock, ToggleRow } from './settings-ui';

const OPTIONS: { value: QualityPreference; label: string }[] = [
  { value: 'auto', label: '自动' },
  { value: 'high', label: '高' },
  { value: 'medium', label: '中' },
  { value: 'low', label: '低' },
];

/** 显示：画质、陀螺仪视差、帧率（放在「显示」分区的细线列表里） */
export function DisplaySettings() {
  const s = useQualityStore();
  const quality = useEffectiveQuality();
  const [gyroError, setGyroError] = useState<string | null>(null);
  const [gyroChecking, setGyroChecking] = useState(false);

  const toggleGyro = async (on: boolean) => {
    setGyroError(null);
    if (!on) return s.setGyro(false);
    // iOS 只允许在点击事件里申请权限，所以在这里而不是页面加载时申请
    setGyroChecking(true);
    const result = await enableGyro();
    setGyroChecking(false);
    if (result === 'ok') s.setGyro(true);
    else setGyroError(GYRO_ERRORS[result]);
  };

  return (
    <>
      <RowBlock
        title="画质"
        description={
          <>
            当前 {quality ? QUALITY_LABEL[quality] : '检测中'}
            {s.preference === 'auto' && s.gpu && ` · ${s.gpu}`}
            {s.preference === 'auto' && s.cap && (
              <>
                {' · '}帧率不足已降为{QUALITY_LABEL[s.cap]}{' '}
                <button type="button" className="font-medium text-accent" onClick={s.redetect}>
                  重新检测
                </button>
              </>
            )}
          </>
        }
      >
        <OptionGroup label="画质" layoutId="quality-active" value={s.preference} options={OPTIONS} onChange={s.setPreference} />
        <p className="mt-2 text-caption text-fg-subtle">高：完整 3D 天空 · 中：减少粒子和模糊 · 低：不显示 3D、玻璃不模糊，最省电</p>
      </RowBlock>
      <ToggleRow
        title="陀螺仪视差"
        description={
          gyroChecking ? '正在检测陀螺仪…' : gyroError ? <span className="text-danger">{gyroError}</span> : '倾斜手机时天空跟着动（需要 HTTPS）'
        }
        checked={s.gyro}
        onChange={(v) => void toggleGyro(v)}
      />
      <ToggleRow title="显示帧率" description="右下角显示实时帧率，检查是否流畅" checked={s.showFps} onChange={s.setShowFps} />
    </>
  );
}
