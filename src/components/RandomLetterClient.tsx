'use client';
import dynamic from 'next/dynamic';
import { Loading } from './ClientVillage';

const RandomLetter = dynamic(() => import('./RandomLetter'), { ssr: false, loading: Loading });
export default function RandomLetterClient() {
  return <RandomLetter />;
}
