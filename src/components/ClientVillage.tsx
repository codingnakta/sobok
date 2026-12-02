'use client';
// The village needs the browser (canvas, localStorage), so it is never rendered on the server.
import dynamic from 'next/dynamic';

export const Loading = () => <div style={{ position: 'fixed', inset: 0, background: '#101839' }} />;

const DemoVillage = dynamic(() => import('./DemoVillage'), { ssr: false, loading: Loading });

export default function ClientVillage() {
  return <DemoVillage />;
}
