/* ============================================================
   한채 공통: 가격과 행사, 메뉴, 이미지 저장 막기
   ============================================================ */
(() => {
  'use strict';

  /* --- 가격과 행사 ------------------------------------------------
     여기만 고치면 홈, 볕채 한칸 페이지, 검색용 정보가 함께 바뀝니다.
     행사는 날짜에 맞춰 저절로 시작하고 끝납니다(한국 시간, until 날 자정까지).
       2026-12-25 ~ 2027-01-31  신년 행사가 34,000원
       그다음 날부터             39,000원 (행사가 끝나 regular로 돌아간 값)
     새 행사는 events에 아래와 같은 줄을 하나 더하면 됩니다. */
  const SHOP = {
    regular: 39000,
    events: [
      { name: '신년 행사가', price: 34000, from: '2026-12-25', until: '2027-01-31' }
    ]
  };

  const day = d => Date.parse(d + 'T00:00:00+09:00'), won = n => n.toLocaleString('ko-KR') + '원';
  const today = SHOP.events.find(e => Date.now() >= day(e.from) && Date.now() < day(e.until) + 864e5) || null;
  const price = today ? today.price : SHOP.regular;
  const monthDay = d => { const [, m, n] = d.split('-').map(Number); return `${m}월 ${n}일`; };
  const text = {
    now: won(price),
    regular: won(SHOP.regular),
    note: today ? `${today.name}, ${monthDay(today.until)}까지` : '상시 할인가',
    event: today && won(today.price),
    eventName: today && `${today.name} (${monthDay(today.until)}까지)`,
    after: today && `행사가 끝나면 ${won(SHOP.regular)}입니다.`
  };
  for (const el of document.querySelectorAll('[data-price]')) { const t = text[el.dataset.price]; if (t) el.textContent = t; else el.hidden = true; }
  for (const el of document.querySelectorAll('[data-event-only]')) el.hidden = !today;
  for (const el of document.querySelectorAll('[data-no-event]')) el.hidden = !!today;
  document.documentElement.classList.toggle('no-event', !today);

  /* 검색엔진이 읽는 가격도 같이 맞춥니다 */
  for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
    if (!s.textContent.includes('"Offer"')) continue;
    const data = JSON.parse(s.textContent);
    for (const { offers } of data['@graph'] || [data]) if (offers) { offers.price = price; if (today) offers.priceValidUntil = today.until; else delete offers.priceValidUntil; }
    s.textContent = JSON.stringify(data);
  }

  /* --- 휴대폰 메뉴 ------------------------------------------------ */
  const btn = document.getElementById('navbtn'), nav = document.getElementById('nav'), icon = document.getElementById('navIcon');
  const setNav = open => {
    nav.classList.toggle('open', open);
    btn.setAttribute('aria-expanded', open);
    btn.setAttribute('aria-label', open ? '메뉴 닫기' : '메뉴 열기');
    icon.setAttribute('href', open ? '#ico-close' : '#ico-menu');
  };
  btn.addEventListener('click', () => setNav(!nav.classList.contains('open')));
  nav.addEventListener('click', e => { if (e.target.closest('a')) setNav(false); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && nav.classList.contains('open')) { setNav(false); btn.focus(); } });

  /* --- 묶은 메뉴(홈의 '한채 이야기', 볕채 한칸 쪽의 '볕채 한칸') ---------
     넓은 화면: 마우스는 올리면, 손가락과 자판은 누르면 펴집니다. 좁은 화면: 처음부터 펴 둡니다 */
  const more = nav.querySelector('.nav-more');
  if (more) {
    const narrow = matchMedia('(max-width: 820px)'), fit = () => { more.open = narrow.matches; };
    fit(); narrow.addEventListener('change', fit);
    let mouse = false;                                    // 마우스가 올라와 있는 동안
    const shut = () => { if (!narrow.matches) more.open = false; };
    more.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse' && !narrow.matches) mouse = more.open = true; });
    more.addEventListener('pointerleave', () => { if (mouse) { mouse = false; shut(); } });
    more.querySelector('summary').addEventListener('click', e => { if (mouse && e.detail) e.preventDefault(); });   // 올려서 편 것을 눌러서 닫지 않게
    more.addEventListener('click', e => { if (e.target.closest('a')) shut(); });
    more.addEventListener('focusout', e => { if (!mouse && !more.contains(e.relatedTarget)) shut(); });
    document.addEventListener('pointerdown', e => { if (!more.contains(e.target)) shut(); });
    addEventListener('keydown', e => { if (e.key === 'Escape' && more.open && !narrow.matches) { shut(); more.querySelector('summary').focus(); } });
  }

  /* --- 이미지 저장 막기: 우클릭, 길게 누르기(안드로이드), 끌어 놓기 --- */
  const block = e => { if (e.target.closest && e.target.closest('img, canvas, picture, figure, .stage, .luck-room')) e.preventDefault(); };
  document.addEventListener('contextmenu', block);
  document.addEventListener('dragstart', block);
})();
