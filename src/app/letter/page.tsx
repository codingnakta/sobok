import type { Metadata } from 'next';
import RandomLetterClient from '@/components/RandomLetterClient';

export const metadata: Metadata = {
  title: '모르는 누군가에게 | 소복소복',
  description: '모르는 누군가의 작은 마을에 크리스마스 편지를 보내 보세요.',
};

export default function LetterPage() {
  return <RandomLetterClient />;
}
