'use client';
// The village needs the browser (canvas, localStorage), so it is never rendered on the server.
import dynamic from 'next/dynamic';

const VillageScreen = dynamic(() => import('./VillageScreen'), {
  ssr: false,
  loading: () => <div style={{ position: 'fixed', inset: 0, background: '#101839' }} />,
});

export default function ClientVillage() {
  return <VillageScreen />;
}
