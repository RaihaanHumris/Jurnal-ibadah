import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Daftarkan Service Worker PWA agar aplikasi dapat dipasang dan tetap aktif saat offline
registerSW({ immediate: true });

createRoot(document.getElementById('root')!).render(<App />);
