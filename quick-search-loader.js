// Quick search loader: live copy from Order-Menu, bundled copy if offline or unreachable.
const BASE = 'https://greenchillies10.github.io/Order-Menu/';
const local = () => import('./quick-search.js?v=1');
const live = navigator.onLine === false ? Promise.reject() : Promise.race([
  import(`${BASE}quick-search.js?v=1`),
  new Promise((_, no) => setTimeout(no, 4000))
]);
const source = live.catch(local);

// Returns at once, so a slow network never holds up the rest of the app.
export function quickSearch(options) {
  let list, pending;
  const build = ({ quickSearch }) => {
    list = quickSearch(options);
    const css = document.querySelector(`link[data-qs][href^="${BASE}"]`);
    if (css) css.onerror = () => { css.onerror = null; css.href = new URL('./quick-search.css?v=1', import.meta.url) };
    if (pending) list.open(pending);
  };
  source.then(build).catch(async () => build(await local()));
  return {
    draw() { list?.draw() }, reset() { pending = null; list?.reset() },
    open(c) { pending = c; list?.open(c) }, head: c => list?.head(c), isOpen: c => !!list?.isOpen(c)
  };
}
