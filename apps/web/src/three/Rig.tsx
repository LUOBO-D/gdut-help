import { useFrame } from '@react-three/fiber';
import { skyInput } from './sky-input';

/** 镜头朝向的缓动状态：切换底栏入口时天空转过去，而不是跳过去 */
const look = { x: 0 };

/**
 * 相机随视差输入轻微平移，并朝着当前入口的方向转一点：
 * 远近不同的元素因此错开，产生景深；切页时整片天空跟着页面一起转。
 */
export function Rig() {
  useFrame(({ camera }, dt) => {
    const k = Math.min(1, dt * 3);
    const turn = Math.min(1, dt * 2.4);
    // 往右的入口：镜头右移一点（近处的云比远处的太阳挪得多）并再往右偏一点（整片天一起转）。
    // 转得克制：最右的入口，太阳 / 月亮也只往左挪约一成屏宽，不会挪到页头文字后面
    look.x += (skyInput.pan * 0.45 - look.x) * turn;
    camera.position.x += (skyInput.parallaxX * 0.7 + skyInput.pan * 0.2 - camera.position.x) * k;
    camera.position.y += (skyInput.parallaxY * 0.45 - camera.position.y) * k;
    camera.lookAt(look.x, 0, 0);
  });
  return null;
}
