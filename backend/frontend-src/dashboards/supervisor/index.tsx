/** EnejiStats Supervisor Dashboard — Vite entry point. Mounts into the thin FastAPI shell (#app). */
import { render } from 'preact';
import SupervisorApp from './SupervisorApp';
import './styles/dashboard.css';
import './styles/base.css';
import './supervisor.css';

const mount = document.getElementById('app');
if (mount) {
  mount.textContent = '';
  render(<SupervisorApp />, mount);
}
