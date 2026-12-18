import type { GameId } from '@gduthelp/shared/games';
import type { SVGProps } from 'react';

/** 小游戏用的线条图标：与 components/icons.tsx 同一规格（24 网格、1.8 线宽、圆头） */
type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function Icon({ size = 24, children, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      {children}
    </svg>
  );
}

/** 合个大瓜：一个带条纹的大西瓜 */
export const MergeIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="12" cy="13" r="8" />
    <path d="M12 5c-2.6 2.6-2.6 13.4 0 16M12 5c2.6 2.6 2.6 13.4 0 16M6.2 7.6c-1.6 3.4-1.6 7.4 0 10.8M17.8 7.6c1.6 3.4 1.6 7.4 0 10.8" />
    <path d="M12 5c.3-1.3 1.2-2 2.4-2.2" />
  </Icon>
);

/** 扫雷：一颗带引信的雷 */
export const MineIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="10.5" cy="14" r="6.5" />
    <path d="m15.2 9.3 1.9-1.9" />
    <path d="M19 3v1.6M21.2 5.3h-1.6M20.6 3.6l-1 1" />
    <path d="M7.6 12.4a3.2 3.2 0 0 1 2.2-1.9" />
  </Icon>
);

/** 2048：小砖并成大砖 */
export const G2048Icon = (p: IconProps) => (
  <Icon {...p}>
    <rect x="3" y="12.5" width="8.5" height="8.5" rx="2" />
    <rect x="9.5" y="3" width="11.5" height="11.5" rx="2.6" />
  </Icon>
);

/** 舒尔特方格：靶心 */
export const SchulteIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="5" />
    <circle cx="12" cy="12" r="1.2" fill="currentColor" />
  </Icon>
);

/** 数独：九宫格 */
export const SudokuIcon = (p: IconProps) => (
  <Icon {...p}>
    <rect x="3" y="3" width="18" height="18" rx="3.5" />
    <path d="M9 3v18M15 3v18M3 9h18M3 15h18" />
  </Icon>
);

/** 按游戏挑图标（每日挑战用同款游戏的图标） */
export function GameIcon({ game, ...p }: IconProps & { game: GameId }) {
  switch (game) {
    case 'merge':
      return <MergeIcon {...p} />;
    case 'mines':
    case 'mines-daily':
      return <MineIcon {...p} />;
    case '2048':
      return <G2048Icon {...p} />;
    case 'schulte':
      return <SchulteIcon {...p} />;
    default:
      return <SudokuIcon {...p} />;
  }
}

/** 插旗 */
export const FlagIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M6 21V3.5" />
    <path d="M6 4h11.5l-2.6 4.2 2.6 4.3H6" />
  </Icon>
);

/** 踩到的雷 */
export const BurstIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="m12 2.8 1.9 4.6 4.6-2.2-1.8 4.7 4.5 2.1-4.6 1.7 1.9 4.8-4.7-2.2L12 21.2l-1.8-4.9-4.7 2.2 1.9-4.8L2.8 12l4.5-2.1-1.8-4.7 4.6 2.2Z" />
  </Icon>
);

/** 笔记 */
export const PencilIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="m4 20 1.1-4.3L16 4.8l3.2 3.2L8.3 18.9Z" />
    <path d="m13.8 7 3.2 3.2" />
  </Icon>
);

/** 擦除（退格） */
export const EraseIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M9 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6-7Z" />
    <path d="m12 9.5 5 5M17 9.5l-5 5" />
  </Icon>
);

/** 连续天数 */
export const FlameIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 21c-3.9 0-7-2.8-7-6.6 0-3 1.9-5 3.5-6.4.2 1.9 1.2 3 2.4 3.4C11 8 12.2 5 14.6 3c.3 3.1 4.4 5.6 4.4 10.6 0 4.3-3 7.4-7 7.4Z" />
  </Icon>
);
