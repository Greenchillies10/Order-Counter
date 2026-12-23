// Keeps the menu search boxes visible above the on-screen keyboard.
const style = document.createElement('style');
style.textContent = `
.find{position:sticky;top:env(safe-area-inset-top,0px);z-index:20;background:var(--card);padding:6px 0;scroll-margin-top:env(safe-area-inset-top,0px)}
#online{z-index:30}
.cathead span{text-transform:uppercase}.cathead span small{text-transform:none}
body.searching{padding-bottom:50vh}
`;
document.head.append(style);

for (const input of document.querySelectorAll('.find input')) {
  input.addEventListener('focus', () => {
    document.body.classList.add('searching');
    // Wait for the keyboard animation before scrolling.
    setTimeout(() => {
      if (document.activeElement === input) input.closest('.find').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 150);
  });
  // The extra space stays while there is search text, so tapping + or - does not make the page jump.
  input.addEventListener('blur', () => setTimeout(() => {
    if (document.activeElement !== input && !input.value.trim()) document.body.classList.remove('searching');
  }, 300));
}

// Tapping the clear button keeps the keyboard open.
for (const button of document.querySelectorAll('[data-clear]')) button.addEventListener('mousedown', e => e.preventDefault());
for (const tab of document.querySelectorAll('[data-tab]')) tab.addEventListener('click', () => document.body.classList.remove('searching'));
