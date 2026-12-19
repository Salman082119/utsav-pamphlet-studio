// Automatically connects the frontend to server.js when hosted on Render/Node.js
(function () {
  window.addEventListener('DOMContentLoaded', async () => {
    try {
      const res = await fetch('/api/config');
      if (!res.ok) return;
      const cfg = await res.json();
      if (cfg.businessName && typeof state !== 'undefined') {
        state.store.name = cfg.businessName;
        state.store.whatsapp = cfg.whatsapp || state.store.whatsapp;
        state.store.upi = cfg.upiId || state.store.upi;
        if (typeof applyStoreBranding === 'function') applyStoreBranding();
      }
    } catch (_) {
      // Running statically without Node server
    }

    const form = document.getElementById('orderForm');
    if (form) {
      form.addEventListener('submit', () => {
        setTimeout(() => {
          if (typeof state !== 'undefined' && state.orders && state.orders[0]) {
            fetch('/api/orders', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(state.orders[0])
            }).catch(() => {});
          }
        }, 50);
      });
    }
  });
})();
