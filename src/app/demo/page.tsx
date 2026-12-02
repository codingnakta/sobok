import type { Metadata } from 'next';
import ClientVillage from '@/components/ClientVillage';

export const metadata: Metadata = { title: '둘러보기 | 소복소복' };

export default function DemoPage() {
  return <ClientVillage />;
}
