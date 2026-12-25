import { createRoot } from 'react-dom/client';
import { App } from './editor/App';
import './editor/style.css';

createRoot(document.getElementById('root')!).render(<App />);
