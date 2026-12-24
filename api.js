// 住宅設備アプリ（GitHub Pages）から「住宅設備API」（Apps Script）を呼ぶ。
// 各画面は Apps Script の画面と同じ google.script.run で書いてあるので、ここでそれを API 呼び出しに置き換える。
// 合言葉は最初に1回入れるとスマホに覚えさせる（jPass）。違っていたら入れ直してもらう
const API_URL = 'https://script.google.com/macros/s/AKfycbwuSrk2ny2oWX1hnTH2645ALGlkdJrZe9b2FqrtETQh11WWgZFTr_StRuaSo--fTyKbDQ/exec';

(function () {
  const KEY = 'jPass';
  const pass = () => { try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; } };
  let asking = false;

  // text/plain で送ると、ブラウザの事前確認（CORS）が要らない
  function call(fn, args) {
    return fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ fn: fn, args: args, pass: pass() }) })
      .catch(() => { throw new Error('通信できません（電波を確認してください）'); })
      .then(r => r.json())
      .then(r => {
        if (r.auth) { askPass(pass() ? '合言葉が違います' : ''); throw new Error('合言葉を入れてください'); }
        if (r.error) throw new Error(r.error);
        return r.result;
      });
  }

  // 前に読んだ結果をスマホに覚えておき、開いたときにすぐ出す（Apps Script は1回の読み込みに数秒かかるため）
  // ONCE：設定・名前の一覧。今日覚えたものがあればそれをすぐ使い、裏で読み直して次に開いたときに使う
  // TWICE：今日の数・予定。覚えたものをすぐ出し、新しいのが届いたら（変わっていれば）もう一度出す
  const ONCE = ['getConfig', 'tConfig', 'getApConfig'];
  const TWICE = ['getToday', 'tGetToday', 'yForCloser', 'yData', 'yConfig']; // yConfig：項目を足したらすぐ出るように（2026-11-19）
  const today = () => new Date().toLocaleDateString('sv-SE');
  const keyOf = (fn, a) => 'jc:' + fn + ':' + JSON.stringify(a) + (ONCE.includes(fn) ? ':' + today() : '');
  const load = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const keep = (k, v) => {
    try { localStorage.setItem(k, v); } catch (e) {
      try { Object.keys(localStorage).filter(x => x.startsWith('jc:')).forEach(x => localStorage.removeItem(x)); localStorage.setItem(k, v); } catch (e2) {}
    }
  };

  // google.script.run.withSuccessHandler(f).withFailureHandler(g).関数名(引数) と同じ書き方で使えるようにする
  function runner() {
    let ok = () => {}, ng = () => {};
    const p = new Proxy({}, { get(_, k) {
      if (k === 'withSuccessHandler') return f => { ok = f; return p; };
      if (k === 'withFailureHandler') return f => { ng = f; return p; };
      return (...a) => {
        if (!ONCE.includes(k) && !TWICE.includes(k)) { call(k, a).then(r => ok(r), e => ng(e)); return; }
        const key = keyOf(k, a), old = load(key);
        if (old) setTimeout(() => ok(JSON.parse(old)), 0);
        call(k, a).then(r => {
          const s = JSON.stringify(r);
          keep(key, s);
          if (!old || (TWICE.includes(k) && s !== old)) ok(r);
        }, e => { if (!old) ng(e); });
      };
    } });
    return p;
  }
  window.google = { script: { get run() { return runner(); } } };

  function askPass(msg) {
    if (asking) return;
    asking = true;
    const show = () => {
      const d = document.createElement('div');
      d.id = 'lfLogin';
      d.innerHTML = '<div class="box"><svg class="mk" viewBox="345 157 536 536" aria-hidden="true"><path fill="#fff" d="M355 425 613 167 846 399H742L716 374 613 477H510L665 322 613 271 458 425Z"/><path fill="#fff" opacity=".55" d="M407 425H458L484 451H381ZM742 399H846L820 425H767Z"/><path fill="#fff" opacity=".8" d="M381 451H484L613 579 767 425H871L613 683Z"/></svg><small>LIEN FORT</small><b>住宅設備</b>' +
        '<p></p><input type="password" placeholder="合言葉" autocomplete="current-password"><button>はじめる</button></div>';
      d.querySelector('p').textContent = msg || 'チームの合言葉を入れてください';
      const save = () => {
        const v = d.querySelector('input').value.trim();
        if (!v) return;
        try { localStorage.setItem(KEY, v); } catch (e) {}
        location.reload();
      };
      d.querySelector('button').onclick = save;
      d.querySelector('input').onkeydown = e => { if (e.key === 'Enter') save(); };
      document.body.appendChild(d);
      d.querySelector('input').focus();
    };
    if (document.body) show(); else document.addEventListener('DOMContentLoaded', show);
  }
  if (!pass()) askPass();

  // 画面をスマホに保存しておく（sw.js）
  if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
})();

// 名前の選択肢を地域ごとに見出しを付けて並べる（2026-12-16）：関西・催事・関東・九州・未設定
// 対応表はサーバーの lfRegions（成績の画面の「メンバー」→「地域」で振り分け）。名前の選択肢かどうかも、この表にある名前かで見分ける
(function () {
  if (window.__lfRegion) return; // lf.html と api.js の両方に入っているので1回だけ
  window.__lfRegion = 1;
  var KEY = 'lfRegions', ORD = ['関西', '催事', '関東', '九州'], R = {};
  try { R = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) {}
  var has = function (v) { return Object.prototype.hasOwnProperty.call(R, v); };
  var sig = function (sel) { return [].map.call(sel.options, function (o) { return o.value; }).join('\u0001') + '\u0002' + Object.keys(R).length; };
  function group(sel) {
    if (sel.multiple || sel.dataset.lfg === sig(sel)) return;
    var opts = [].slice.call(sel.options), names = opts.filter(function (o) { return o.value && has(o.value); });
    if (names.length < 2 || !opts.some(function (o) { return R[o.value]; })) { sel.dataset.lfg = sig(sel); return; } // 1人も振り分けていなければそのまま
    var v = sel.value, first = opts.indexOf(names[0]), top = [], bottom = [];
    opts.forEach(function (o, i) { if (names.indexOf(o) < 0) (i < first ? top : bottom).push(o); });
    while (sel.firstChild) sel.removeChild(sel.firstChild);
    top.forEach(function (o) { sel.appendChild(o); });
    ORD.concat(['']).forEach(function (g) {
      var l = names.filter(function (o) { return (ORD.indexOf(R[o.value]) < 0 ? '' : R[o.value]) === g; });
      if (!l.length) return;
      var og = document.createElement('optgroup');
      og.label = g || '未設定';
      l.forEach(function (o) { og.appendChild(o); });
      sel.appendChild(og);
    });
    bottom.forEach(function (o) { sel.appendChild(o); });
    sel.value = v;
    sel.dataset.lfg = sig(sel);
  }
  var timer = 0;
  function all() { timer = 0; [].forEach.call(document.querySelectorAll('select'), group); }
  function later() { if (!timer) timer = setTimeout(all, 0); }
  document.addEventListener('DOMContentLoaded', function () {
    all();
    new MutationObserver(later).observe(document.body, { childList: true, subtree: true });
    try {
      google.script.run.withSuccessHandler(function (r) {
        R = r || {};
        try { localStorage.setItem(KEY, JSON.stringify(R)); } catch (e) {}
        all();
      }).withFailureHandler(function () {}).lfRegions();
    } catch (e) {}
  });
})();

// パソコンの左メニュー（2026-12-24）。各画面が作る #lfSide の中身を、ここの一覧に入れ替える。メニューを変えるときはここだけ直す
// 地図・代理店の画面は #lfSide を作らないので、何もしない
(function () {
  var I = {
    index: '<path d="M4 11l8-7 8 7v9H4z"/><path d="M10 20v-6h4v6"/>',
    yotei: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    tataki: '<path d="M6 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17M4 21h16"/><circle cx="14.5" cy="12.5" r="1"/>',
    map: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
    saiji: '<path d="M5 3h10l4 4v14H5z"/><path d="M14 3v5h5M8 12h8M8 16h8"/>',
    daily: '<path d="M6 3h9l3 3v15H6z"/><path d="M9 10h6M9 14h6M9 18h3"/>',
    study: '<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M10 8.5v5l4.5-2.5z"/><path d="M8 21h8"/>',
    car: '<path d="M3 16v-4l2.5-6h13L21 12v4z"/><path d="M3 12h18M5 16v3M19 16v3"/>',
    kpi: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    sales: '<path d="M6 4l6 8 6-8M12 12v8M7 13h10M7 17h10"/>',
    sim: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 11h2M12 11h2M8 15h2M12 15h2M16 15v3"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>'
  };
  I.simk = I.sim;
  var MENU = [['', ['index', 'ホーム']],
    ['営業', ['yotei', '商談予定'], ['tataki', '叩きカウンター'], ['map', '営業マップ'], ['saiji', '催事']],
    ['毎日', ['daily', '日報'], ['study', '勉強課題'], ['car', '車両']],
    ['数字', ['kpi', 'KPI・ランキング'], ['sales', '売上']],
    ['料金シュミレーション', ['sim', 'エネオス'], ['simk', 'コーナン']],
    ['管理', ['settings', '設定']]];
  var UP = { ap: 'saiji', agents: 'settings', member: 'settings', input: 'settings' }; // 一覧にない画面は、入口の画面を選んだ形にする
  var NARROW = ['daily', 'study', 'car', 'tataki', 'ap', 'agents', 'sim', 'simk', 'closer']; // 入力が中心の画面
  var pc = function () { return matchMedia('(min-width: 1024px)').matches; };
  document.addEventListener('DOMContentLoaded', function () {
    var pg = (location.pathname.split('/').pop() || 'index').replace(/\.html$/, '') || 'index', on = UP[pg] || pg;
    document.body.classList.add('pg-' + pg);
    if (NARROW.indexOf(pg) >= 0) document.body.classList.add('pcN');
    setTimeout(function () { // 各画面のメニュー作りのあと
      var nav = document.querySelector('#lfSide nav');
      if (!nav) return;
      nav.innerHTML = MENU.map(function (g) {
        return (g[0] ? '<h6>' + g[0] + '</h6>' : '') + g.slice(1).map(function (p) {
          return '<a target="_top"' + (p[0] === on ? ' class="on" aria-current="page"' : '') + ' href="' + p[0] + '.html"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">' + I[p[0]] + '</svg>' + p[1] + '</a>';
        }).join('');
      }).join('');
    }, 0);
  });
  // スマホ用の下のタブ（tabs.html）へのリンクは、パソコンでは左メニューのある画面へ
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href*="tabs.html"]');
    if (!a || !pc()) return;
    e.preventDefault();
    window.top.location.href = (new URL(a.href).searchParams.get('t') || 'yotei') + '.html';
  });
})();
