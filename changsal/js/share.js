/** 그림으로 간직하기와 친구에게 나누기 */
import { SALS } from './fortunes.js';
import { $, toast } from './page.js';

/** 공개된 주소에서 열렸나. 미리보기 화면에서는 기기의 나누기 창과 이 페이지의 주소를 쓸 수 없다 */
export const LIVE = /(^|\.)hanchae\.site$/.test(location.hostname);

/** 단추를 잇는다. now()는 지금 걸린 창 { room, kind, light, date }를 돌려준다 */
export function shareButtons(now) {
  let file;

  $('keep').onclick = async () => {
    $('keep').disabled = true;
    try {
      const { keepsake } = await import('./keepsake.js');
      const picture = await keepsake(now()), blob = await new Promise(done => picture.toBlob(done, 'image/jpeg', .92));
      file = new File([blob], '오늘의_창살_운세.jpg', { type: 'image/jpeg' });
      $('cardImg').src = picture.toDataURL('image/jpeg', .92);              // 길게 눌러 저장하려면 blob 주소보다 이쪽이 안전하다
      $('cardImg').alt = `${$('head').getAttribute('aria-label')}. ${$('name').textContent}`;
      $('cardSend').hidden = !(LIVE && navigator.canShare?.({ files: [file] }));
      $('cardText').textContent = matchMedia('(pointer: fine)').matches
        ? '그림을 마우스 오른쪽 단추로 눌러 저장하세요.'
        : '그림을 길게 누르면 저장할 수 있습니다.';
      $('card').showModal();
    } catch (error) {
      console.error(error);
      toast('그림을 만들지 못했습니다. 다시 눌러 주세요.');
    }
    $('keep').disabled = false;
  };
  $('cardSend').onclick = () => navigator.share({ files: [file] }).catch(() => {});       // 보내지 않고 닫아도 오류로 알린다
  $('cardClose').onclick = () => $('card').close();

  $('send').onclick = async () => {
    const { kind, light } = now(), { name, theme, f } = SALS[kind];
    const url = LIVE ? `${location.origin}${location.pathname}#${kind}-${light}` : 'https://hanchae.site/changsal/';
    const text = `오늘 열린 창은 ${theme}의 ${name}. "${f[light][0].join(' ')}"`;
    if (LIVE && navigator.share) return navigator.share({ title: '오늘의 창살 운세', text, url }).catch(() => {});
    try {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      toast('운세와 주소를 복사했습니다.');
    } catch {
      toast('복사하지 못했습니다. 주소창의 주소를 보내 주세요.');
    }
  };
}
