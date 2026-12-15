import { describe, expect, it } from 'vitest';
import {
  buildCalendarWeeks,
  calendarTermProgress,
  findCalendarTermForDate,
  upcomingTermMilestones,
} from './calendar.js';
import {
  currentPeriodBlock,
  GDUT_CAMPUS_SERVICES,
  parseEmptyClassrooms,
  periodBlocksFor,
} from './campus-services.js';

describe('广工官方校历引擎', () => {
  it('能按日期准确匹配 2026-2027 秋季学期并计算当前周次与寒假倒计时', () => {
    const term = findCalendarTermForDate('2026-11-23');
    expect(term.code).toBe('202601');

    const progress = calendarTermProgress(term, '2026-11-23');
    expect(progress.status).toBe('in-term');
    expect(progress.currentWeek).toBe(13); // 2026-08-31 第1周 → 12周+1 = 第13周
    expect(progress.daysToVacation).toBe(54); // 2026-11-23 → 2027-01-16

    const weeks = buildCalendarWeeks(term);
    expect(weeks).toHaveLength(20);
    expect(weeks[0]!.monday).toBe('2026-08-31');
    expect(weeks[10]!.events.some((e) => e.title.includes('运动会'))).toBe(true);
    expect(weeks[18]!.isExamWeek).toBe(true);

    const upcoming = upcomingTermMilestones(term, '2026-11-23');
    expect(upcoming[0]!.title).toContain('元旦');
    expect(upcoming[0]!.daysLeft).toBe(39);
  });

  it('在寒假期间能正确识别为假期状态并统计剩余假期天数', () => {
    const term = findCalendarTermForDate('2027-01-20');
    const progress = calendarTermProgress(term, '2027-01-20');
    expect(progress.status).toBe('vacation');
    expect(progress.daysLeftInVacation).toBeGreaterThan(30);
  });
});

describe('空教室解析与节次推算', () => {
  it('能解析乘方教务空教室 JSON 并自动关联 3D 校园地图建筑', () => {
    const raw = JSON.stringify({
      total: 2,
      rows: [
        { jxcdmc: '教3-305', jxlmc: '教3', zws: '90', cdlbmc: '多媒体教室', xqmc: '大学城校区' },
        { jxcdmc: '工学一号馆202', zws: '60', xqmc: '大学城校区' },
      ],
    });

    const rooms = parseEmptyClassrooms(raw);
    expect(rooms).toHaveLength(2);
    const j3 = rooms.find((r) => r.name === '教3-305');
    expect(j3?.seats).toBe(90);
    expect(j3?.mapBuildingId).toBeTruthy();
  });

  it('能按北京时间推算当前所属或即将开始的 2 节连堂节次块', () => {
    const blocks = periodBlocksFor('hemc');
    expect(blocks).toHaveLength(6);

    // 北京 09:00 → 1-2 节 (08:30–10:05)
    expect(currentPeriodBlock(new Date('2026-11-23T01:00:00.000Z'), 'hemc').code).toBe('0102');
    // 北京 14:30 → 5-6 节 (13:50–15:25)
    expect(currentPeriodBlock(new Date('2026-11-23T06:30:00.000Z'), 'hemc').code).toBe('0506');
  });

  it('百宝箱全部条目均具备直达入口、公众号或实操教程，不再指向泛通告首页', () => {
    expect(GDUT_CAMPUS_SERVICES.length).toBeGreaterThanOrEqual(20);
    const ids = new Set(GDUT_CAMPUS_SERVICES.map((s) => s.id));
    expect(ids.size).toBe(GDUT_CAMPUS_SERVICES.length);

    // 核验关键已确认条目
    const software = GDUT_CAMPUS_SERVICES.find((s) => s.id === 'gdut-software');
    expect(software?.url).toBe('https://ms.gdut.edu.cn/soft');
    expect(software?.network).toBe('campus');

    const elec = GDUT_CAMPUS_SERVICES.find((s) => s.id === 'dorm-electricity');
    expect(elec?.wechat?.copyText).toBe('电精灵');

    const cnki = GDUT_CAMPUS_SERVICES.find((s) => s.id === 'cnki-carsi');
    expect(cnki?.url).toBe('https://fsso.cnki.net/');
    expect(cnki?.steps?.length).toBeGreaterThanOrEqual(3);

    const secondClass = GDUT_CAMPUS_SERVICES.find((s) => s.id === 'second-class');
    expect(secondClass?.category).toBe('academic');
    expect(secondClass?.extraLinks?.some((l) => l.url.includes('xsgl.gdut.edu.cn'))).toBe(true);
    expect(secondClass?.extraLinks?.some((l) => l.url.includes('izyz.org.cn'))).toBe(true);

    // 确认不再把泛泛的 nic.gdut.edu.cn/ 或 library.gdut.edu.cn/ 当直达福利链接
    for (const item of GDUT_CAMPUS_SERVICES) {
      expect(item.url).not.toBe('https://nic.gdut.edu.cn/');
      expect(item.url).not.toBe('https://library.gdut.edu.cn/');
      expect(item.url).not.toBe('https://e.gdut.edu.cn/');
      expect(Boolean(item.url || item.wechat || item.phone || item.steps?.length || item.mapQuery)).toBe(true);
    }
  });
});
