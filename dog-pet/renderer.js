// 了了的狗狗 —— 行为与动画
(function () {
  'use strict';
  const SIT_H = 120;               // 坐着时的高度（像素），想再小改这里
  const POSES = ['sit', 'pet', 'belly', 'shake', 'beg', 'sleep'];
  const dogEl = document.getElementById('dog');
  const fxEl = document.getElementById('fx');
  const shadowEl = document.getElementById('shadow');
  const bubbleEl = document.getElementById('bubble');

  const imgs = {};
  let scale = 1;
  let meta = {};
  let pose = 'sit';
  let mirror = 1;                  // 1 原样，-1 左右翻转
  let ready = false;

  // ---------- 载入狗狗 ----------
  function loadDog(d) {
    meta = d.meta || {};
    dogEl.innerHTML = '';
    let pending = POSES.length;
    for (const p of POSES) {
      const im = new Image();
      im.src = d.dir + '/' + p + '.png';
      im.style.opacity = p === 'sit' ? '1' : '0';
      im.onload = im.onerror = () => { if (--pending === 0) layout(); };
      dogEl.appendChild(im);
      imgs[p] = im;
    }
  }
  function layout() {
    scale = SIT_H / (imgs.sit.naturalHeight || SIT_H);
    for (const p of POSES) {
      const im = imgs[p];
      im.style.width = Math.round((im.naturalWidth || 100) * scale) + 'px';
      im.style.height = Math.round((im.naturalHeight || 100) * scale) + 'px';
    }
    ready = true;
    setPose('sit');
  }
  function setPose(p) {
    if (!imgs[p]) return;
    pose = p;
    for (const q of POSES) imgs[q].style.opacity = q === p ? '1' : '0';
    const w = parseFloat(imgs[p].style.width) || 100;
    shadowEl.style.width = Math.round(w * 0.8) + 'px';
    shadowEl.style.marginLeft = -Math.round(w * 0.4) + 'px';
  }

  // ---------- 小特效 ----------
  const HEART = '<svg width="18" height="16" viewBox="0 0 18 16"><path d="M9 15C4 11 1 8.4 1 5.2 1 2.8 2.9 1 5.1 1 6.6 1 8 1.8 9 3.1 10 1.8 11.4 1 12.9 1 15.1 1 17 2.8 17 5.2 17 8.4 14 11 9 15z" fill="#f2a0a8" fill-opacity=".85"/></svg>';
  function floatFx(kind, x, y, txt) {
    const el = document.createElement('div');
    el.className = kind;
    if (kind === 'heart') el.innerHTML = HEART; else el.textContent = txt;
    el.style.left = x + 'px'; el.style.top = y + 'px';
    fxEl.appendChild(el);
    const dx = (Math.random() - 0.5) * 30;
    const dur = kind === 'zz' ? 2600 : 1600;
    el.animate([
      { transform: 'translate(0,0) scale(.6)', opacity: 0 },
      { transform: `translate(${dx * 0.3}px,-14px) scale(1)`, opacity: 1, offset: 0.2 },
      { transform: `translate(${dx}px,-60px) scale(1.05)`, opacity: 0 },
    ], { duration: dur, easing: 'ease-out' }).onfinish = () => el.remove();
  }
  let bubbleTimer = 0;
  function say(t, ms) {
    bubbleEl.textContent = t;
    bubbleEl.classList.add('show');
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => bubbleEl.classList.remove('show'), ms || 2600);
  }

  // ---------- 状态机 ----------
  let now = 0, last = performance.now();
  let mouse = { x: -999, y: -999, w: 260, h: 260 };
  let idleSec = 0, quiet = false, hour = 12;
  let act = null;                   // { name, t, dur }
  let cooldown = 0;
  let headHold = 0, pawHold = 0, aboveHold = 0, bellyRub = 0;
  let happy = 0, petting = false, nextHeart = 0;
  let lockZone = null;
  let asleep = false, awaySince = null;
  let nextTrick = 300 + Math.random() * 300;
  let lastBedtime = -9999;
  let circle = { sum: 0, ang: null, t0: 0 };

  function dogBox() {
    // 当前姿势图片在窗口里的矩形
    const im = imgs[pose];
    const w = parseFloat(im.style.width), h = parseFloat(im.style.height);
    const cx = mouse.w / 2, bottom = mouse.h - 18;
    return { x0: cx - w / 2, x1: cx + w / 2, y0: bottom - h, y1: bottom, w, h, cx };
  }
  function rel(b) { return { u: (mouse.x - b.x0) / b.w, v: (mouse.y - b.y0) / b.h }; }
  const inBox = (r, a) => r.u >= a[0] && r.u <= a[2] && r.v >= a[1] && r.v <= a[3];

  function start(name, dur, opts) {
    act = Object.assign({ name, t: 0, dur }, opts || {});
    petting = false;
    if (name === 'roll') { say('打个滚～'); }
    if (name === 'belly') { setPose('belly'); floatFx('heart', mouse.w / 2 - 9, 90); }
    if (name === 'shake') {
      const wantRight = act.side > 0;
      mirror = (meta.pawSide === 'right') === wantRight ? 1 : -1;
      setPose('shake'); say('握手！', 1600);
    }
    if (name === 'beg') { setPose('beg'); say('拜托拜托～', 1800); }
    if (name === 'hop') { setPose('sit'); }
  }
  function endAct() {
    act = null; cooldown = now + 1.0; mirror = 1;
    if (!asleep) setPose('sit');
  }

  function detectCircle() {
    const b = dogBox();
    const cx = b.cx, cy = b.y0 + b.h * 0.5;
    const dx = mouse.x - cx, dy = mouse.y - cy, r = Math.hypot(dx, dy);
    if (r < 40 || r > 260) { circle.sum = 0; circle.ang = null; return false; }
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

  function wakeUp(longAway) {
    asleep = false;
    setPose('sit');
    start('hop', 0.7);
    if (longAway) { say(hour >= 5 && hour < 11 ? '早上好呀！' : '你回来啦！想你了～', 2800); floatFx('heart', mouse.w / 2 - 9, 100); }
    else floatFx('spark', mouse.w / 2 + 30, 95, '!');
  }

  let lastMouse = { x: 0, y: 0 };
  function step(dt) {
    if (!ready) return;
    const b = dogBox();
    const r = rel(b);
    const overDog = r.u > 0.08 && r.u < 0.92 && r.v > 0.05 && r.v < 1.0;
    window.dogHost.overDog(overDog);
    const moved = Math.abs(mouse.x - lastMouse.x) + Math.abs(mouse.y - lastMouse.y) > 1;
    lastMouse = { x: mouse.x, y: mouse.y };

    // —— 睡觉 / 醒来 ——
    const night = hour >= 23 || hour < 6;
    const sleepAfter = night ? 90 : 240;
    if (!asleep && !act && idleSec > sleepAfter) {
      asleep = true; awaySince = now - idleSec; setPose('sleep');
      if (night && now - lastBedtime > 1200) { lastBedtime = now; }
    }
    if (asleep) {
      if (idleSec < 1.5) { wakeUp(now - (awaySince || now) > 300); return; }
      if (Math.random() < dt / 1.6) floatFx('zz', mouse.w / 2 + 40, 150, Math.random() < 0.5 ? 'z' : 'Z');
      return;
    }

    // —— 动作播放中 ——
    if (act) {
      act.t += dt;
      if (act.name === 'roll' && act.t > 0.55 && pose !== 'belly') setPose('belly');
      if (act.name === 'belly' || (act.name === 'roll' && act.t > 0.55)) {
        const overBelly = overDog;
        if (overBelly && moved) { bellyRub += dt; if (now > nextHeart) { nextHeart = now + 0.7; floatFx('heart', mouse.x - 9, mouse.y - 20); } }
        if (overBelly && act.t > act.dur - 0.6 && act.t < act.dur + 4) act.dur += dt; // 一直揉就一直躺着
      }
      if (act.t >= act.dur) endAct();
      return;
    }

    if (now < cooldown) return;

    // —— 转一圈：打滚 ——
    if (detectCircle()) { start('roll', 4.5); return; }

    // —— 悬停计时 ——
    const head = meta.headBox || [0.18, 0, 0.82, 0.42];
    const inHead = inBox(r, head);
    const inPaw = r.v > 0.62 && r.v < 1.0 && r.u > 0.05 && r.u < 0.95;
    const inAbove = r.u > 0.15 && r.u < 0.85 && r.v < -0.02 && r.v > -0.7;
    const zone = inHead ? 'head' : inPaw ? 'paw' : inAbove ? 'above' : null;
    if (lockZone && zone !== lockZone) lockZone = null;
    headHold = inHead ? headHold + dt : 0;
    pawHold = inPaw && lockZone !== 'paw' ? pawHold + dt : 0;
    aboveHold = inAbove && lockZone !== 'above' ? aboveHold + dt : 0;

    if (pawHold > 0.45) { pawHold = 0; lockZone = 'paw'; start('shake', 2.4, { side: r.u >= 0.5 ? 1 : -1 }); return; }
    if (aboveHold > 0.8) { aboveHold = 0; lockZone = 'above'; start('beg', 3.0); return; }

    // —— 摸头 ——
    const wantPet = headHold > 0.3;
    if (wantPet && !petting) { petting = true; setPose('pet'); nextHeart = now + 0.25; }
    if (!wantPet && petting) { petting = false; setPose('sit'); }
    if (petting) {
      happy += dt;
      if (now > nextHeart) { nextHeart = now + 1.2; floatFx('heart', b.cx - 9 + (Math.random() - 0.5) * 40, b.y0 - 4); }
      if (happy > 5) { happy = 0; start('belly', 5, {}); say('肚肚也要摸～', 2200); return; }
    } else happy = Math.max(0, happy - dt * 0.1);

    // —— 自己找点事做 ——
    if (!quiet && !petting && now > nextTrick) {
      nextTrick = now + 420 + Math.random() * 480;
      const k = Math.random();
      if (k < 0.35) start('beg', 2.6);
      else if (k < 0.6) start('roll', 4);
      else { mirror = -mirror; setTimeout(() => { mirror = 1; }, 6000); }
    }
    if (!quiet && hour >= 23 && now - lastBedtime > 1800 && !petting) {
      lastBedtime = now; say('很晚啦，早点睡好不好～', 3200);
    }
  }

  // ---------- 每帧画面（呼吸、摇摆、蹦跳） ----------
  function render() {
    let sx = 1, sy = 1, rot = 0, ty = 0;
    const br = Math.sin(now * (asleep ? 1.4 : 2.4));
    sy = 1 + br * (asleep ? 0.018 : 0.012); sx = 1 - br * 0.006;
    if (petting) rot = Math.sin(now * 2.2) * 3 + (mouse.x - mouse.w / 2) / mouse.w * 6;
    if (act) {
      const t = act.t;
      if (act.name === 'hop') ty = -Math.sin(Math.min(1, t / 0.7) * Math.PI) * 16;
      if (act.name === 'roll') {
        if (t < 0.55) { rot = (t / 0.55) * 200; ty = -Math.sin((t / 0.55) * Math.PI) * 18; }
        else if (t < 0.85) { rot = 200 + ((t - 0.55) / 0.3) * 160; ty = 0; }
        else rot = Math.sin(now * 7) * 4;
        sy *= t > 0.55 && t < 0.75 ? 0.92 : 1;
      }
      if (act.name === 'belly') rot = Math.sin(now * 7) * 4;
      if (act.name === 'shake') rot = (act.t > 0.3 && act.t < act.dur - 0.4 ? Math.sin(act.t * 14) * 3 : 0) * mirror;
      if (act.name === 'beg') ty = -Math.abs(Math.sin(act.t * 6)) * 8;
    }
    dogEl.style.transformOrigin = act && act.name === 'roll' && act.t < 0.85 ? '50% 70%' : '50% 100%';
    dogEl.style.transform = `translateY(${ty}px) rotate(${rot}deg) scale(${sx * mirror}, ${sy})`;
  }

  function frame(t) {
    const dt = Math.min(0.06, (t - last) / 1000);
    last = t; now += dt;
    try { step(dt); } catch (e) { console.error(e); }
    if (ready) render();
    requestAnimationFrame(frame);
  }

  // ---------- 鼠标：拖动、右键菜单 ----------
  let downAt = null;
  window.addEventListener('mousedown', (e) => {
    if (e.button === 0) { downAt = { x: e.screenX, y: e.screenY }; }
  });
  window.addEventListener('mousemove', (e) => {
    if (downAt && Math.hypot(e.screenX - downAt.x, e.screenY - downAt.y) > 4 && !downAt.dragging) {
      downAt.dragging = true; window.dogHost.dragStart();
    }
  });
  window.addEventListener('mouseup', () => {
    if (downAt && downAt.dragging) window.dogHost.dragEnd();
    else if (downAt && !act && !asleep) { start('hop', 0.7); floatFx('heart', mouse.w / 2 - 9, 100); }
    downAt = null;
  });
  window.addEventListener('contextmenu', (e) => { e.preventDefault(); window.dogHost.menu(); });

  window.dogHost.onDog((d) => loadDog(d));
  window.dogHost.onTick((d) => {
    mouse = { x: d.x, y: d.y, w: d.w, h: d.h };
    idleSec = d.idle; quiet = d.quiet; hour = d.hour;
  });
  requestAnimationFrame(frame);
})();
