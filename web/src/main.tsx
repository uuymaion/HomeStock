import { render } from 'preact';
import './ui/styles.css';
import { registerPWA } from './index';
import { App } from './ui/App';

registerPWA();
render(<App />, document.getElementById('app')!);
