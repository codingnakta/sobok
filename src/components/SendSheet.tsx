'use client';
// Owner's "send a letter" entry: explains the two ways to write and earn snowflakes.
import economy from '@/config/economy.json';
import PixelIcon from './PixelIcon';
import s from './ui.module.css';

export default function SendSheet({ onClose }: { onClose(): void }) {
  return (
    <div className={`${s.panel} ${s.sheet}`} role="dialog" aria-label="편지 보내기">
      <div className={s.sheetHead}>
        <span className={s.sheetTitle}><PixelIcon name="letter" /> 편지 보내기</span>
        <button className={`${s.button} ${s.small}`} onClick={onClose}>닫기</button>
      </div>
      <p className={s.hint}>
        편지를 보내면 눈송이 <b>{economy.rewardPerLetter}</b>개를 받아요. 눈송이로 마을과 오두막을 꾸밀 수 있어요.
      </p>
      <div className={s.stack}>
        <div>
          <b>친구에게</b>
          <p className={s.hint}>친구가 공유한 마을 링크를 열고 아래의 <b>마음 남기기</b>를 눌러요.</p>
        </div>
        <div>
          <b>모르는 누군가에게</b>
          <p className={s.hint}>편지를 받고 싶어 하는 마을 중 한 곳에 무작위로 도착해요.</p>
        </div>
        <a className={`${s.button} ${s.primary}`} href="/letter">
          <PixelIcon name="letter" /> 모르는 누군가에게 쓰기
        </a>
      </div>
    </div>
  );
}
