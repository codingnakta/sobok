'use client';
import s from './ui.module.css';

/** Red dot in the corner of its (position: relative) parent. */
export default function NewDot({ show }: { show: boolean }) {
  if (!show) return null;
  return <span className={s.newDot} aria-label="새 기능" />;
}
