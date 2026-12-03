'use client';
// "This letter came with a 붕어빵" — shown on letters that had bread tucked in.
import bakery from '@/config/bakery.json';
import PixelIcon, { type IconName } from './PixelIcon';
import { iGa } from '@/lib/korean';
import s from './ui.module.css';

export default function BreadNote({ bread }: { bread?: string | null }) {
  const t = bread ? bakery.types.find((b) => b.key === bread) : null;
  if (!t) return null;
  return (
    <span className={s.breadNote}>
      <PixelIcon name={t.key as IconName} size={2} />
      <span>이 편지에 <b>{iGa(t.name)}</b> 함께 들어 있었어요. {t.line}</span>
    </span>
  );
}
