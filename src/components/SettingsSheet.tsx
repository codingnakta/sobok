'use client';
import s from './ui.module.css';

export interface Settings {
  snow: boolean;
  reducedMotion: boolean;
  follow: boolean;
  /** Background carols. Off until the visitor turns it on. */
  music: boolean;
}

export default function SettingsSheet({ value, onChange, onClose, onManage }: { value: Settings; onChange(v: Settings): void; onClose(): void; onManage?: () => void }) {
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
      {row('배경 음악', 'music')}
      {row('눈 내리기', 'snow')}
      {row('움직임 줄이기', 'reducedMotion')}
      {row('확대했을 때 캐릭터 따라가기', 'follow')}
      {onManage && <button className={s.button} onClick={onManage}>마을 관리 (이름, 공개, 계정)</button>}
      <a className={s.textLink} href="/privacy">개인정보 처리방침</a>
    </div>
  );
}
