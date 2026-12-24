/* ============================================================
   한채 홈: 첫 화면, 불 켜는 장면, 창살 운세 창, 분해도, 문의, 구매 바
   ============================================================ */
(() => {
  'use strict';
  const { Stage, mouse, still, clamp, smooth } = window.Hanchae;
  const $ = id => document.getElementById(id);
  const calm = still.matches;

  /* 손가락으로 쓰는 중인지. 마우스가 움직이면 곧바로 마우스로 보고, 안내 글도 맞춰 바꾼다 */
  let finger = matchMedia('(hover: none)').matches;
  const hint = $('lightHint'), tell = () => { hint.firstChild.data = finger ? '누르면' : '가까이 가면'; }, hands = f => { if (finger !== f) { finger = f; tell(); } }; tell();
  addEventListener('pointerdown', e => hands(e.pointerType === 'touch'), { passive: true });
  addEventListener('pointermove', e => { if (e.pointerType !== 'touch') hands(false); }, { passive: true });

  /* 가로로 끌면 돌아간다. 세로로 밀면 그냥 스크롤된다(CSS touch-action) */
  function turnable(root, onTurn, onTap) {
    let from = null, turned = 0;
    root.addEventListener('pointerdown', e => { if (e.pointerType !== 'touch') return; from = [e.clientX, e.clientY]; turned = 0; });
    root.addEventListener('pointermove', e => {
      if (!from || e.pointerType !== 'touch') return;
      const dx = e.clientX - from[0]; from[0] = e.clientX; turned += Math.abs(dx); onTurn(dx / root.clientWidth);
    });
    const end = e => { if (from && e.type === 'pointerup' && turned < 6 && Math.abs(e.clientY - from[1]) < 8 && onTap) onTap(); from = null; };
    root.addEventListener('pointerup', end); root.addEventListener('pointercancel', end);
  }

  /* --- 1. 첫 화면 ---------------------------------------------------
     집이 마우스 쪽으로 몸을 돌리고, 가까이 가면 불이 조금 더 밝아집니다.
     손이 닿기 전에는 천천히 좌우로 돌아 입체임을 알립니다. */
  const hero = new Stage($('heroStage'));
  {
    const born = performance.now(), SWAY = 16000; let hand = 0, touched = false;
    turnable(hero.root, d => { touched = true; hand = clamp(hand + d * 95, -15, 60); hero.wake(); });
    hero.aim = (s, t) => {
      const r = s.root.getBoundingClientRect(), v = s.view();
      if (!finger && mouse.on && mouse.y > r.top && mouse.y < r.bottom) {
        const x = (mouse.x - r.left - v.x) / v.s, y = (mouse.y - r.top - v.y) / v.s;
        s.goal = x < 0 ? -12 + 33 * clamp(x * v.s / v.x, -1, 0) : -12 + 42 * clamp(x * v.s / (v.w - v.x), 0, 1);
        s.gx = clamp(x * .06, -.1, .1); s.gy = clamp(-y * .05, -.05, .05);
        s.litGoal = 1.12 - .16 * smooth(0, 1.6, s.away()); s.busy = false; touched = true;
      } else {
        const p = (t - born) / 1000, left = touched ? 0 : 1 - smooth(SWAY - 3000, SWAY, t - born);
        s.goal = s.cfg.rest + hand + 11 * Math.sin(p * .75) * left + 16 * clamp(-r.top / r.height, 0, 1);
        s.gx = s.gy = 0; s.litGoal = 1; s.busy = left > 0;
      }
    };
  }

  /* --- 2. 다가가면 켜지는 불 ------------------------------------------
     마우스가 집 가까이 오면 켜지고 멀어지면 꺼집니다. 무늬를 고르는 동안에는 보이도록 켜 둡니다.
     휴대폰에서는 화면 가운데에 오면 켜지고, 누르면 꺼졌다 켜집니다. */
  {
    const box = $('light'), panel = $('pick'), mean = $('pickMean');
    const light = new Stage($('lightStage')); let picking = false, hold = 0, tapped = null, hand = 0;
    turnable(light.root, d => { hand = clamp(hand - d * 24, -8, 8); light.wake(); }, () => { tapped = !(light.litGoal > .5); light.wake(); });
    light.aim = (s, t) => {
      const r = s.root.getBoundingClientRect(), v = s.view(), middle = (r.top + r.height / 2) / innerHeight - .5;
      let want;
      if (finger) {
        const here = Math.abs(middle) < .3; if (!here) tapped = null;
        want = tapped === null ? +here : +tapped;
        s.goal = s.cfg.rest + hand + clamp(middle * 14, -8, 8) * (hand ? 0 : 1); s.gx = s.gy = 0;
      } else {
        want = smooth(.85, .2, s.away());
        const x = (mouse.x - r.left - v.x) / v.s, y = (mouse.y - r.top - v.y) / v.s, near = mouse.on && y > -2 && y < 2;
        s.goal = s.cfg.rest + (near ? 8 * clamp(x / 1.1, -1, 1) : 0); s.gx = near ? clamp(x * .05, -.06, .06) : 0; s.gy = near ? clamp(-y * .04, -.04, .04) : 0;
      }
      if (picking || t < hold) want = 1;
      s.litGoal = want; s.busy = t < hold;
    };
    panel.addEventListener('pointerenter', e => { if (e.pointerType !== 'touch') { picking = true; light.wake(); } });
    panel.addEventListener('pointerleave', () => { picking = panel.matches(':has(:focus-visible)'); light.wake(); });
    panel.addEventListener('focusin', e => { if (e.target.matches(':focus-visible')) { picking = true; light.wake(); } });
    panel.addEventListener('focusout', () => { picking = panel.matches(':hover') && !finger; light.wake(); });
    panel.addEventListener('change', e => {
      const [word, line] = e.target.dataset.mean.split('|'), b = document.createElement('b'); b.textContent = word; mean.replaceChildren(b, line);
      tapped = null; hold = performance.now() + 2600; light.pattern(e.target.value); light.wake();
    });
    light.root.addEventListener('stage:live', () => box.classList.add('can-pick'));
    light.root.addEventListener('stage:fail', () => box.classList.remove('can-pick'));
  }

  /* --- 3. 창살 운세의 창 ---------------------------------------------
     같은 방식으로, 마우스가 창 가까이 오면 불이 듭니다 */
  {
    const room = $('luckRoom'), img = room.querySelector('img'), link = room.parentElement.querySelector('a.btn'); let lit = 0, raf = 0, last = 0, seen = false;
    const want = () => {
      const r = img.getBoundingClientRect(), narrow = room.offsetWidth <= 820, hw = r.width * (narrow ? .29 : .105), hh = r.height * .394, cx = r.left + r.width * .501, cy = r.top + r.height * .477;
      if (link.matches(':focus-visible')) return 1;
      if (finger) return +(Math.abs(cy / innerHeight - .5) < .3);
      if (!mouse.on) return 0;
      const b = link.getBoundingClientRect(); if (mouse.x > b.left && mouse.x < b.right && mouse.y > b.top && mouse.y < b.bottom) return 1;
      const d = Math.hypot(Math.max(0, Math.abs(mouse.x - cx) - hw), Math.max(0, Math.abs(mouse.y - cy) - hh)); return smooth(hh * 1.1, hh * .25, d);
    };
    const tick = t => {
      raf = 0; const dt = last ? Math.min(.1, (t - last) / 1000) : .016, g = want(); last = t;
      lit += (g - lit) * (1 - Math.exp(-dt / (g > lit ? .22 : .4))); const done = Math.abs(g - lit) < .004; if (done) lit = g;
      room.style.setProperty('--lit', lit.toFixed(3)); if (done) last = 0; else raf = requestAnimationFrame(tick);
    };
    const wake = () => { if (seen && !raf) raf = requestAnimationFrame(tick); };
    new IntersectionObserver(es => { seen = es[es.length - 1].isIntersecting; wake(); }).observe(room);
    for (const e of ['pointermove', 'scroll']) addEventListener(e, wake, { passive: true });
    document.documentElement.addEventListener('pointerleave', wake); link.addEventListener('focus', wake); link.addEventListener('blur', wake);
  }

  /* --- 4. 분해도: 스크롤로 조립 ---------------------------------------
     스크롤한 비율을 장면 번호로 바꿔 그립니다. 완성 → 분해 → 다시 조립.
     휴대폰은 넘기는 동안 가벼운 그림을 쓰고, 멈추면 그 장면만 선명한 그림으로 바꿉니다. */
  {
    const box = $('assembly'), cv = $('asmCanvas'), ctx = cv.getContext('2d'), bar = $('asmBar'), now = $('asmNow'), range = $('asmRange');
    const items = [...document.querySelectorAll('#asmLayers li')], NAME = {}; items.forEach(li => { NAME[li.dataset.g] = [li.children[0].textContent, li.children[1].textContent]; });
    const N = 48, frames = new Array(N), sharp = new Array(N), dense = (window.devicePixelRatio || 1) >= 1.5;
    const HI = matchMedia('(min-width: 821px)').matches && dense, POLISH = !HI && dense && !(navigator.connection && navigator.connection.saveData);
    if (HI || POLISH) { cv.width = 800; cv.height = 1625; }
    let started = false, cur = -1, curSharp = false, want = 0, ticking = false, phase = 0, idle = 0;
    const src = (dir, i) => `images/assembly/${dir}/assembly-${String(i).padStart(2, '0')}.webp`;
    const ready = im => im && im.complete && im.naturalWidth;
    const winOf = g => { const d = (8 - g) / 8 * .45; return [d, d + .55]; };      // 층별로 움직인 구간(분해 기준)
    const paint = im => { ctx.clearRect(0, 0, cv.width, cv.height); ctx.drawImage(im, 0, 0, cv.width, cv.height); };
    const say = (head, small) => { const s = document.createElement('small'); s.textContent = small; now.replaceChildren(head, s); };
    const draw = () => {
      let i = want;
      if (!ready(frames[i])) {                                       // 아직 안 받은 장면이면 가장 가까운 받은 장면으로
        for (let k = 1; k < N && !ready(frames[i]); k++) { if (ready(frames[want - k])) i = want - k; else if (ready(frames[want + k])) i = want + k; }
        if (!ready(frames[i])) return;
      }
      const fine = ready(sharp[i]); if (i === cur && fine === curSharp) return;
      cur = i; curSharp = fine; paint(fine ? sharp[i] : frames[i]);
      const t = i / (N - 1); let active = -1, best = 2;
      items.forEach(li => {
        const g = +li.dataset.g, [a, b] = winOf(g); li.classList.toggle('done', t <= a);
        if (t > a && t < b) { const m = Math.abs(t - (a + b) / 2); if (m < best) { best = m; active = g; } }
      });
      items.forEach(li => li.classList.toggle('on', +li.dataset.g === active));
      if (active >= 0) say(NAME[active][0], `부재 ${NAME[active][1]}개`);
      else if (i === N - 1) say('부재 32개로 나뉜 한 칸', '계속 내리면 다시 조립됩니다');
      else if (i === 0 && phase === 3) say('한 칸 완성', '부재 32개, 못과 접착제 없이');
      else say(calm ? '막대를 밀면 조립됩니다' : '스크롤하면 분해됩니다', '부재 32개, 못과 접착제 없이');
    };
    const polish = () => {
      clearTimeout(idle); if (!POLISH || !started) return;
      idle = setTimeout(() => { const i = want; if (sharp[i]) return draw(); const im = sharp[i] = new Image(); im.decoding = 'async'; im.onload = draw; im.src = src('2x', i); }, 140);
    };
    const load = () => {
      if (started) return; started = true;
      for (const i of [want, ...Array.from({ length: N }, (_, k) => k).filter(k => k !== want)]) { const im = frames[i] = new Image(); im.decoding = 'async'; im.onload = draw; im.src = src(HI ? '2x' : '1x', i); }
      polish();
    };
    const update = () => {
      ticking = false;
      if (calm) { want = +range.value; draw(); return polish(); }
      const r = box.getBoundingClientRect(), span = box.offsetHeight - (innerHeight - 72), p = clamp(-r.top / Math.max(1, span), 0, 1); let q;
      // 0~.08 완성 → .42 분해 → .58 분해된 채로 → .92 조립 → 1 완성
      if (p < .42) { q = clamp((p - .08) / .34, 0, 1); phase = q > 0 ? 1 : 0; }
      else if (p < .58) { q = 1; phase = 1; }
      else { q = 1 - clamp((p - .58) / .34, 0, 1); phase = q < 1 ? (q > 0 ? 2 : 3) : 1; }
      const next = Math.round(q * (N - 1)), end = next === 0 && want === 0; want = next; if (end) cur = -1;
      bar.style.width = (clamp((p - .08) / .84, 0, 1) * 100).toFixed(1) + '%'; draw(); polish();
    };
    const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } };
    if (calm) range.addEventListener('input', update);
    new IntersectionObserver(es => { if (es[es.length - 1].isIntersecting) { load(); update(); } }, { rootMargin: '800px 0px' }).observe(box);
    addEventListener('scroll', onScroll, { passive: true }); addEventListener('resize', onScroll);
  }

  /* --- 5. 현장조사 사진: 좁은 화면에서만 넘긴다. 손을 대면 멈춘다 --- */
  {
    const rail = $('rail'), foot = document.querySelector('.rail-foot'), step = () => rail.querySelector('figure').getBoundingClientRect().width + 20;
    const go = dir => {
      const max = rail.scrollWidth - rail.clientWidth, at = rail.scrollLeft;
      const next = dir > 0 ? (at >= max - 4 ? 0 : Math.min(at + step(), max)) : (at <= 4 ? max : Math.max(at - step(), 0));
      rail.scrollTo({ left: next, behavior: calm ? 'auto' : 'smooth' });
    };
    const sync = () => { const wide = rail.scrollWidth > rail.clientWidth + 8; foot.hidden = !wide; return wide; };
    $('railNext').addEventListener('click', () => go(1)); $('railPrev').addEventListener('click', () => go(-1));
    sync(); addEventListener('resize', sync);
    if (!calm) {
      let seen = false; new IntersectionObserver(es => { seen = es[es.length - 1].isIntersecting; }, { threshold: .4 }).observe(rail);
      const timer = setInterval(() => { if (seen && sync()) go(1); }, 4500), stop = () => clearInterval(timer);
      for (const e of ['pointerenter', 'pointerdown', 'focusin']) rail.addEventListener(e, stop);
      foot.addEventListener('click', stop);
    }
  }

  /* --- 6. 제작 문의: 메일 주소와 적어 보낼 내용을 그 자리에서 펼친다 --- */
  {
    const btn = $('inquiryBtn'), panel = $('inquiryPanel'), copy = $('copyMail');
    btn.addEventListener('click', () => { const open = panel.hidden; panel.hidden = !open; btn.setAttribute('aria-expanded', open); btn.textContent = open ? '접기' : '제작 문의하기'; });
    copy.addEventListener('click', async () => {
      let done = true;
      try { await navigator.clipboard.writeText(copy.dataset.mail); }
      catch {                                                        // 클립보드를 쓸 수 없는 브라우저
        const t = document.createElement('textarea'); t.value = copy.dataset.mail; t.style.cssText = 'position:fixed;opacity:0'; document.body.append(t); t.select();
        done = document.execCommand('copy'); t.remove();
      }
      copy.textContent = done ? '복사했습니다' : '주소를 길게 눌러 복사해 주세요'; copy.toggleAttribute('data-done', done);
      setTimeout(() => { copy.textContent = '주소 복사'; copy.removeAttribute('data-done'); }, 2200);
    });
  }

  /* --- 7. 휴대폰 아래 구매 바: 첫 화면을 지나면 나오고, 구매 구간과 푸터에서는 숨는다 --- */
  {
    const bar = $('buybar'), away = new Set(), hide = [$('hero'), $('buy'), document.querySelector('footer')];
    const io = new IntersectionObserver(es => {
      for (const e of es) if (e.isIntersecting) away.add(e.target); else away.delete(e.target);
      const on = !away.size; bar.classList.toggle('show', on); bar.inert = !on;
    });
    hide.forEach(el => io.observe(el));
  }
})();
