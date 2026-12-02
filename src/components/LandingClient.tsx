'use client';
import dynamic from 'next/dynamic';
import { Loading } from './ClientVillage';

const Landing = dynamic(() => import('./Landing'), { ssr: false, loading: Loading });
export default function LandingClient() {
  return <Landing />;
}
