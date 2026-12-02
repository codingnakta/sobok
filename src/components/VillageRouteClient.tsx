'use client';
import dynamic from 'next/dynamic';
import { Loading } from './ClientVillage';

const VillageRoute = dynamic(() => import('./VillageRoute'), { ssr: false, loading: Loading });
export default function VillageRouteClient({ slug }: { slug: string }) {
  return <VillageRoute slug={slug} />;
}
