// Entry for the standalone test preview (no Next.js server).
import { createRoot } from 'react-dom/client';
import '../../src/app/globals.css';
import VillageScreen from '../../src/components/VillageScreen';

createRoot(document.getElementById('root')!).render(<VillageScreen />);
