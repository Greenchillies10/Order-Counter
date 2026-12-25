(function () {
  function getPaidOrderCounts() {
    const counts = {};
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        const raw = localStorage.getItem(key);
        if (!raw || (raw[0] !== '[' && raw[0] !== '{')) continue;
        const parsed = JSON.parse(raw);
        const arr = Array.isArray(parsed) ? parsed : Object.values(parsed || {});
        for (const o of arr) {
          if (o && typeof o === 'object' && o.paid && o.phone) {
            const p = String(o.phone).replace(/\D/g, '').slice(-10);
            if (p.length === 10) counts[p] = (counts[p] || 0) + 1;
          }
        }
      }
    } catch (_) {}
    return counts;
  }

  function decorateCards() {
    const counts = getPaidOrderCounts();
    document.querySelectorAll('a[href^="tel:"]').forEach((link) => {
      const card = link.closest('.order-card, [data-order-id], .card') || link.parentElement?.parentElement;
      if (!card || card.querySelector('.gc-cust-badge')) return;
      const phone = (link.getAttribute('href') || '').replace(/\D/g, '').slice(-10);
      if (phone.length !== 10) return;
      const paidCount = counts[phone] || 0;
      const badge = document.createElement('span');
      badge.className = 'gc-cust-badge';
      badge.style.cssText = paidCount > 0
        ? 'display:inline-block;margin-left:6px;padding:2px 7px;border-radius:999px;font-size:11px;font-weight:700;background:#dcfce7;color:#166534;'
        : 'display:inline-block;margin-left:6px;padding:2px 7px;border-radius:999px;font-size:11px;font-weight:700;background:#fef3c7;color:#92400e;';
      badge.textContent = paidCount > 0 ? `✅ Repeat (${paidCount})` : '🆕 New Number';
      link.insertAdjacentElement('afterend', badge);
    });
  }

  new MutationObserver(decorateCards).observe(document.body, { childList: true, subtree: true });
  setInterval(decorateCards, 3000);
})();
