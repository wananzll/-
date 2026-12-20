(function () {
  'use strict';

  // 头、爪子在桌宠窗口里的相对位置（0~1，左上角为 0,0）。位置不准就改这里。
  const ZONES = {
    head: { x0: 0.30, x1: 0.70, y0: 0.10, y1: 0.44 },
    pawL: { x0: 0.22, x1: 0.48, y0: 0.58, y1: 0.82 },
    pawR: { x0: 0.52, x1: 0.78, y0: 0.58, y1: 0.82 },
    above: { x0: 0.25, x1: 0.75, y0: -0.35, y1: 0.06 },
    center: { x: 0.5, y: 0.45 },
  };
  const HOLD_HEAD = 0.35;   // 停在头上多久开始摸头（秒）
  const HOLD_PAW = 0.45;    // 停在爪子上多久握手
  const HOLD_ABOVE = 0.8;   // 停在头顶上方多久站起来
  const BELLY_AFTER = 5.0;  // 累计摸头多少秒后自己露肚皮

  const statusEl = document.getElementById('status-text');
  const say = (t) => { if (statusEl) statusEl.textContent = t; };
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const ease = (t) => t * t * (3 - 2 * t);

  let screen = null;
  let polling = false;
  let paused = false;
  let running = false;
  let lastTypeAt = -10;
  let now = 0;
  let lastTs = 0;

  // 悬停计时
  let headHold = 0, pawLHold = 0, pawRHold = 0, aboveHold = 0;
  let happiness = 0;        // 累计摸头秒数
  let nextHeartAt = 0;
  let shakeCount = 0;
  let lockZone = null;
  // 陪伴：离开回来打招呼、偶尔自己撒娇、深夜提醒睡觉
  let lastActiveAt = 0, lastCur = null, awaySince = null;
  let nextIdleTrickAt = 420 + Math.random() * 300;
  let lastBedtimeAt = -9999;      // 触发过的区域，鼠标离开后才能再触发

  // 转圈检测
  let circleSum = 0, circleLastAng = null, circleStart = 0;

  // 当前动作 { name, t, dur, side }
  let act = null;
  let cooldownUntil = 0;
  let petting = false;
  let petWeight = 0;

  function rel() {
    if (!screen || !screen.winW) return null;
    return {
      x: (screen.cursorX - screen.winX) / screen.winW,
      y: (screen.cursorY - screen.winY) / screen.winH,
    };
  }
  const inZ = (p, z) => p && p.x >= z.x0 && p.x <= z.x1 && p.y >= z.y0 && p.y <= z.y1;

  async function poll() {
    if (polling) return;
    polling = true;
    try {
      const s = await KuroSkill.stage.getScreenState();
      if (s && typeof s.cursorX === 'number') screen = s;
    } catch (e) { /* ignore */ } finally { polling = false; }
  }

  function vfx(kind, x, y, color) {
    KuroSkill.overlay.spawnVfx({ kind, x, y, color }).catch(() => {});
  }
  function sfx(s) { KuroSkill.pet.playSfx(s).catch(() => {}); }

  function start(name, dur, side) {
    act = { name, t: 0, dur, side: side || 1 };
    petting = false;
    if (name === 'roll') { say('翻身打滚～露肚皮给你看！'); vfx('dust', 0.5, 0.8, '#f8fafc'); sfx('land'); }
    if (name === 'belly') { say('太舒服了，翻过来求摸肚肚～'); vfx('heart', 0.5, 0.35, '#fb7185'); sfx('purr'); }
    if (name === 'shake') { shakeCount += 1; say('握手！第 ' + shakeCount + ' 次～'); }
    if (name === 'stand') { say('站起来举爪爪！'); vfx('star', 0.5, 0.2, '#fde047'); }
  }

  // 摆尾
  const wag = (speed, amp) => amp * Math.sin(now * speed);

  function poseFor(a) {
    const t = a.t;
    const env = Math.min(ease(clamp(t / 0.25, 0, 1)), ease(clamp((a.dur - t) / 0.35, 0, 1)));
    let p = { weight: env };
    if (a.name === 'shake') {
      const s = a.side; // 1 = 右爪, -1 = 左爪
      const bob = t > 0.35 && t < a.dur - 0.5 ? 0.07 * Math.sin((t - 0.35) * 15) : 0;
      Object.assign(p, {
        pawActive: true, catchHappy: 0.8, earPerk: 0.3, headPitch: 0.15,
        tailX: wag(11, 0.6), tailUpright: 0.7,
        rootRoll: -0.08 * s,
      });
      if (s > 0) Object.assign(p, { pawRX: 0.34, pawRY: 0.38 + bob, pawRZ: 0.8, pawLX: -0.22, pawLY: 0, pawLZ: 0.45 });
      else Object.assign(p, { pawLX: -0.34, pawLY: 0.38 + bob, pawLZ: 0.8, pawRX: 0.22, pawRY: 0, pawRZ: 0.45 });
      if (t > 0.5 && !a.fx) { a.fx = 1; vfx('heart', s > 0 ? 0.62 : 0.38, 0.55, '#f472b6'); sfx('chime'); }
    } else if (a.name === 'roll' || a.name === 'belly') {
      const rollEnd = a.name === 'roll' ? 1.3 : 0;
      if (t < rollEnd) {
        Object.assign(p, {
          rootRoll: 0.7 * Math.sin(t * Math.PI * 2 * 1.15),
          rootOffsetY: 0.06 * Math.abs(Math.sin(t * Math.PI * 2.3)),
          squash: 0.2 * Math.abs(Math.sin(t * Math.PI * 2.3)),
          catchHappy: 1, airplaneEars: 0.4, tailX: wag(14, 0.7),
        });
      } else {
        const u = ease(clamp((t - rollEnd) / 0.45, 0, 1));
        Object.assign(p, {
          rootPitch: -0.95 * u, rootOffsetY: -0.05 * u, bellySwell: 0.4 * u,
          torsoStretchY: 0.18 * u, rumpWiggleX: 0.25 * Math.sin(now * 5) * u,
          rootRoll: 0.12 * Math.sin(now * 2.2) * u,
          pawActive: true, forearmFlat: 0,
          pawLX: -0.2, pawLY: 0.55 + 0.05 * Math.sin(now * 6), pawLZ: 0.4,
          pawRX: 0.2, pawRY: 0.55 + 0.05 * Math.sin(now * 6 + 1.5), pawRZ: 0.4,
          hindLiftL: 0.45 * u, hindLiftR: 0.4 * u,
          catchHappy: 1, airplaneEars: 0.5, headPitch: -0.25 * u,
          tailX: wag(16, 0.75), tailUpright: 0.3,
        });
        if (t > rollEnd + 0.5 && !a.fx) { a.fx = 1; vfx('heart', 0.5, 0.3, '#fb7185'); sfx('purr'); }
        if (t > rollEnd + 1.6 && a.fx === 1) { a.fx = 2; vfx('heart', 0.42, 0.26, '#f9a8d4'); }
      }
    } else if (a.name === 'stand') {
      const u = ease(clamp(t / 0.4, 0, 1));
      Object.assign(p, {
        torsoStretchY: 0.52 * u, rootOffsetY: 0.22 * u + 0.025 * Math.sin(now * 7) * u,
        rootPitch: -0.3 * u, pawActive: true, forearmFlat: 0,
        pawLX: -0.18, pawLY: 0.8 + 0.05 * Math.sin(now * 9), pawLZ: 0.55,
        pawRX: 0.18, pawRY: 0.8 + 0.05 * Math.sin(now * 9 + 1), pawRZ: 0.55,
        earPerk: 0.45, catchHappy: 0.7, headPitch: -0.2,
        tailX: wag(13, 0.7), tailUpright: 1,
      });
    }
    return p;
  }

  function petPose() {
    return {
      weight: petWeight, catchHappy: 1, earPerk: -0.3, airplaneEars: 0.35,
      headPitch: 0.2, rootRoll: 0.06 * Math.sin(now * 1.6),
      tailX: wag(9, 0.55), tailUpright: 0.6, squash: 0.06,
    };
  }

  function detectCircle(p) {
    const c = ZONES.center;
    const dx = p.x - c.x, dy = p.y - c.y;
    const r = Math.hypot(dx, dy);
    if (r < 0.25 || r > 1.6) { circleSum = 0; circleLastAng = null; return false; }
    const ang = Math.atan2(dy, dx);
    if (circleLastAng === null) { circleLastAng = ang; circleStart = now; circleSum = 0; return false; }
    let d = ang - circleLastAng;
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    circleLastAng = ang;
    if (Math.abs(d) < 0.0005) return false;
    if (circleSum !== 0 && Math.sign(d) !== Math.sign(circleSum) && Math.abs(d) > 0.15) {
      circleSum = d; circleStart = now; return false;
    }
    circleSum += d;
    if (now - circleStart > 3.0) { circleSum = d; circleStart = now; }
    if (Math.abs(circleSum) >= Math.PI * 1.8) { circleSum = 0; circleLastAng = null; return true; }
    return false;
  }

  function frame(ts) {
    if (!running) return;
    const dt = lastTs ? clamp((ts - lastTs) / 1000, 0.004, 0.06) : 0.016;
    lastTs = ts;
    now += dt;
    requestAnimationFrame(frame);
    if (paused) return;
    void poll();
    const p = rel();
    if (!p) return;

    const typing = now - lastTypeAt < 1.0;
    companion(p, typing);

    if (act) {
      act.t += dt;
      KuroSkill.pet.setPose(poseFor(act)).catch(() => {});
      if (act.name === 'stand' && act.t > 0.4) {
        KuroSkill.pet.setLookAt(clamp((p.x - 0.5) * 2, -1, 1), clamp((0.3 - p.y) * 2, -1, 1)).catch(() => {});
      }
      if (act.t >= act.dur) {
        act = null; cooldownUntil = now + 1.2;
        KuroSkill.pet.clearPose().catch(() => {});
        say('狗狗在等你摸摸头～');
      }
      return;
    }

    const ready = now >= cooldownUntil && !typing;

    // 转圈 → 翻身
    if (detectCircle(p) && ready) { start('roll', 4.6); return; }

    // 悬停计时
    if (lockZone && !inZ(p, ZONES[lockZone])) lockZone = null;
    headHold = inZ(p, ZONES.head) ? headHold + dt : 0;
    pawLHold = inZ(p, ZONES.pawL) && lockZone !== 'pawL' ? pawLHold + dt : 0;
    pawRHold = inZ(p, ZONES.pawR) && lockZone !== 'pawR' ? pawRHold + dt : 0;
    aboveHold = inZ(p, ZONES.above) && lockZone !== 'above' ? aboveHold + dt : 0;

    if (ready && pawRHold >= HOLD_PAW) { pawRHold = 0; lockZone = 'pawR'; start('shake', 2.2, 1); return; }
    if (ready && pawLHold >= HOLD_PAW) { pawLHold = 0; lockZone = 'pawL'; start('shake', 2.2, -1); return; }
    if (ready && aboveHold >= HOLD_ABOVE) { aboveHold = 0; lockZone = 'above'; start('stand', 3.0); return; }

    // 摸头
    const wantPet = headHold >= HOLD_HEAD && !typing;
    if (wantPet && !petting) { petting = true; say('摸摸头～眯起眼睛打呼噜'); nextHeartAt = now + 0.3; }
    if (!wantPet && petting) { petting = false; say('狗狗在等你摸摸头～'); }
    petWeight = clamp(petWeight + (petting ? dt / 0.25 : -dt / 0.35), 0, 1);
    if (petting) {
      happiness += dt;
      if (now >= nextHeartAt) {
        nextHeartAt = now + 1.4;
        vfx('heart', 0.4 + Math.random() * 0.2, 0.22, '#fb7185');
        sfx('purr');
      }
      if (happiness >= BELLY_AFTER && ready) { happiness = 0; start('belly', 4.5); return; }
    } else {
      happiness = Math.max(0, happiness - dt * 0.15);
    }
    if (petWeight > 0) {
      KuroSkill.pet.setPose(petPose()).catch(() => {});
      KuroSkill.pet.setLookAt(clamp((p.x - 0.5) * 2, -1, 1), 0.6).catch(() => {});
    }
  }

  function react(a, ms) { KuroSkill.pet.react(a, ms ? { durationMs: ms } : undefined).catch(() => {}); }

  function companion(p, typing) {
    const moved = !lastCur || Math.abs(p.x - lastCur.x) + Math.abs(p.y - lastCur.y) > 0.01;
    lastCur = p;
    if (moved || typing) {
      if (awaySince !== null && now - awaySince > 300 && !act) {
        react('wave', 2400); vfx('heart', 0.5, 0.25, '#fb7185'); sfx('meow');
        say('你回来啦！想你了～');
      }
      awaySince = null; lastActiveAt = now;
    } else if (awaySince === null && now - lastActiveAt > 5) {
      awaySince = lastActiveAt;
    }
    if (act || petting) return;
    const h = new Date().getHours();
    if ((h >= 23 || h < 5) && now - lastBedtimeAt > 1200) {
      lastBedtimeAt = now; react('yawn', 2500);
      say(h >= 23 ? '很晚啦，早点休息好不好～' : '还没睡呀？抱抱，快去睡吧');
      return;
    }
    if (now >= nextIdleTrickAt && !typing) {
      nextIdleTrickAt = now + 480 + Math.random() * 420;
      const r = Math.random();
      if (r < 0.35) start('stand', 2.6);
      else if (r < 0.6) { react('stretch', 2200); say('伸个大懒腰～'); }
      else if (r < 0.8) { react('slow_blink', 1600); vfx('heart', 0.5, 0.22, '#f9a8d4'); say('（对你慢慢眨眼 = 我喜欢你）'); }
      else { react('groom', 2400); say('舔舔毛，整理一下自己'); }
    }
  }

  async function boot() {
    try {
      await KuroSkill.ready();
      KuroSkill.pet.on('keyPulse', () => { lastTypeAt = now; });
      KuroSkill.pet.on('interact', (ev) => {
        if (ev && ev.zone === 'head') happiness += 0.3; // 原生摸头也攒开心值
      });
      KuroSkill.pet.on('privacyChanged', (ev) => {
        paused = Boolean(ev && ev.active);
        if (paused) { act = null; petting = false; petWeight = 0; KuroSkill.pet.clearPose().catch(() => {}); say('输密码中，狗狗捂眼暂停'); }
        else say('狗狗在等你摸摸头～');
      });
      KuroSkill.on('stageReleased', () => { running = false; say('已退出狗狗撒娇'); });
      running = true;
      requestAnimationFrame(frame);
    } catch (err) {
      say('启动失败：' + (err && err.message ? err.message : String(err)));
    }
  }

  void boot();
})();
