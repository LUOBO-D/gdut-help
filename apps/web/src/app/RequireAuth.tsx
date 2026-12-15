import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from '../lib/auth-store';
import { isNative } from '../lib/platform';

export function RequireAuth() {
  const status = useAuth((s) => s.status);
  const user = useAuth((s) => s.user);
  const location = useLocation();

  if (status === 'unknown') {
    // 乐观秒开：本地已有最近登录态时先渲染主界面与同步课表快照，后台继续校验刷新令牌；
    // 未签发真实 access token 前受保护请求保持禁用，避免后端出现无效 401 冲击
    if (user) return <Outlet />;
    return <Splash />;
  }
  if (status === 'anonymous') {
    // 浏览器访客首次打开根路径时优先展示 YouHelp 官网（可下载 APK 或点按钮进入 Web 端）；安卓 App 仍直达登录页
    if (!isNative && location.pathname === '/') {
      return <Navigate to="/official" replace />;
    }
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  return <Outlet />;
}

function Splash() {
  return (
    <div className="grid min-h-dvh place-items-center" role="status" aria-label="加载中">
      <span className="size-8 animate-spin rounded-full border-[3px] border-fg-muted border-r-transparent" />
    </div>
  );
}
