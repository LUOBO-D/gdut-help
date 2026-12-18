/*
 * 开屏不闪：页面第一帧之前，按 App 上次存的记录设好 <html data-scene data-time data-quality> 和底色，
 * 让开屏画面和 App 第一帧一样。记录由 src/lib/atmosphere.ts 写入，这里只查表，规则都在那边。
 * 网页版的安全策略只允许本站脚本文件，所以单独放成文件，不写在 index.html 里。
 */
(function () {
  var root = document.documentElement;
  try {
    var q = JSON.parse(localStorage.getItem('gduthelp-quality') || 'null');
    var s = q && q.state;
    if (s) {
      var order = { low: 0, medium: 1, high: 2 };
      var quality =
        s.preference !== 'auto' ? s.preference : s.detected ? (s.cap && order[s.cap] < order[s.detected] ? s.cap : s.detected) : null;
      root.setAttribute('data-quality', quality || 'medium');
    }
  } catch (err) {
    // 读不到就用默认画质
  }
  try {
    var a = JSON.parse(localStorage.getItem('gduthelp-atmosphere') || 'null');
    if (!a || a.v !== 1) return;
    var now = Date.now();
    var m = Math.floor((now / 60000 + 480) % 1440);
    var b = a.bounds;
    var phase = m >= b[0] && m < b[1] ? 'dawn' : m >= b[1] && m < b[2] ? 'day' : m >= b[2] && m < b[3] ? 'dusk' : 'night';
    var trusted = a.withWeather && a.weatherAt !== null && now - a.weatherAt < a.trustMs;
    var e = (trusted ? a.withWeather : a.withoutWeather)[phase];
    if (!e) return;
    root.setAttribute('data-scene', e[0]);
    root.setAttribute('data-time', e[1]);
    root.style.setProperty('--boot-sky', e[2]);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', e[3]);
  } catch (err) {
    // 记录坏了就按页面默认
  }
})();
