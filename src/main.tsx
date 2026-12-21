import { render } from 'preact';
import { App } from './app';
import './styles/app.css';
import './styles/schermen.css';

render(<App />, document.getElementById('app')!);

// Service worker alleen in productie (niet tijdens `netlify dev`).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
