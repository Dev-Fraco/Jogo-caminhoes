// Rap10 Delivery para computador (Windows): abre o mesmo app do celular numa janela.
const { app, BrowserWindow, shell, session } = require('electron');
const path = require('path');

if (!app.requestSingleInstanceLock()) app.quit();

let win;
const isExternal = (url) => !url.startsWith('file://');

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 380,
    minHeight: 600,
    title: 'Rap10 Delivery',
    backgroundColor: '#f3f3f5',
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { contextIsolation: true, sandbox: true },
  });
  // Google Maps, Waze, WhatsApp e telefone abrem no navegador / app do computador.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isExternal(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (isExternal(url)) { e.preventDefault(); shell.openExternal(url); }
  });
  win.loadFile(path.join(__dirname, 'app', 'index.html'));
}

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

app.whenReady().then(() => {
  // Localização (quando o Windows permitir) e nada de pedir outras permissões.
  session.defaultSession.setPermissionRequestHandler((_wc, perm, cb) => cb(perm === 'geolocation' || perm === 'clipboard-sanitized-write'));
  // O serviço de endereços (OpenStreetMap) pede que o app se identifique.
  session.defaultSession.webRequest.onBeforeSendHeaders({ urls: ['https://nominatim.openstreetmap.org/*'] }, (d, cb) => {
    d.requestHeaders['User-Agent'] = 'Rap10Delivery-Desktop/1.0';
    cb({ requestHeaders: d.requestHeaders });
  });
  createWindow();
});

app.on('window-all-closed', () => app.quit());
