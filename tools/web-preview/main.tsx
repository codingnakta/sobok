// Entry for the standalone test preview (no Next.js server).
import { createRoot } from 'react-dom/client';
import '../../src/app/globals.css';
import DemoVillage from '../../src/components/DemoVillage';

createRoot(document.getElementById('root')!).render(<DemoVillage myVillageHref="#" />);
