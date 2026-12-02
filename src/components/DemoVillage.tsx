'use client';
import { useMemo } from 'react';
import { LocalVillageStore } from '@/game/world/store';
import VillageScreen from './VillageScreen';

/** Sample village kept in this browser only: try walking, decorating and writing. */
export default function DemoVillage({ myVillageHref = '/' }: { myVillageHref?: string }) {
  const store = useMemo(() => new LocalVillageStore(), []);
  return <VillageScreen mode="demo" store={store} myVillageHref={myVillageHref} myVillageLabel="내 마을 만들기" />;
}
