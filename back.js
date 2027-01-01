// Android Back: close what is open first, then ask before leaving.
const App = window.Capacitor?.isNativePlatform?.() ? window.Capacitor.Plugins.App : null;

if (App) {
  const dialog = document.createElement('dialog');
  dialog.id = 'leave';
  dialog.innerHTML = `<h2>Leave Order Counter?</h2>
<button class="go wide" data-do="min">Minimize to Background (Keep Receiving Orders)</button>
<button class="wide" data-do="exit">Close App</button>
<small>Closing stops live order alerts and auto-print.</small>
<button class="wide" data-do="stay">Stay</button>`;
  const style = document.createElement('style');
  style.textContent = '#leave{width:min(92vw,420px);background:var(--card);color:var(--ink);border:1px solid var(--line);border-radius:12px;padding:16px}#leave::backdrop{background:#0008}#leave .wide{min-height:48px;margin:8px 0 0}';
  document.head.append(style); document.body.append(dialog);
  dialog.onclick = e => {
    const what = e.target.closest('button')?.dataset.do;
    if (!what) return;
    dialog.close();
    if (what === 'min') App.minimizeApp();
    if (what === 'exit') App.exitApp();
  };
  App.addListener('backButton', () => {
    if (dialog.open) return dialog.close();
    const popup = document.querySelector('#split[open], #move[open], #mapPick[open], #apPick[open], #mc[open]');
    if (popup) return popup.close();
    const cartSheet = document.querySelector('#cartSheet:not(.off) [data-shut]');
    if (cartSheet) return cartSheet.click();
    if (window.editGuard?.()) return;
    const menu = document.querySelector('details.more[open]');
    if (menu) return menu.removeAttribute('open');
    if (window.closeOrderPop?.()) return;
    const sheet = document.getElementById('sheet');
    if (sheet && !sheet.hidden) return sheet.click();
    const ask = document.getElementById('confirm');
    if (!ask.hidden && !document.getElementById('settings').hidden) return document.getElementById('confirmNo').click();
    dialog.showModal();
  });
}
