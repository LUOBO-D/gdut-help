/**
 * 广工第二课堂时长查询指引与校内实测只读探针。
 *
 * 广工实际情况说明：
 * - 日常查询第二课堂时长的主入口在「广东工业大学」企业微信工作台（受企业微信端内 OAuth 授权保护）；
 * - 教务系统（jxfw.gdut.edu.cn）中的创新创业项目（xscxxm）与学工系统学生端（xsgl.gdut.edu.cn/student，含劳动教育/实践/综测）
 *   支持统一身份认证，可作为辅助同步与直达来源。
 */
import {
  connectGdutAuth,
  GdutAuthRequired,
  gdutRequest,
  JW_ORIGIN,
} from './gdut-auth';

export const SecondClassLoginRequired = GdutAuthRequired;

/** 广工企业微信关注与激活官方图文指引（网络信息与现代教育技术中心） */
export const GDUT_WECOM_GUIDE_URL = 'https://nic.gdut.edu.cn/info/1029/1861.htm';
/** 广工学生工作管理系统学生端（含劳动教育、社会实践、综合测评，支持统一认证） */
export const GDUT_XSGL_STUDENT_URL = 'https://xsgl.gdut.edu.cn/student';
/** 广东志愿者信息管理服务平台「i志愿」官网（志愿服务时长官方证明） */
export const GDUT_IZYZ_URL = 'https://www.izyz.org.cn/';

export function loginToSecondClass(): Promise<boolean> {
  return connectGdutAuth({ targetOrigin: JW_ORIGIN });
}

/**
 * 尝试从广工教务系统（jxfw.gdut.edu.cn）拉取「创新创业项目」已认定记录（实测模块 xscxxm），
 * 作为第二课堂创新模块的辅助自动同步来源；企业微信工作台内的完整二课时长请通过指引查看并粘贴/记录。
 */
export async function fetchSecondClassRawPayload(): Promise<string> {
  const probes: { path: string; method: 'GET' | 'POST'; data?: Record<string, string> }[] = [
    { path: '/xscxxm!getDataList.action', method: 'POST', data: { page: '1', rows: '100', sort: '', order: 'asc' } },
    { path: '/xscxxm!xscxxmList.action', method: 'GET' },
  ];

  let sawAuthRequired = false;

  for (const probe of probes) {
    try {
      const res = await gdutRequest(JW_ORIGIN, probe.path, {
        method: probe.method,
        data: probe.data,
        allowSilentRenew: false,
      });
      if (res.status >= 400) continue;
      const body = typeof res.data === 'string' ? res.data : JSON.stringify(res.data);
      if (/hdmc|xmmc|活动名称|项目名称|学时|时长|服务时长|第二课堂/i.test(body)) {
        return body;
      }
    } catch (err) {
      if (err instanceof GdutAuthRequired) {
        sawAuthRequired = true;
      }
    }
  }

  if (sawAuthRequired) throw new GdutAuthRequired('广工教务会话已过期，请重新完成统一认证');
  return '';
}
