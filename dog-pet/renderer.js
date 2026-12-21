// 了了的狗狗 —— 行为与动画
(function () {
  'use strict';
  const SIT_H = 120;               // 坐着时的高度（像素），想再小改这里
  const POSES = ['sit', 'pet', 'belly', 'shake', 'beg', 'sleep',
    'tilt', 'playbow', 'stretch', 'scratch', 'yawn', 'ball',
    'walk1', 'walk2', 'walk3', 'walk4', 'sniff', 'shakeoff',
    'sidesleep', 'curl', 'chase', 'lick', 'rest', 'pant'];
  // 侧面图（按朝向翻转）；画里本来头朝左的在 dog.json 的 faceLeft 里写明
  const SIDE = new Set(['playbow', 'stretch', 'walk1', 'walk2', 'walk3', 'walk4', 'sniff', 'shakeoff', 'sidesleep', 'lick', 'rest', 'chase', 'sleep', 'curl', 'run', 'stand', 'crouch', 'liedown', 'fetch', 'jump', 'getup']);
  let faceLeft = new Set();

  // 连续动画帧（像走路那样一帧帧换图）：dog.json 的 frames 里列出有哪些
  const ANIM = {
    pant: [['pant1', 'pant2'], 5],                        // 哈气
    run: [['run1', 'run2', 'run3'], 10],          // 小跑
    scratch: [['scratch1', 'scratch2', 'scratch3', 'scratch2'], 9],               // 后腿挠耳朵
    shakeoff: [['shakeoff1', 'shakeoff2', 'shakeoff3', 'shakeoff2'], 11],
    kick: [['kick1', 'kick2', 'kick3', 'kick2'], 5],      // 露肚皮蹬腿
    shake: [['shake2', 'shake3'], 3],                     // 握手：伸爪后上下晃
    chase: [['chase1', 'chase2', 'chase3', 'chase4'], 7], // 追尾巴转圈
    rub: [['rub1', 'rub2'], 3],                           // 被摸时蹭手
    fetch: [['fetch1', 'fetch2', 'fetch3', 'fetch2'], 10], // 叼着球跑回来
    held: [['held1', 'held1', 'held2'], 2.5],             // 被抱起来，偶尔踢踢腿
  };
  let FRAMES = [];
  let dogDir = '';

  const dogEl = document.getElementById('dog');
  const fxEl = document.getElementById('fx');
  const shadowEl = document.getElementById('shadow');
  const paperEl = document.getElementById('paper');
  const bubbleEl = document.getElementById('bubble');
  const host = window.dogHost;

  const imgs = {};
  let scale = 1, meta = {}, pose = 'sit', ready = false;
  let facing = 1;                  // 侧面图：1 朝右，-1 朝左
  let flipFront = 1;               // 正面图的左右翻转（握手换爪）

  const has = (p) => imgs[p] && imgs[p].naturalWidth > 0;
  const pick = (...ps) => ps.find(has) || 'sit';

  // ---------- 载入 ----------
  function loadDog(d) {
    meta = d.meta || {};
    dogDir = d.dir;
    faceLeft = new Set(meta.faceLeft || []);
    ready = false;
    dogEl.innerHTML = '';
    FRAMES = (meta.frames || []).filter((f) => !POSES.includes(f));
    for (const k of Object.keys(imgs)) delete imgs[k];
    // 尾巴单独一层（dogs/<狗>/tail.png），垫在身体后面，绕根部平滑摆动
    tailEl = null;
    if (meta.tail) {
      tailEl = new Image();
      tailEl.className = 'tail';
      tailEl.style.opacity = '0';
      tailEl.onload = sizeTail;
      tailEl.src = d.dir + '/tail.png';
      dogEl.appendChild(tailEl);
    }
    const ALL = POSES.concat(FRAMES);
    let pending = ALL.length;
    for (const p of ALL) {
      const im = new Image();
      im.style.opacity = '0';
      im.onload = im.onerror = () => { if (--pending === 0) layout(); };
      im.src = d.dir + '/' + p + '.png';
      dogEl.appendChild(im);
      imgs[p] = im;
    }
  }
  function sizeTail() {
    if (tailEl && tailEl.naturalWidth && ready) {
      tailEl.style.width = Math.round(tailEl.naturalWidth * scale) + 'px';
      tailEl.style.height = Math.round(tailEl.naturalHeight * scale) + 'px';
      const pv = meta.tail.pivot;
      tailEl.style.transformOrigin = `${pv[0] * scale}px ${pv[1] * scale}px`;
    }
  }
  function layout() {
    scale = SIT_H / (imgs.sit.naturalHeight || SIT_H);
    for (const p of Object.keys(imgs)) {
      const im = imgs[p];
      if (!has(p)) { im.style.display = 'none'; continue; }
      im.style.width = Math.round(im.naturalWidth * scale) + 'px';
      im.style.height = Math.round(im.naturalHeight * scale) + 'px';
      im.style.marginLeft = Math.round(poseDx(p) * scale) + 'px';    // 左右对齐到坐姿的胸口
    }
    ready = true;
    sizeTail();
    setPose('sit', true);
  }
  // seq=true：连续帧之间直接换图，不淡入淡出、不弹一下
  const poseDx = (p) => { const dx = meta.dx || {}; return dx[p] ?? dx[p.replace(/\d+$/, '')] ?? 0; };

  // ---------- 动作之间的自然衔接 ----------
  // 姿势大类：坐 / 站 / 趴 / 仰躺。跨大类时按路线插过渡姿势（每张约 0.16 秒），不直接跳
  const CLS = {
    stand: /^(walk|run|sniff|shakeoff|chase|playbow|stretch|stand|fetch|jump)/,
    lie: /^(rest|lick|lie|sleep|curl|sidesleep)$/,
    back: /^(belly|kick)/,
  };
  const cls = (p) => CLS.stand.test(p) ? 'stand' : CLS.lie.test(p) ? 'lie' : CLS.back.test(p) ? 'back' : 'sit';
  const ROUTE = {
    'stand>sit': ['stand', 'crouch'], 'sit>stand': ['crouch'],
    // 趴 ↔ 坐：前腿一点点撑起来（getup1-3），躺下时倒过来
    'sit>lie': ['getup3', 'getup2', 'getup1'], 'lie>sit': ['getup1', 'getup2', 'getup3'],
    'stand>lie': ['stand', 'liedown'], 'lie>stand': ['liedown', 'crouch'],
    'sit>back': ['tipover'], 'back>sit': ['tipover'],
    'stand>back': ['crouch', 'tipover'], 'back>stand': ['tipover', 'crouch'],
    'lie>back': ['tipover'], 'back>lie': ['tipover'],
  };
  let bridge = null;               // { queue, target, next }
  let zc = 1;

  function setPose(p, instant, seq) {
    p = has(p) ? p : 'sit';
    if (bridge && !instant) { bridge.target = p; return; }      // 过渡中：只记下最后要去的姿势
    if (p === pose && !instant) return;
    if (!instant && cls(p) !== cls(pose)) {
      if (cls(pose) === 'sit' && cls(p) === 'lie') facing = -1;   // 坐姿和 getup 都是头左尾右，趴下也用同一侧，不翻面
      const route = (ROUTE[cls(pose) + '>' + cls(p)] || []).filter((b) => has(b) && b !== pose);
      const fast = !!downAt || (act && act.name === 'follow');
      // 先压低身体（约 0.12 秒），在最低点换图，再弹起来；有过渡姿势就一张张走过去
      bridge = { queue: route, target: p, next: now + (fast ? 0.06 : 0.12), step: fast ? 0.09 : 0.16, dipAt: now, dip: fast ? 0.06 : 0.12 };
      return;
    }
    showPose(p, instant, seq);
  }
  function stepBridge() {
    if (!bridge || now < bridge.next) return;
    bridge.dipAt = null;
    if (bridge.queue.length) { showPose(bridge.queue.shift(), false, false, true); bridge.next = now + bridge.step; return; }
    const t = bridge.target; bridge = null; showPose(t, false, false, true);
  }

  // 换图：新图盖在旧图上面淡入，旧图等新图出来再消失，不会出现两只半透明的狗
  function showPose(p, instant, seq, bridging) {
    const from = pose;
    pose = p;
    const gait = /^(walk|run|fetch)/;                              // 走、跑：直接换图不淡入
    if (bridging) { popAt = now; popRise = true; }                 // 从压低处弹起
    else if (!instant && !seq && !gait.test(from) && !gait.test(p)) { popAt = now; popRise = false; }
    const fade = instant || seq || bridging || gait.test(p) || gait.test(from) || (cls(p) === 'sit' && cls(from) === 'sit') ? 0 : 0.14;
    imgs[p].style.zIndex = String(++zc);
    for (const q of Object.keys(imgs)) {
      const im = imgs[q];
      if (q === p) { im.style.transition = fade ? `opacity ${fade}s ease-out` : 'none'; im.style.opacity = '1'; }
      else if (q === from) { im.style.transition = fade ? `opacity 0s linear ${fade}s` : 'none'; im.style.opacity = '0'; }
      else { im.style.transition = 'none'; im.style.opacity = '0'; }
    }
    const w = parseFloat(imgs[p].style.width) || 100;
    shadowEl.style.width = Math.round(w * 0.78) + 'px';
    shadowEl.style.marginLeft = -Math.round(w * 0.39) + 'px';
    // 身后的米白椭圆：跟着动作慢慢变宽变扁（坐着偏圆，趴着偏扁）
    const h = parseFloat(imgs[p].style.height) || 100;
    const pw = Math.min(250, Math.max(170, w * 1.25 + 50));
    const ph = Math.min(200, Math.max(120, h * 1.2 + 40));
    paperEl.style.width = Math.round(pw) + 'px';
    paperEl.style.height = Math.round(ph) + 'px';
    paperEl.style.marginLeft = -Math.round(pw / 2) + 'px';
  }

  // 播放一段连续帧；没画这段帧时退回单张图
  function play(name, t, fallback) {
    const [fr, fps] = ANIM[name];
    const av = fr.filter(has);
    if (!av.length) { setPose(fallback); return false; }
    setPose(av[Math.floor(t * fps) % av.length], false, true);
    return true;
  }
  const hasAnim = (name) => ANIM[name][0].some(has);
  let popRise = false, lastTf = '';
  let popAt = -9, nextBlink = 3, wagUntil = 0;
  let petSaid = false;
  let tailEl = null, tailAmp = 4, tailPhase = 0, tailWig = 0;
  // 尾巴：平时慢慢晃，你在旁边动鼠标或摸它时摇得又快又大，幅度渐变
  function updateTail(dt) {
    if (!tailEl) return;
    const show = (meta.tail.poses || ['sit']).includes(pose);
    tailEl.style.opacity = show ? '1' : '0';
    if (!show) return;
    const excited = now < wagUntil || petting || (act && (act.name === 'pant' || act.name === 'hop'));
    const target = excited ? 18 : asleep ? 0 : 5;
    tailAmp += (target - tailAmp) * Math.min(1, dt * 2.5);
    const k = Math.max(0, (tailAmp - 5) / 13);                // 0 = 平时，1 = 兴奋
    tailPhase += 2 * Math.PI * (0.55 + k * 2.2) * dt;        // 平时约 0.55 次/秒，兴奋约 2.75 次/秒
    const sn = Math.sin(tailPhase);
    tailWig = sn * k;
    // 尾巴往外甩的角度大、往身体里收的角度小（不然尾巴根会露出切口）
    let ang = -(2 + 2 * k) + tailAmp * sn + (meta.tail.bias || 0);
    if (meta.tail.mirror) ang = -ang;                         // 尾巴在左边的狗：方向反过来
    tailEl.style.transform = `translateX(-50%) rotate(${ang.toFixed(2)}deg)`;
  }

  // ---------- 夸夸主人 ----------
  // 她要“经常夸夸主人，简短但暖心”。平时每 8～15 分钟一句（你在用电脑时才说），不重复最近说过的；
  // 早上、晚上、连续忙了很久、摸它的时候各有专属的话。安静模式不说。
  const PRAISE = {
    any: ['你今天也很棒呀', '有你在，我好安心', '你认真的样子真好看', '你已经做得很好啦', '慢慢来，不着急',
      '我最喜欢你了', '你真的好厉害', '辛苦啦，我陪着你', '你笑起来最好看', '今天的你也闪闪发光',
      '能陪着你真开心', '你比你想的更棒', '我一直在这儿哦', '你认真的时候会发光', '做不完也没关系，你已经很努力了',
      '你是世界上最好的主人', '有我在，不孤单', '你的想法真不错', '你超级温柔的', '抱抱你，充充电'],
    morning: ['早安！新的一天，你一定行', '早上好，今天也要好好吃早饭', '早呀，见到你真开心'],
    noon: ['中午啦，记得好好吃饭', '吃饱饱，下午更有力气'],
    evening: ['今天辛苦啦', '忙了一天，你真了不起', '晚上好，可以放松一下了'],
    night: ['夜深了，你已经很努力了', '早点休息，明天的你会更好'],
    longwork: ['你忙了好久啦，起来伸个懒腰吧', '眼睛累了吧？看看远处歇一歇', '喝口水好不好？我等你'],
    pet: ['被你摸摸好幸福', '你的手好温暖', '最喜欢你摸我了'],
    back: ['你回来啦！好想你', '欢迎回来～'],
    water: ['喝口水吧，我陪你～', '该喝水啦，咕嘟咕嘟', '水杯空了吗？去倒一杯吧'],
  };
  let lastWater = 0;   // 开机后先忙够 30 分钟才提醒第一次，之后至少隔 90 分钟

  // ---------- 问问你今天心情怎样（一天最多一次，点一下就好，不点也没关系） ----------
  const askEl = document.getElementById('ask');
  const MOODS = [
    ['开心', () => { start('hop', 0.7, { next: ['pant', 2] }); hearts(3); setTimeout(() => say('太好啦！我也好开心', 3000), 700); }],   // 落地再说，免得气泡挡脸
    ['还行', () => { say('嗯嗯，我陪着你慢慢来', 3200); start('tilt', 2); hearts(1); }],
    ['有点累', () => { say('抱抱你，累了就歇一会儿', 3600); start('belly', 3); bark('whine', { silentText: true }); hearts(4); }],
  ];
  let asking = false, askUntil = 0;
  askEl.querySelector('.q').textContent = '今天心情怎么样呀？';
  for (const [label, fn] of MOODS) {
    const btn = document.createElement('button');
    btn.textContent = label;
    btn.addEventListener('click', (e) => { e.stopPropagation(); closeAsk(); fn(); });
    askEl.querySelector('.opts').appendChild(btn);
  }
  function overAsk() {
    if (!asking) return false;
    const r = askEl.getBoundingClientRect();
    return mouse.x >= r.left - 4 && mouse.x <= r.right + 4 && mouse.y >= r.top - 4 && mouse.y <= r.bottom + 6;
  }
  function closeAsk() { asking = false; askEl.classList.remove('show'); lockZone = 'above'; }
  function moodTick() {
    if (asking) { if (now > askUntil) closeAsk(); return true; }
    if (hour < 10 || hour >= 21 || idleSec > 30 || now < 20 * 60) return false;
    const today = new Date().toDateString();
    let done = '';
    try { done = localStorage.getItem('moodDay') || ''; } catch {}
    if (done === today || Math.random() > 0.02) return false;   // 条件满足后随机过一会儿再问，不显得刻板
    try { localStorage.setItem('moodDay', today); } catch {}
    showAsk();
    return true;
  }
  function showAsk() {
    const b = dogBox();
    bubbleEl.classList.remove('show');
    askEl.classList.add('show');
    askEl.style.top = Math.max(4, b.y0 - askEl.offsetHeight - 6) + 'px';
    asking = true; askUntil = now + 15; lockZone = 'above';
    setPose('tilt');
  }
  function hearts(n) { for (let i = 0; i < n; i++) setTimeout(() => floatFx('heart', mouse.w / 2 - 20 + Math.random() * 40, 110), i * 240); }

  // ---------- 喂零食（右键菜单）：小骨头饼干飞过去，它跳起来接住吃掉。不会饿肚子，喂不喂都行 ----------
  const TREAT = '<svg width="26" height="14" viewBox="0 0 26 14"><path d="M5 2.2a2.6 2.6 0 0 1 4.4 1.6h7.2A2.6 2.6 0 1 1 21 6.9a2.6 2.6 0 1 1-4.4 3.3H9.4A2.6 2.6 0 1 1 5 7.1a2.6 2.6 0 1 1 0-4.9z" fill="#e2b77f" stroke="#a87a4c" stroke-width=".9"/></svg>';
  const fed = [];
  function treat() {
    if (asleep) { asleep = false; }
    if (asking) closeAsk();
    while (fed.length && now - fed[0] > 600) fed.shift();
    if (fed.length >= 3) { say('吃饱饱啦，等会儿再吃～', 2600); start('belly', 2.5); return; }
    fed.push(now);
    act = null;
    bubbleEl.classList.remove('show');
    start('beg', 1.0, { treat: true, next: ['eat', 2.4] });
    const sb = sitBox();
    const el = document.createElement('div');
    el.className = 'treat'; el.innerHTML = TREAT;
    el.style.left = '0px'; el.style.top = '0px';
    fxEl.appendChild(el);
    // 终点对准作揖时的嘴（beg 图的嘴约在图高 31% 处、比中线偏左一点）
    const bi = imgs.beg, bh = bi ? parseFloat(bi.style.height) || sb.h : sb.h;
    const x0 = mouse.w - 30, y0 = 10, x1 = sb.cx + poseDx('beg') * scale - 13 - bh * 0.095, y1 = mouse.h - 22 - bh * 0.69 - 7;
    el.animate([
      { transform: `translate(${x0}px,${y0}px) rotate(0deg) scale(1)` },
      { transform: `translate(${(x0 + x1) / 2}px,${y0 - 8}px) rotate(200deg) scale(1)`, offset: 0.45 },
      { transform: `translate(${x1}px,${y1}px) rotate(370deg) scale(.7)`, opacity: 1, offset: 0.92 },
      { transform: `translate(${x1}px,${y1 + 2}px) rotate(375deg) scale(.3)`, opacity: 0 },
    ], { duration: 950, easing: 'cubic-bezier(.3,.1,.5,1)' }).onfinish = () => el.remove();
  }
  // ---------- 丢球（双击或右键菜单）：球飞出去，它跑去追，叼回来放你面前 ----------
  function throwBall(dir) {
    const el = document.createElement('div');
    el.className = 'ball';
    fxEl.appendChild(el);
    const sb = sitBox(), x0 = sb.cx - 7, y0 = sb.y0 + sb.h * 0.2, x1 = dir > 0 ? mouse.w + 30 : -40;
    el.animate([
      { transform: `translate(${x0}px,${y0}px)` },
      { transform: `translate(${(x0 + x1) / 2}px,${y0 - 70}px)`, offset: 0.45 },
      { transform: `translate(${x1}px,${mouse.h - 40}px)` },
    ], { duration: 700, easing: 'ease-out' }).onfinish = () => el.remove();
  }
  function stepFetch(dt) {
    const a = act;
    const run = (speed, anim) => {
      play(anim, a.t, 'walk1');
      a.acc += facing * speed * dt;
      if (Math.abs(a.acc) >= 1) { const m = Math.trunc(a.acc); a.acc -= m; host.moveBy(m); if (a.phase === 'out') a.out += Math.abs(m); else a.out -= Math.abs(m); }
    };
    if (a.phase === 'throw' && a.t > 0.45) { a.phase = 'out'; a.goal = 220 + Math.random() * 200; a.blocked = false; }
    else if (a.phase === 'out') {
      run(170, 'run');
      if (a.out >= a.goal || a.blocked) { a.phase = 'pick'; a.t0 = a.t; setPose('sniff'); }
    } else if (a.phase === 'pick' && a.t - a.t0 > 0.6) { a.phase = 'back'; facing = -a.dir; a.blocked = false; }
    else if (a.phase === 'back') {
      run(140, 'fetch');
      if (a.out <= 0 || a.blocked) { a.phase = 'give'; a.t0 = a.t; setPose(pick('sitball', 'sit')); bark('happy', { gap: 1 }); say('给你！再扔一次嘛', 2600); hearts(3); }
    } else if (a.phase === 'give' && a.t - a.t0 > 2.4) { a.t = a.dur; }
  }

  // ---------- 专注陪伴（右键菜单）：它趴在旁边安安静静陪你，到点了起来夸你 ----------
  let focus = null;
  const focusEl = document.createElement('div');
  focusEl.id = 'focus';
  document.getElementById('stage').appendChild(focusEl);
  function startFocus(min) {
    if (asking) closeAsk();
    asleep = false; act = null; petting = false;
    focus = { until: now + min * 60, min, shown: -1 };
    bubbleEl.classList.remove('show');
    start('rest', 1e9);
    say(`好，陪你专注 ${min} 分钟～`, 2600);
    focusEl.classList.add('show');
  }
  function stopFocus(done) {
    if (!focus) return;
    const min = focus.min; focus = null;
    focusEl.classList.remove('show');
    act = null;
    if (done) {
      start('stretch', 1.8, { next: ['hop', 0.7, { next: ['pant', 2.2] }] });
      bark('woof', { gap: 1 });
      say('专注完成！你好棒，歇会儿吧', 4200);
      hearts(5);
    } else start('tilt', 1.4);
  }
  function focusTick() {
    const left = Math.max(0, Math.ceil((focus.until - now) / 60));
    if (left !== focus.shown) { focus.shown = left; focusEl.textContent = `陪你专注中 · 还剩 ${left} 分钟`; }
    if (now >= focus.until) stopFocus(true);
  }
  host.onCmd && host.onCmd((c) => {
    if (!ready) return;
    if (c === 'treat') { if (focus) stopFocus(false); treat(); }
    else if (c === 'focus-stop') stopFocus(false);
    else if (c === 'fetch') { if (focus) stopFocus(false); asleep = false; start('fetch', 30); }
    else if (/^focus:\d+$/.test(c)) startFocus(Number(c.split(':')[1]));
  });
  const DREAMS = ['嗯……骨头……', '呼……呼……', '汪……（小声）', '追到了……嘿嘿', '主人……别走……', '小球……我的……', '香香的……', '嘿嘿……抱抱……'];
  const recentPraise = [];
  let nextPraise = 90 + Math.random() * 120, busySince = 0, lastLongwork = -9999;
  function praise(kind) {
    const pool = PRAISE[kind] || PRAISE.any;
    const fresh = pool.filter((t) => !recentPraise.includes(t));
    const t = (fresh.length ? fresh : pool)[Math.floor(Math.random() * (fresh.length || pool.length))];
    recentPraise.push(t); if (recentPraise.length > 12) recentPraise.shift();
    say(t, 3600);
    floatFx('heart', mouse.w / 2 - 8, 110);
  }
  // 陪伴天数：每天第一次见到你时说一句，整十、整百天多冒几颗心
  function daysTick() {
    if (!days || idleSec > 60) return false;
    let said = 0;
    try { said = Number(localStorage.getItem('daysSaid')) || 0; } catch {}
    if (said === days) return false;
    try { localStorage.setItem('daysSaid', String(days)); } catch {}
    const big = days === 7 || days === 30 || days === 52 || days === 99 || days % 100 === 0 || days % 365 === 0;
    say(days === 1 ? '今天是我陪你的第一天，请多多关照' : big ? `第 ${days} 天啦！谢谢你一直陪着我` : `今天是我陪你的第 ${days} 天`, 4200);
    for (let i = 0; i < (big ? 5 : 2); i++) setTimeout(() => floatFx('heart', mouse.w / 2 - 20 + Math.random() * 40, 110), i * 260);
    bark('happy', { gap: 1 });
    nextPraise = Math.max(nextPraise, now + 5 * 60);
    return true;
  }
  function praiseTick() {
    if (quiet || asleep || act || petting || bridge || asking) return;
    if (daysTick()) return;
    // 连续在用电脑（中间没离开超过 5 分钟）
    if (idleSec > 300) busySince = now;
    if (remind && now - busySince > 50 * 60 && now - lastLongwork > 45 * 60) { lastLongwork = now; praise('longwork'); nextPraise = now + 8 * 60; return; }
    if (remind && idleSec < 60 && now - busySince > 30 * 60 && now - lastWater > 90 * 60) { lastWater = now; praise('water'); start('tilt', 2); nextPraise = now + 8 * 60; return; }
    if (moodTick()) return;
    if (now < nextPraise || idleSec > 60) return;
    nextPraise = now + (8 + Math.random() * 7) * 60;
    const h = hour;
    const kind = Math.random() < 0.35 ? (h >= 5 && h < 10 ? 'morning' : h >= 11 && h < 14 ? 'noon' : h >= 18 && h < 22 ? 'evening' : h >= 22 || h < 5 ? 'night' : 'any') : 'any';
    praise(kind);
  }

  // ---------- 叫声 ----------
  // dog.json 的 sounds：{ 事件: [文件名...] }，文件放在 dogs/<狗>/sounds/。
  // 右键「声音」可关、可调音量；安静模式不出声；晚上 22 点后音量减半、23 点后只留打呼噜。
  let soundCfg = { on: true, vol: 0.3 }, lastSound = -9;
  const soundLast = {};
  function bark(ev, opts) {
    const list = (meta.sounds || {})[ev];
    if (!list || !list.length || !soundCfg.on || quiet) return;
    const late = hour >= 23 || hour < 7;
    if (late && ev !== 'snore') return;
    const gap = (opts && opts.gap) || 2.5;
    if (now - lastSound < 0.9 || now - (soundLast[ev] || -99) < gap) return;
    lastSound = now; soundLast[ev] = now;
    const file = list[Math.floor(Math.random() * list.length)];
    const a = new Audio(dogDir + '/sounds/' + file);
    a.volume = Math.max(0, Math.min(1, soundCfg.vol * (hour >= 22 || late ? 0.5 : 1) * ((opts && opts.k) || 1)));
    a.play().catch(() => {});
    // 嘤嘤叫的时候，气泡里也冒出“嘤嘤嘤～”（正在说别的话就不打断）
    if (/^whine/.test(file) && !(opts && opts.silentText) && !bubbleEl.classList.contains('show')) say(Math.random() < 0.6 ? '嘤嘤嘤～' : '嘤～', 1500);
    return file;
  }

  // ---------- 小特效 ----------
  const HEART = '<svg width="16" height="14" viewBox="0 0 18 16"><path d="M9 15C4 11 1 8.4 1 5.2 1 2.8 2.9 1 5.1 1 6.6 1 8 1.8 9 3.1 10 1.8 11.4 1 12.9 1 15.1 1 17 2.8 17 5.2 17 8.4 14 11 9 15z" fill="#f2a0a8" fill-opacity=".9"/></svg>';
  function floatFx(kind, x, y, txt) {
    const el = document.createElement('div');
    el.className = kind;
    if (kind === 'heart') el.innerHTML = HEART; else el.textContent = txt;
    el.style.left = x + 'px'; el.style.top = y + 'px';
    fxEl.appendChild(el);
    const dx = (Math.random() - 0.5) * 30;
    el.animate([
      { transform: 'translate(0,0) scale(.6)', opacity: 0 },
      { transform: `translate(${dx * 0.3}px,-12px) scale(1)`, opacity: 1, offset: 0.2 },
      { transform: `translate(${dx}px,-55px) scale(1.05)`, opacity: 0 },
    ], { duration: kind === 'zz' ? 2600 : 1600, easing: 'ease-out' }).onfinish = () => el.remove();
  }
  let bubbleTimer = 0;
  function say(t, ms) {
    bubbleEl.textContent = t;
    // 气泡贴着头顶：跟着当前姿势的高矮和左右位置走，不跑出窗口
    if (ready) {
      bubbleEl.style.fontSize = '';
      if (bubbleEl.offsetWidth > mouse.w - 8) bubbleEl.style.fontSize = '12px';   // 太长的话字小一号，不被窗口切掉
      const b = dogBox(bridge && has(bridge.target) ? bridge.target : pose), w = bubbleEl.offsetWidth || 120;
      bubbleEl.style.top = Math.max(4, b.y0 - 26) + 'px';
      bubbleEl.style.left = Math.min(mouse.w - w / 2 - 4, Math.max(w / 2 + 4, b.cx)) + 'px';
    }
    bubbleEl.classList.add('show');
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => bubbleEl.classList.remove('show'), ms || 2600);
  }

  // ---------- 状态 ----------
  let now = 0, last = performance.now();
  let mouse = { x: -999, y: -999, w: 260, h: 260 };
  let idleSec = 0, quiet = false, hour = 12, days = 0, remind = true;
  let act = null;                  // 正在做的动作
  let cooldown = 0;
  let headHold = 0, pawHold = 0, aboveHold = 0, nearHold = 0;
  let happy = 0, petting = false, nextHeart = 0;
  let lockZone = null;
  let asleep = false, awaySince = null, sleepSwap = 0, peakIdle = 0, napEnd = 0, nextDream = 0;
  let nextIdle = 15 + Math.random() * 20;
  let lastBedtime = -9999;
  let circle = { sum: 0, ang: null, t0: 0 };
  let wiggle = { flips: 0, lastDir: 0, t0: 0 };
  let lastMouse = { x: 0, y: 0 }, lastFar = true;

  function dogBox(p = pose) {
    const im = imgs[p] || imgs[pose];
    const w = parseFloat(im.style.width) || 100, h = parseFloat(im.style.height) || 100;
    const cx = mouse.w / 2 + poseDx(p) * scale, bottom = mouse.h - 22;
    return { x0: cx - w / 2, x1: cx + w / 2, y0: bottom - h, y1: bottom, w, h, cx };
  }
  function sitBox() {
    const w = parseFloat(imgs.sit.style.width), h = parseFloat(imgs.sit.style.height);
    const cx = mouse.w / 2, bottom = mouse.h - 22;
    return { x0: cx - w / 2, y0: bottom - h, w, h, cx };
  }
  const relTo = (b) => ({ u: (mouse.x - b.x0) / b.w, v: (mouse.y - b.y0) / b.h });

  // 动作表：每个动作 = 持续时间 + 每帧回调（可选）
  function start(name, dur, opts) {
    act = Object.assign({ name, t: 0, dur }, opts || {});
    petting = false;
    const S = ACTS[name];
    if (S && S.enter) S.enter(act);
  }
  function endAct() {
    const a = act; act = null; cooldown = now + 0.8; flipFront = 1;
    if (a && a.next) { const n = a.next; start(n[0], n[1], n[2]); return; }
    if (!asleep) setPose('sit');
  }

  const ACTS = {
    hop: { enter: () => { if (has('jump1')) { facing = mouse.x >= mouse.w / 2 ? 1 : -1; setPose('jump1'); } else setPose(pick('pant', 'sit')); bark('woof'); } },
    tilt: { enter: () => { setPose('tilt'); } },
    pet: {},
    belly: { enter: () => { setPose(pick('kick1', 'belly')); bark('happy'); floatFx('heart', mouse.w / 2 - 8, 120); } },
    roll: { enter: () => setPose('sit') },
    shake: { enter: (a) => { const ps = has('shake1') ? (meta.shakeFramesPaw || 'left') : meta.pawSide; flipFront = (ps === 'right') === (a.side > 0) ? 1 : -1; setPose(pick('shake1', 'shake')); say('握手！', 1500); } },
    beg: { enter: (a) => { setPose('beg'); if (a.treat) return; bark('whine', { silentText: true }); say(Math.random() < 0.5 ? '拜托拜托～' : '嘤嘤嘤～', 1800); floatFx('heart', mouse.w / 2 - 8, 110); } },
    playbow: { enter: (a) => { facing = a.dir || facing; setPose('playbow'); bark('woof', { gap: 1.5 }); say(a.msg || '来玩嘛！', 1800); } },
    stretch: { enter: () => setPose('stretch') },
    scratch: { enter: () => setPose('scratch') },
    yawn: { enter: () => { setPose('yawn'); bark('yawn'); } },
    shakeoff: { enter: () => { setPose('shakeoff'); bark('shake'); } },
    sniff: { enter: () => { setPose('sniff'); bark('sniff', { gap: 8, k: 0.7 }); } },
    lick: { enter: () => { setPose(pick('lick', 'rest')); bark('lick', { gap: 10, k: 0.6 }); } },
    rest: { enter: () => setPose(pick('rest', 'sleep')) },
    pant: { enter: () => { setPose(pick('pant', 'sit')); bark('pant', { gap: 6, k: 0.8 }); } },
    ball: { enter: () => { setPose('ball'); bark('woof'); say('我们来玩球吧？', 2200); } },
    chase: { enter: () => setPose(pick('chase', 'sit')) },
    walk: { enter: (a) => { facing = a.dir; a.dist = 0; } },
    land: { enter: () => { setPose(pick('crouch', 'sit'), true); } },
    fetch: { enter: (a) => {
      a.dir = a.dir || (Math.random() < 0.5 ? -1 : 1); a.phase = 'throw'; a.out = 0; a.acc = 0;
      facing = a.dir; setPose('playbow'); bark('woof', { gap: 1 });
      throwBall(a.dir);
    } },
    eat: { enter: () => {
      setPose(pick('pant', 'sit')); bark('eat', { gap: 0.5 });
      setTimeout(() => say(['好吃！谢谢你～', '嘎嘣脆～', '你给的最好吃了', '还想要……嘿嘿'][Math.floor(Math.random() * 4)], 2600), 350);
      hearts(3);
    } },
  };

  function detectCircle() {
    const b = sitBox();
    const cx = b.cx, cy = b.y0 + b.h * 0.5;
    const dx = mouse.x - cx, dy = mouse.y - cy, r = Math.hypot(dx, dy);
    if (r < 35 || r > 240) { circle.sum = 0; circle.ang = null; return false; }
    const a = Math.atan2(dy, dx);
    if (circle.ang === null) { circle.ang = a; circle.t0 = now; circle.sum = 0; return false; }
    let d = a - circle.ang;
    if (d > Math.PI) d -= 2 * Math.PI;
    if (d < -Math.PI) d += 2 * Math.PI;
    circle.ang = a;
    if (circle.sum && Math.sign(d) !== Math.sign(circle.sum) && Math.abs(d) > 0.15) { circle.sum = d; circle.t0 = now; return false; }
    circle.sum += d;
    if (now - circle.t0 > 3) { circle.sum = d; circle.t0 = now; }
    if (Math.abs(circle.sum) > Math.PI * 1.8) { circle.sum = 0; circle.ang = null; return true; }
    return false;
  }
  // 鼠标在狗狗附近左右快速晃：邀玩
  function detectWiggle(dx) {
    const b = sitBox();
    const near = Math.abs(mouse.x - b.cx) < 160 && mouse.y > b.y0 - 60 && mouse.y < b.y0 + b.h + 20;
    if (!near || Math.abs(dx) < 6) { if (now - wiggle.t0 > 1.2) wiggle.flips = 0; return false; }
    const dir = Math.sign(dx);
    if (dir !== wiggle.lastDir) {
      if (now - wiggle.t0 > 1.2) wiggle.flips = 0;
      wiggle.flips++; wiggle.lastDir = dir; wiggle.t0 = now;
    }
    if (wiggle.flips >= 5) { wiggle.flips = 0; return true; }
    return false;
  }

  function goToSleep() {
    asleep = true; awaySince = now - idleSec; peakIdle = idleSec;
    napEnd = now + (12 + Math.random() * 13) * 60;   // 你回来接着忙时，它自己睡 12～25 分钟再醒
    nextDream = now + (3 + Math.random() * 3) * 60;
    const night = hour >= 23 || hour < 6;
    setPose(night ? pick('curl', 'sleep') : pick('sleep', 'curl', 'sidesleep'));
    sleepSwap = now + 90 + Math.random() * 120;
  }
  function wakeUp() {
    const longAway = now - (awaySince || now) > 300;
    asleep = false;
    if (longAway) {
      if (hour >= 5 && hour < 11) praise('morning'); else praise('back');
      bark('woof', { gap: 1 });
      floatFx('heart', mouse.w / 2 - 8, 110);
      // 真狗醒来：伸懒腰 → 抖抖毛 → 开心哈气
      start('stretch', 1.8, { next: ['shakeoff', 1.1, { next: ['pant', 2.2] }] });
    } else {
      floatFx('spark', mouse.w / 2 + 28, 110, '!');
      start('tilt', 1.6);
    }
  }

  // 闲着的时候：真狗会做的事
  function idleBehavior() {
    const night = hour >= 22 || hour < 6;
    const table = [
      ['walk', quiet ? 0 : 26], ['sniff', 10], ['scratch', 8], ['yawn', night ? 14 : 6], ['stretch', 6],
      ['shakeoff', 5], ['lick', 6], ['rest', 10], ['tilt', 6], ['chase', quiet ? 0 : 4], ['ball', quiet ? 0 : 4], ['pant', 5],
      ['beg', quiet || hour >= 23 || hour < 7 ? 0 : 3],   // 偶尔自己来撒个娇：作揖、嘤嘤、冒颗心
    ];
    let sum = table.reduce((s, x) => s + x[1], 0), r = Math.random() * sum;
    let name = 'tilt';
    for (const [n, w] of table) { r -= w; if (r <= 0) { name = n; break; } }
    if (name === 'walk') {
      const dir = Math.random() < 0.5 ? -1 : 1;
      const trot = Math.random() < 0.3;
      start('walk', trot ? 1.2 + Math.random() * 1.5 : 2 + Math.random() * 4, { dir, trot, speed: trot ? 110 : 38 + Math.random() * 20, next: Math.random() < 0.4 ? ['sniff', 2.2] : null });
    } else if (name === 'sniff') start('sniff', 2.5);
    else if (name === 'scratch') start('scratch', 2.2);
    else if (name === 'yawn') start('yawn', 1.6);
    else if (name === 'stretch') start('stretch', 2.4);
    else if (name === 'shakeoff') start('shakeoff', 1.2);
    else if (name === 'lick') start('lick', 3.5);
    else if (name === 'rest') start('rest', 12 + Math.random() * 25);
    else if (name === 'tilt') start('tilt', 2);
    else if (name === 'chase') start('chase', 2.2);
    else if (name === 'ball') start('ball', 6);
    else if (name === 'beg') start('beg', 2.4);
    else start('pant', 3);
  }

  function step(dt) {
    if (!ready) return;
    const b = dogBox();
    const r = relTo(b);
    const overDog = r.u > 0.1 && r.u < 0.9 && r.v > 0.05 && r.v < 1.0;
    host.overDog(overDog || overAsk());
    // 被抱着（拖动窗口）：悬在半空，偶尔踢踢腿
    if (downAt && downAt.dragging) { if (has('held1')) play('held', now - downAt.t0, 'sit'); return; }
    const mdx = mouse.x - lastMouse.x, mdy = mouse.y - lastMouse.y;
    const moved = Math.abs(mdx) + Math.abs(mdy) > 1;
    lastMouse = { x: mouse.x, y: mouse.y };

    // —— 专注陪伴：只安静趴着，别的都不做 ——
    if (focus) { focusTick(); if (focus && !act) start('rest', 1e9); return; }

    // —— 睡觉 / 醒来 ——
    const night = hour >= 23 || hour < 6;
    if (!asleep && !act && !petting && idleSec > (night ? 90 : 240)) goToSleep();
    // 睡着时很安静：你只是动动鼠标不会吵醒它，点它一下才醒；离开 10 分钟以上回来，它会醒来迎接你
    if (asleep) {
      peakIdle = Math.max(peakIdle, idleSec);
      if (idleSec < 1.5) {
        if (peakIdle > 600) { wakeUp(); return; }
        peakIdle = 0;
        if (now > napEnd && !(hour >= 23 || hour < 6)) {
          asleep = false; start('stretch', 1.8, { next: ['tilt', 1.4] }); return;
        }
      }
      if (now > sleepSwap) { sleepSwap = now + 90 + Math.random() * 150; setPose(pick(...['sleep', 'curl', 'sidesleep'].sort(() => Math.random() - 0.5))); }
      if (Math.random() < dt / 45) bark('snore', { gap: 30, k: 0.45 });
      if (Math.random() < dt / 3.5) floatFx('zz', mouse.w / 2 + 34, 150, Math.random() < 0.5 ? 'z' : 'Z');
      if (now > nextDream) {   // 偶尔说句梦话
        nextDream = now + (4 + Math.random() * 4) * 60;
        say(DREAMS[Math.floor(Math.random() * DREAMS.length)], 2800);
      }
      return;
    }

    // —— 动作进行中 ——
    if (act) {
      act.t += dt;
      const n = act.name;
      if (n === 'walk') {
        if (act.trot && hasAnim('run')) play('run', act.t, 'walk1');   // 偶尔小跑一段
        else setPose(['walk1', 'walk2', 'walk3', 'walk4'][Math.floor(act.t * 7) % 4]);
        const ease = Math.max(0, Math.min(1, act.t / 0.3, (act.dur - act.t) / 0.3));   // 起步、停下都渐变
        const dx = bridge ? 0 : act.dir * act.speed * ease * dt;
        act.acc = (act.acc || 0) + dx;
        if (Math.abs(act.acc) >= 1) { const m = Math.trunc(act.acc); act.acc -= m; host.moveBy(m); }
        if (act.blocked) act.t = act.dur;
      }
      if (n === 'fetch') stepFetch(dt);
      if (n === 'follow') {
        // 追着鼠标走（邀玩之后）
        const gx = mouse.x - mouse.w / 2;
        if (Math.abs(gx) > 40) {
          facing = gx > 0 ? 1 : -1;
          if (!play('run', act.t, 'walk1')) setPose(['walk1', 'walk2', 'walk3', 'walk4'][Math.floor(act.t * 9) % 4]);
          act.acc = (act.acc || 0) + facing * (hasAnim('run') ? 130 : 90) * dt;
          if (Math.abs(act.acc) >= 1) { const m = Math.trunc(act.acc); act.acc -= m; host.moveBy(m); }
        } else { setPose(pick('pant', 'sit')); if (act.t > 2) act.t = act.dur; }
      }
      if (n === 'roll' && act.t > 0.55 && act.t <= 0.85) setPose(pick('kick1', 'belly'));
      if (n === 'roll' && act.t > 0.85 || n === 'belly') play('kick', act.t, 'belly');
      // 开心蹦一下（侧面，像真狗）：压低蓄力 → 后腿一蹬 → 腾空舒展 → 前爪先着地。等过渡姿势走完再开始计时
      if (n === 'hop' && has('jump1')) {
        if (bridge) { act.tb = null; act.dur = act.t + 1; }
        else {
          if (act.tb == null) { act.tb = act.t; act.dur = act.t + 0.8; }
          const lt = act.t - act.tb;
          act.lt = lt;
          setPose(lt < 0.16 ? 'jump1' : lt < 0.3 ? 'jump2' : lt < 0.55 ? 'jump3' : 'jump4', false, true);
        }
      }
      if (n === 'pant' || (n === 'hop' && !has('jump1') && act.t > 0.5)) play('pant', act.t, 'pant');
      if (n === 'scratch') play('scratch', act.t, 'scratch');
      if (n === 'shakeoff') play('shakeoff', act.t, 'shakeoff');
      if (n === 'shake' && act.t > 0.35 && act.t < act.dur - 0.3) play('shake', act.t, 'shake');
      if (n === 'chase') play('chase', act.t, 'chase');
      if (n === 'belly' || (n === 'roll' && act.t > 0.55)) {
        if (overDog && moved) {
          if (now > nextHeart) { nextHeart = now + 0.7; floatFx('heart', mouse.x - 8, mouse.y - 18); }
          if (act.t > act.dur - 0.6 && act.t < 15) act.dur += dt;   // 一直揉肚子就一直躺着
        }
      }
      if (n === 'ball' && overDog && act.t > 0.5 && !act.got) {
        act.got = true; act.t = act.dur - 0.1;
        floatFx('heart', mouse.w / 2 - 8, 110);
        act.next = ['fetch', 30];
      }
      if (n === 'rest' && (overDog || (moved && Math.abs(mouse.x - mouse.w / 2) < 120 && mouse.y > 40))) {
        if (!act.looked) { act.looked = true; act.t = Math.max(act.t, act.dur - 1.2); act.next = ['tilt', 1.6]; }
      }
      if (act && act.t >= act.dur) endAct();
      return;
    }

    if (now < cooldown) return;
    if (asking) { if (now > askUntil) closeAsk(); return; }   // 问心情时不做别的，免得你去点按钮时它跑开

    // —— 鼠标互动 ——
    if (detectCircle()) { start('roll', 4.5); return; }
    if (detectWiggle(mdx)) {
      start('playbow', 1.4, { dir: mouse.x > mouse.w / 2 ? 1 : -1, next: ['follow', 6] });
      return;
    }

    const sb = sitBox();
    const rs = relTo(sb);
    const head = meta.headBox || [0.18, 0, 0.82, 0.42];
    const inHead = rs.u >= head[0] && rs.u <= head[2] && rs.v >= head[1] && rs.v <= head[3];
    const inPaw = rs.v > 0.62 && rs.v < 1.0 && rs.u > 0.05 && rs.u < 0.95;
    const inAbove = rs.u > 0.15 && rs.u < 0.85 && rs.v < -0.02 && rs.v > -0.7;
    const zone = inHead ? 'head' : inPaw ? 'paw' : inAbove ? 'above' : null;
    if (lockZone && zone !== lockZone) lockZone = null;
    headHold = inHead ? headHold + dt : 0;
    pawHold = inPaw && lockZone !== 'paw' ? pawHold + dt : 0;
    aboveHold = inAbove && lockZone !== 'above' ? aboveHold + dt : 0;

    if (pawHold > 0.45) { pawHold = 0; lockZone = 'paw'; start('shake', 2.4, { side: rs.u >= 0.5 ? 1 : -1 }); return; }
    if (aboveHold > 0.8) { aboveHold = 0; lockZone = 'above'; start('beg', 3.0); return; }

    // 鼠标从远处靠近：好奇歪头
    const dist = Math.hypot(mouse.x - sb.cx, mouse.y - (sb.y0 + sb.h / 2));
    if (dist > 220) lastFar = true;
    if (lastFar && dist < 110 && !inHead) { lastFar = false; start('tilt', 1.5); return; }

    // 摸头
    const wantPet = headHold > 0.3;
    if (wantPet && !petting) { petting = true; setPose('pet'); nextHeart = now + 0.25; bark('happy', { gap: 6 }); }
    if (!wantPet && petting) { petting = false; petSaid = false; setPose('sit'); }
    if (petting) {
      happy += dt;
      if (hasAnim('rub')) play('rub', happy, 'pet');
      if (happy > 2.5 && !petSaid) { petSaid = true; if (Math.random() < 0.6) praise('pet'); }
      if (now > nextHeart) { nextHeart = now + 1.2; floatFx('heart', sb.cx - 8 + (Math.random() - 0.5) * 36, sb.y0 - 4); }
      if (happy > 5) { happy = 0; start('belly', 5); say('肚肚也要摸～', 2200); return; }
      return;
    }
    happy = Math.max(0, happy - dt * 0.1);

    // —— 坐着时：你在旁边动鼠标它就摇尾巴，平时会眨眼 ——
    if (moved && dist < 200) wagUntil = now + 1.8;
    if (pose === 'sit' || pose === 'blink') {
      let p = 'sit';
      if (now > nextBlink + 0.16) nextBlink = now + 2.5 + Math.random() * 4.5;
      else if (now > nextBlink && has('blink') && p === 'sit') p = 'blink';
      setPose(p, false, true);
    }

    praiseTick();

    // —— 自己找点事做 ——
    if (now > nextIdle) {
      nextIdle = now + (quiet ? 60 + Math.random() * 90 : 18 + Math.random() * 40);
      idleBehavior();
      return;
    }
    if (!quiet && hour >= 23 && now - lastBedtime > 1800) {
      lastBedtime = now; start('yawn', 1.6); say('很晚啦，早点睡好不好～', 3200);
    }
  }

  // ---------- 每帧画面（呼吸、摇摆、蹦跳） ----------
  function render() {
    let sx = 1, sy = 1, rot = 0, ty = 0, tx = 0;
    const br = Math.sin(now * (asleep ? 1.3 : 2.4));
    sy = 1 + br * (asleep ? 0.02 : 0.012); sx = 1 - br * 0.006;
    if (petting) rot = Math.sin(now * 2.2) * 3 + (mouse.x - mouse.w / 2) / mouse.w * 6;
    if (act) {
      const t = act.t, n = act.name;
      if (n === 'hop') ty = has('jump1') ? (act.lt > 0.16 && act.lt < 0.72 ? -Math.sin((act.lt - 0.16) / 0.56 * Math.PI) * 30 : 0) : -Math.sin(Math.min(1, t / 0.7) * Math.PI) * 14;
      if (n === 'roll') {
        if (t < 0.55) { rot = (t / 0.55) * 200; ty = -Math.sin((t / 0.55) * Math.PI) * 16; }
        else if (t < 0.85) rot = 200 + ((t - 0.55) / 0.3) * 160;
        else rot = Math.sin(now * 7) * 4;
      }
      if (n === 'belly') rot = Math.sin(now * 7) * (hasAnim('kick') ? 1.5 : 4);
      if (n === 'shake') rot = (t > 0.3 && t < act.dur - 0.4 ? Math.sin(t * 14) * 3 : 0);
      if (n === 'beg') ty = -Math.abs(Math.sin(t * 6)) * 7;
      if (n === 'walk' || n === 'follow') {
        const running = pose.startsWith('run');
        ty = running ? -Math.abs(Math.sin(t * Math.PI / 0.3)) * 6 : -Math.abs(Math.sin(t * 14)) * 2.5;
      }
      if (n === 'shakeoff') { const a = hasAnim('shakeoff') ? 0.5 : 1; tx = Math.sin(t * 60) * 2.5 * a; rot = Math.sin(t * 50) * 3 * a; }
      if (n === 'scratch') ty = Math.sin(t * 40) * 1.2;
      if (n === 'chase' && !hasAnim('chase')) { facing = Math.floor(t / 0.32) % 2 ? -1 : 1; ty = -Math.abs(Math.sin(t * Math.PI / 0.32)) * 4; }
      if (n === 'playbow') { rot = Math.sin(t * 10) * 1.5; }
      if (n === 'tilt') rot = Math.sin(Math.min(1, t / 0.4) * Math.PI / 2) * -2;
      if (n === 'ball') ty = -Math.abs(Math.sin(t * 3)) * 3;
      if (n === 'pant') sy *= 1 + Math.sin(now * 16) * 0.008;
    }
    if (tailEl && tailEl.style.opacity === '1') rot += tailWig * 1.2;   // 摇尾巴时屁股跟着轻扭
    // 跨大类换姿势前先压低身体
    if (bridge && bridge.dipAt !== null) { const e = Math.min(1, (now - bridge.dipAt) / bridge.dip); sy *= 1 - 0.1 * e * e; sx *= 1 + 0.05 * e * e; }
    // 换动作时轻轻压一下再弹回，像真的落地、起身
    const k = (now - popAt) / 0.32;
    if (k >= 0 && k < 1) {
      if (popRise) { const e = Math.cos(k * Math.PI * 1.5) * (1 - k); sy *= 1 - 0.1 * e; sx *= 1 + 0.05 * e; }
      else { const e = Math.sin(k * Math.PI * 2) * (1 - k); sy *= 1 - 0.07 * e; sx *= 1 + 0.05 * e; }
    }
    const base = pose.replace(/\d+$/, '');
    const isSide = SIDE.has(pose) || SIDE.has(base);
    const left = faceLeft.has(pose) || faceLeft.has(base);
    const flip = isSide ? facing * (left ? -1 : 1) : (base === 'shake' ? flipFront : 1);
    dogEl.style.transformOrigin = act && (act.name === 'roll' && act.t < 0.85) ? '50% 70%' : '50% 100%';
    const tf = `translate(${tx.toFixed(1)}px,${ty.toFixed(1)}px) rotate(${rot.toFixed(2)}deg) scale(${(sx * flip).toFixed(3)}, ${sy.toFixed(3)})`;
    if (tf !== lastTf) { dogEl.style.transform = tf; lastTf = tf; }        // 没变化就不动画面
  }

  // 省电：没在做动作、鼠标也不在旁边时，每秒只画约 12 次（呼吸够用）
  function calm() {
    if (focus && !bridge && !downAt && now - popAt > 0.4) return true;   // 专注时趴着不动，也省电
    if (act || petting || downAt || bridge || now < wagUntil || now - popAt < 0.4) return false;
    return mouse.x < -60 || mouse.y < -60 || mouse.x > mouse.w + 60 || mouse.y > mouse.h + 60 || asleep;
  }
  function frame() {
    const t = performance.now();
    const dt = Math.min(0.12, (t - last) / 1000);
    last = t; now += dt;
    try { stepBridge(); step(dt); updateTail(dt); } catch (e) { console.error(e); }
    if (ready) render();
    // 静止时不空转：约 80 毫秒才画一次；有动作或鼠标在旁边时跟着屏幕刷新
    if (ready && calm()) setTimeout(frame, 80); else requestAnimationFrame(frame);
  }

  // ---------- 鼠标：点一下、拖动、双击、右键 ----------
  let downAt = null, lastClick = 0;
  window.addEventListener('mousedown', (e) => { if (e.button === 0 && !askEl.contains(e.target)) downAt = { x: e.screenX, y: e.screenY }; });
  window.addEventListener('mousemove', (e) => {
    if (downAt && !downAt.dragging && Math.hypot(e.screenX - downAt.x, e.screenY - downAt.y) > 4) {
      downAt.dragging = true; host.dragStart();
      if (asleep) { asleep = false; }
      act = null; downAt.t0 = now;
      if (has('held1')) { setPose('held1', true); say(Math.random() < 0.5 ? '哇，飞起来啦～' : '抱抱！', 1600); } else setPose('sit');
    }
  });
  window.addEventListener('mouseup', () => {
    if (downAt && downAt.dragging) { host.dragEnd(); start('land', 0.35, { next: ['shakeoff', 1.1] }); }
    else if (downAt && focus) { say(`还剩 ${focus.shown} 分钟，加油～`, 2000); floatFx('heart', mouse.w / 2 - 8, 110); }
    else if (downAt) {
      const dbl = now - lastClick < 0.35; lastClick = now;
      if (asleep) { asleep = false; start('yawn', 1.4, { next: ['tilt', 1.4] }); }
      else if (dbl) start('fetch', 30);
      else if (!act || act.name === 'rest') { start('hop', 0.7, { next: ['pant', 1.6] }); floatFx('heart', mouse.w / 2 - 8, 80); }
    }
    downAt = null;
  });
  window.addEventListener('contextmenu', (e) => { e.preventDefault(); host.menu(); });

  host.onDog((d) => loadDog(d));
  host.onTick((d) => {
    mouse = { x: d.x, y: d.y, w: d.w, h: d.h };
    idleSec = d.idle; quiet = d.quiet; hour = d.hour; if (d.days) days = d.days; if ('remind' in d) remind = d.remind;
    if (d.sound) soundCfg = d.sound;
    if (act && act.name === 'walk' && d.edge && Math.sign(d.edge) === act.dir) act.blocked = true;
    if (act && act.name === 'fetch' && d.edge && Math.sign(d.edge) === facing) act.blocked = true;
  });
  // 调试用：在开发者工具里 __dog.start('walk', 3, {dir: 1, speed: 40})
  window.__dog = { start, praise, treat, ask: showAsk, focus: startFocus, stopFocus, state: () => ({ pose, act: act && act.name, asleep, facing, bridge: bridge && bridge.queue.join(',') }) };
  requestAnimationFrame(frame);
})();
