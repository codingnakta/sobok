import { OG_SIZE, ogImage } from '@/lib/og';

export const alt = '소복소복: 눈 덮인 픽셀 마을과 소원 트리';
export const size = OG_SIZE;
export const contentType = 'image/png';

export default async function Image() {
  return ogImage({
    title: '소복소복',
    lines: ['올해 크리스마스, 당신의 마음이', '모여 하나의 마을이 됩니다.'],
    badge: '눈이 쌓이듯, 마음도 소복소복.',
  });
}
