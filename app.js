// 保证看到最新版：浏览器会把旧页面存十分钟，所以每次打开时问一下服务器，有新版就换上再刷新一次
(async () => {
  if (location.protocol === 'file:') return;
  try {
    const r = await fetch(location.pathname, { cache: 'no-cache' });
    const latest = Date.parse(r.headers.get('last-modified'));
    if (!r.ok || !(latest - Date.parse(document.lastModified) > 60000)) return; // 各服务器的时间会差几秒，差一分钟以上才算新版
    if (sessionStorage.getItem('latest') === String(latest)) return; // 同一版只刷新一次
    sessionStorage.setItem('latest', latest);
    await Promise.all(['app.js', 'styles.css'].map((f) => fetch(f, { cache: 'reload' })));
    location.reload();
  } catch { /* 没有网络时，照常显示已有的页面 */ }
})();

// 论文筛选；手机上先显示 3 篇。没有脚本时，页面直接显示全部论文。
(() => {
  const items = [...document.querySelectorAll('.pubs li')];
  const buttons = [...document.querySelectorAll('.filters button')];
  const more = document.getElementById('more');
  const status = document.getElementById('pub-status');
  const phone = matchMedia('(max-width: 640px)');
  const FIRST = 3;
  let topic = 'all';
  let open = false;

  function draw() {
    const picked = items.filter((li) => topic === 'all' || li.dataset.topic === topic);
    const limit = phone.matches && !open ? FIRST : Infinity;
    items.forEach((li) => { li.hidden = !picked.slice(0, limit).includes(li); });
    more.hidden = picked.length <= limit;
    more.textContent = `Show all ${picked.length}`;
    buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.topic === topic)));
    return picked;
  }

  buttons.forEach((b) => {
    const n = b.dataset.topic === 'all' ? items.length : items.filter((li) => li.dataset.topic === b.dataset.topic).length;
    b.textContent = `${b.textContent} ${n}`;
    b.addEventListener('click', () => {
      topic = b.dataset.topic;
      const n = draw().length;
      status.textContent = `${n} publications in this list`;
    });
  });
  more.addEventListener('click', () => {
    open = true;
    const picked = draw();
    picked[FIRST]?.querySelector('a').focus();
  });
  phone.addEventListener('change', draw);
  document.querySelector('.filters').hidden = false;
  draw();
})();

// 论文视频：点封面后在页面中间播放，点之前不下载视频。没有脚本时，链接直接打开视频文件。
(() => {
  const box = document.getElementById('player');
  if (!box?.showModal) return;
  const video = box.querySelector('video');
  const fail = document.getElementById('player-fail');
  const small = matchMedia('(max-width: 640px), (max-height: 500px)');

  // 手机屏幕小，直接全屏播放，字幕才看得清：iPhone 去掉 playsinline 就会全屏，安卓另外请求全屏并转横向
  async function fillPhone() {
    video.toggleAttribute('playsinline', !small.matches);
    if (!small.matches || !video.requestFullscreen) return;
    try {
      await video.requestFullscreen();
      await screen.orientation.lock('landscape');
    } catch { /* 不支持时就在窗口里播放 */ }
  }

  document.querySelectorAll('a.film').forEach((film) => {
    film.addEventListener('click', (e) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey) return; // 想在新标签页打开的，照常打开
      e.preventDefault();
      const title = film.closest('li').querySelector('.title');
      document.getElementById('player-title').textContent = title.textContent;
      document.getElementById('player-paper').href = title.href;
      fail.textContent = '';
      video.poster = film.querySelector('img').src;
      video.src = film.href;
      box.showModal();
      video.focus();
      fillPhone();
      video.play().catch(() => {}); // 浏览器不许自动播放时，观众自己点播放键
    });
  });
  video.addEventListener('error', () => {
    if (video.getAttribute('src')) fail.textContent = 'The film could not be loaded. Please try again later.';
  });
  document.getElementById('player-close').addEventListener('click', () => box.close());
  box.addEventListener('click', (e) => { if (e.target === box) box.close(); });
  box.addEventListener('close', () => {
    video.pause();
    video.removeAttribute('src');
    video.load(); // 停止下载
  });
})();

// 新闻：还没到日期的活动自动加 Upcoming 标记，当天过后自动消失，不用手动改
(() => {
  const d = new Date();
  const today = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  document.querySelectorAll('.news time[data-event]').forEach((t) => {
    if (t.dateTime < today) return;
    const tag = document.createElement('span');
    tag.className = 'soon';
    tag.textContent = 'Upcoming';
    t.nextElementSibling.prepend(tag);
  });
})();

// 深圳的一天：打开时从此刻出发走完 24 小时再回到此刻；拖动白线可以看任意钟点
(() => {
  const $ = (id) => document.getElementById(id);
  const modes = ['metro', 'bus', 'taxi', 'bike'];
  // 每小时人次：SCS 2024 图 9 的原始数据，2019 年 5 月工作日平均，顺序为地铁、公交、出租车、共享单车
  const trips = [
    [0, 12, 29457, 6344], [0, 4, 21900, 3457], [0, 38, 16795, 2523], [0, 2, 12130, 2005], [68, 6, 9107, 2198], [120, 1679, 8700, 4736],
    [40925, 76206, 15371, 21129], [193400, 215150, 27820, 68648], [220346, 180057, 34042, 81918], [76225, 75146, 37145, 34143], [43492, 49584, 35642, 20725], [40776, 48120, 34111, 23420],
    [44293, 58313, 31623, 26079], [48680, 64033, 36390, 25434], [46954, 51198, 38740, 24673], [49614, 56067, 35465, 23724], [65727, 83426, 30897, 29186], [119585, 133182, 27900, 42831],
    [198617, 178909, 28716, 64186], [104197, 99733, 33183, 50522], [74817, 65573, 37261, 36048], [64151, 48642, 39925, 27788], [36987, 21809, 40651, 21176], [3551, 4769, 31615, 10017],
  ];
  const shifts = [
    [0, 'taxi', 'Most people are asleep.', 'Taxis', 'carry those who are not.'],
    [6, 'bus', 'The city is waking up, and', 'buses', 'go first.'],
    [8, 'metro', 'It is rush hour, and the', 'metro', 'takes over.'],
    [10, 'bus', 'The rush is over, and', 'buses', 'carry the day.'],
    [17, 'bus', 'The evening rush is building, and', 'buses', 'still lead.'],
    [18, 'metro', 'It is the evening rush, and the', 'metro', 'leads again.'],
    [20, 'metro', 'The city is heading home, and the', 'metro', 'still leads.'],
    [22, 'taxi', 'It is late, and', 'taxis', 'are back on the night shift.'],
  ];
  // 四张地图各代表两小时的流向，按离得最近的一张显示（Applied Geography 2024 的四个时段）
  const maps = [
    { file: 'hero', from: 5, note: '7 to 9 a.m.' },
    { file: 'hero-11', from: 10, note: '11 a.m. to 1 p.m.' },
    { file: 'hero-17', from: 15, note: '5 to 7 p.m.' },
    { file: 'hero-21', from: 20, note: '9 to 11 p.m.' },
  ];
  const DAY = 1440;
  const slider = $('hour');
  const play = $('play');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Shanghai', weekday: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const shenzhen = () => {
    const p = Object.fromEntries(clock.formatToParts(new Date()).map((x) => [x.type, x.value]));
    return { day: p.weekday, at: Number(p.hour) * 60 + Number(p.minute) };
  };

  // 24 根柱子，从下往上是地铁、公交、共享单车、出租车
  const NS = 'http://www.w3.org/2000/svg';
  const bars = trips.map((row, h) => {
    const g = document.createElementNS(NS, 'g');
    const sum = row.reduce((a, b) => a + b);
    let top = 100;
    [0, 1, 3, 2].forEach((m) => {
      const r = document.createElementNS(NS, 'rect');
      const tall = (row[m] / sum) * 100;
      top -= tall;
      Object.entries({ class: modes[m], x: h * 10 + 0.5, width: 9, y: top, height: tall }).forEach(([k, v]) => r.setAttribute(k, v));
      g.append(r);
    });
    $('bars').append(g);
    return g;
  });
  const shares = modes.map((m) => document.querySelector(`.key .${m} b`));
  const images = maps.map((m, i) => {
    if (!i) return $('city').querySelector('img');
    const img = new Image(1900, 1002);
    img.alt = '';
    img.src = `images/${m.file}.webp`;
    $('city').append(img);
    return img;
  });

  let state = 'now'; // now 跟着时间走；tour 走完一天；pick 观众自己选
  let frame = 0;

  function show(at) {
    const h = Math.floor(at / 60);
    const row = trips[h];
    const sum = row.reduce((a, b) => a + b);
    const [, mode, before, name, after] = shifts.filter(([from]) => h >= from).pop();
    const time = [h, at % 60].map((n) => String(n).padStart(2, '0')).join(':');
    $('time').textContent = time;
    $('time').className = mode;
    const b = document.createElement('b');
    b.className = mode;
    b.textContent = name;
    $('tell').replaceChildren(`${before} `, b, ` ${after}`);
    const { day } = shenzhen();
    const weekend = day === 'Saturday' || day === 'Sunday';
    $('when').textContent = state === 'now' ? (weekend ? `Local time in Shenzhen, ${day}. On a weekday:` : 'Local time in Shenzhen') : 'A weekday in Shenzhen';
    bars.forEach((g, i) => g.classList.toggle('on', i === h));
    shares.forEach((s, m) => { s.textContent = `${Math.round((row[m] / sum) * 100)}%`; });
    let near = maps.filter((m) => h >= m.from).length - 1;
    if (near < 0) near = maps.length - 1;
    images.forEach((img, i) => img.classList.toggle('on', i === near));
    $('mapnote').textContent = maps[near].note;
    slider.value = at;
    slider.setAttribute('aria-valuetext', `${time}, ${name.toLowerCase()} lead${name === 'metro' ? 's' : ''}`);
    const [word, full] = { now: ['Play', 'Play the whole day'], tour: ['Stop', 'Stop and return to now'], pick: ['Now', 'Back to now'] }[state];
    play.textContent = word;
    play.setAttribute('aria-label', full);
  }
  function now() {
    cancelAnimationFrame(frame);
    state = 'now';
    show(shenzhen().at);
  }
  function tour() {
    cancelAnimationFrame(frame);
    state = 'tour';
    const from = shenzhen().at;
    const long = 9000;
    let start;
    const step = (t) => {
      start ??= t;
      const k = Math.min((t - start) / long, 1);
      if (k === 1) { now(); return; }
      const gone = (k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) ** 2) * DAY;
      show(Math.floor((from + gone) / 5) * 5 % DAY);
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  }

  slider.addEventListener('input', () => {
    cancelAnimationFrame(frame);
    state = 'pick';
    show(Number(slider.value));
  });
  slider.addEventListener('keydown', (e) => {
    const hop = { ArrowLeft: -60, ArrowDown: -60, ArrowRight: 60, ArrowUp: 60 }[e.key]; // 键盘一次走一小时
    if (!hop) return;
    e.preventDefault();
    slider.value = Number(slider.value) + hop;
    slider.dispatchEvent(new Event('input'));
  });
  play.addEventListener('click', () => (state === 'now' ? tour() : now()));

  ['now', 'play', 'sharenote'].forEach((id) => { $(id).hidden = false; });
  now();
  setInterval(() => { if (state === 'now') now(); }, 10000);

  // 四张地图都下载好、首屏图看得见时，自动走一遍；系统设为减少动画的，不自动走
  if (still.matches || !('IntersectionObserver' in window)) return;
  Promise.all(images.map((img) => img.decode().catch(() => {}))).then(() => {
    new IntersectionObserver((seen, watch) => {
      if (!seen.some((s) => s.isIntersecting) || state !== 'now') return;
      watch.disconnect();
      setTimeout(() => { if (state === 'now') tour(); }, 700);
    }, { threshold: 0.6 }).observe(document.querySelector('.hours'));
  });
})();

// 坐过站：选一种回去的办法。只讲常识，不透露海报里的结果
(() => {
  const says = {
    walk: 'No waiting, and nobody knows you missed it. But every stop you passed is now on foot.',
    one: 'Cross the road and wait. The next bus decides how long this mistake lasts.',
    two: 'More buses could take you part of the way. Now you have two of them to wait for.',
  };
  const reply = document.getElementById('reply');
  const ways = [...document.querySelectorAll('.way')].map((row) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'way';
    b.dataset.way = row.dataset.way;
    b.setAttribute('aria-pressed', 'false');
    b.append(...row.childNodes);
    row.replaceWith(b);
    return b;
  });
  ways.forEach((b) => b.addEventListener('click', () => {
    ways.forEach((w) => w.setAttribute('aria-pressed', String(w === b)));
    const a = document.createElement('a');
    a.href = '#news';
    a.textContent = 'my TRB poster';
    reply.replaceChildren(`${says[b.dataset.way]} Which way back is best? That is the question in `, a, '.');
    reply.hidden = false;
  }));
})();

// 喜欢：编号由记数服务给，同一个浏览器只记一次；服务连不上时心形照样变实心，只是没有编号
(() => {
  const LIKES = 'https://homepage-likes.zhitao-ian-li.workers.dev/';
  const box = document.getElementById('like');
  const button = box.querySelector('button');
  let mine = null;
  try { mine = localStorage.getItem('like'); } catch { /* 浏览器不许保存时，只在这一页有效 */ }

  function liked(n) {
    box.classList.add('on');
    button.setAttribute('aria-label', 'You like this page');
    button.title = 'You like this page';
    button.querySelector('span').textContent = n ? n.toLocaleString('en-US') : '';
  }
  async function count() {
    const r = await fetch(LIKES, { method: 'POST', signal: AbortSignal.timeout(4000) });
    const { n } = await r.json();
    return Number.isInteger(n) && n > 0 ? n : 0;
  }
  button.addEventListener('click', async () => {
    if (box.classList.contains('on')) return;
    liked(0);
    const n = await count().catch(() => 0);
    try { localStorage.setItem('like', n); } catch { /* 同上 */ }
    liked(n);
    box.querySelector('p').textContent = n ? `No. ${n.toLocaleString('en-US')} on board` : 'Welcome on board';
    box.classList.add('now');
    setTimeout(() => box.classList.remove('now'), 5000);
  });
  if (mine !== null) liked(Number(mine));
  box.hidden = false;
})();
