import { daysBetween, defaultGdutSemester, GDUT_CALENDAR_TERMS } from '@gduthelp/shared';

/** 和校历开学日相差不超过这么多天，算同一个学期 */
const CALENDAR_TOLERANCE_DAYS = 7;
/** 校历还没收录的学期：和按日期推算的默认开学日相差不超过这么多天 */
const DEFAULT_TOLERANCE_DAYS = 21;
/** 默认开学日附近这么多天内有校历学期，就认为校历已经收录了它 */
const CALENDAR_COVERS_DAYS = 60;

function near(a: string, b: string, days: number): boolean {
  return Math.abs(daysBetween(a, b)) <= days;
}

/**
 * 个人导入时客户端带来的「第 1 周周一」能不能用来校准全校学期。
 *
 * 这个日期来自学生手机直连教务系统，服务端无法核实，所以只接受「像真的」开学日：
 * - 和校历（GDUT_CALENDAR_TERMS）里任何一个学期的开学日相差 7 天以内；
 * - 校历还没收录当前学期时，和按日期推算的默认开学日相差 21 天以内。
 * 其他日期不校准（课程照常导入），避免一次伪造的请求改掉全校的周次。
 */
export function isPlausibleWeekOneMonday(weekOneMonday: string, now: Date = new Date()): boolean {
  if (GDUT_CALENDAR_TERMS.some((t) => near(weekOneMonday, t.startDate, CALENDAR_TOLERANCE_DAYS))) return true;
  const fallback = defaultGdutSemester(now).startDate;
  const calendarKnowsTerm = GDUT_CALENDAR_TERMS.some((t) => near(fallback, t.startDate, CALENDAR_COVERS_DAYS));
  return !calendarKnowsTerm && near(weekOneMonday, fallback, DEFAULT_TOLERANCE_DAYS);
}
