// Opens the web demo as a plain web page in a hidden window, for screenshots over the DevTools port:
// electron web/tools/preview.cjs --url=http://localhost:8765/ --remote-debugging-port=9342
const { app, BrowserWindow } = require('electron');
const url = (process.argv.find(a => a.startsWith('--url=')) || '--url=http://localhost:8765/').slice(6);
app.whenReady().then(() => {
  const w = new BrowserWindow({ show: false, width: 1360, height: 860, webPreferences: { backgroundThrottling: false } });
  w.loadURL(url);
});
