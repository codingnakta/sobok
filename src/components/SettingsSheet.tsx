'use client';
import s from './ui.module.css';

export interface Settings {
  snow: boolean;
  reducedMotion: boolean;
  follow: boolean;
}

export default function SettingsSheet({ value, onChange, onClose }: { value: Settings; onChange(v: Settings): void; onClose(): void }) {
  const row = (label: string, key: keyof Settings) => (
    <div className={s.toggle}>
      <span>{label}</span>
      <button className={s.switch} role="switch" aria-checked={value[key]} onClick={() => onChange({ ...value, [key]: !value[key] })}>
        {value[key] ? '켬' : '끔'}
      </button>
    </div>
  );
  return (
    <div className={`${s.panel} ${s.sheet}`} role="dialog" aria-label="설정">
      <div className={s.sheetHead}>
        <span className={s.sheetTitle}>설정</span>
        <button className={`${s.button} ${s.small}`} onClick={onClose}>닫기</button>
      </div>
      {row('눈 내리기', 'snow')}
      {row('움직임 줄이기', 'reducedMotion')}
      {row('확대했을 때 캐릭터 따라가기', 'follow')}
      <span className={s.hint}>소리는 다음 단계에서 추가돼요. 기본은 음소거예요.</span>
    </div>
  );
}
