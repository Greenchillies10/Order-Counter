// Menu card loader: live design from Order-Menu, bundled copy if offline or unreachable.
const BASE = 'https://greenchillies10.github.io/Order-Menu/';

const live = navigator.onLine === false ? Promise.reject() : Promise.race([
  import(`${BASE}menu-card.js`),
  new Promise((_, no) => setTimeout(no, 4000))
]);
const source = live.catch(() => import('./menu-card.js?v=1'));

// Returns at once, so a slow network never holds up the rest of the app.
export function menuCard(options) {
  const button = options.button;
  let card, tapped = false;
  if (button) button.onclick = () => { tapped = true };

  const build = ({ menuCard }) => {
    card = menuCard(options);
    // If the live stylesheet fails, use the bundled one.
    const css = document.querySelector(`link[href^="${BASE}menu-card.css"]`);
    if (css) css.onerror = () => { css.onerror = null; css.href = new URL('./menu-card.css?v=1', import.meta.url) };
    if (tapped) button.click();
  };

  source.then(build).catch(async () => {
    document.getElementById('mc')?.remove();
    build(await import('./menu-card.js?v=1'));
  });
  return { refresh() { card?.refresh() } };
}
