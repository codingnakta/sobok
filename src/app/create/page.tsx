import type { Metadata } from 'next';
import CreateVillage from '@/components/CreateVillage';

export const metadata: Metadata = { title: '내 마을 만들기 | 소복소복' };

export default function CreatePage() {
  return <CreateVillage />;
}
