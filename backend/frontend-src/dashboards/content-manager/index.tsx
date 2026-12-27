/** EnejiStats Content Manager Dashboard — Vite entry point. Mounts into the thin FastAPI shell (#app). */
import { render } from 'preact';
import ContentManagerApp from './ContentManagerApp';
import './styles/dashboard.css';
// Form, chip and note styles are used by every tab, so they load with the shell.
import './tabs/matchcentre/matchcentre.css';
import './content-manager.css';

const mount = document.getElementById('app');
if (mount) {
  mount.textContent = '';
  render(<ContentManagerApp />, mount);
}
