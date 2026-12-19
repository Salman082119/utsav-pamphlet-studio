// Connects frontend to server.js (MongoDB Atlas + Live Razorpay Checkout)
(function () {
  let serverCfg = { razorpayEnabled: false, razorpayKeyId: null };

  function loadRazorpayScript() {
    return new Promise((resolve) => {
      if (window.Razorpay) return resolve(true);
      const s = document.createElement('script');
      s.src = 'https://checkout.razorpay.com/v1/checkout.js';
      s.onload = () => resolve(true);
      s.onerror = () => resolve(false);
      document.head.appendChild(s);
    });
  }

  window.addEventListener('DOMContentLoaded', async () => {
    try {
      const res = await fetch('/api/config');
      if (res.ok) {
        serverCfg = await res.json();
        if (serverCfg.businessName && typeof state !== 'undefined') {
          state.store.name = serverCfg.businessName;
          state.store.whatsapp = serverCfg.whatsapp || state.store.whatsapp;
          state.store.upi = serverCfg.upiId || state.store.upi;
          if (typeof applyStoreBranding === 'function') applyStoreBranding();
        }
        if (serverCfg.razorpayEnabled) {
          loadRazorpayScript();
        }
      }
    } catch (_) {
      // Static fallback
    }

    const form = document.getElementById('orderForm');
    if (!form) return;

    form.addEventListener('submit', async () => {
      setTimeout(async () => {
        if (typeof state === 'undefined' || !state.orders || !state.orders[0]) return;
        const latest = state.orders[0];

        // 1. Save order permanently to backend (MongoDB Atlas / JSON)
        try {
          await fetch('/api/orders', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(latest)
          });
        } catch (_) {}

        // 2. If customer chose Razorpay AND Razorpay keys are configured on Render, launch live Razorpay popup
        if (state.payMode === 'razorpay' && serverCfg.razorpayEnabled) {
          const ok = await loadRazorpayScript();
          if (!ok || !window.Razorpay) return;
          const advanceAmount = Math.max(1, Math.round(latest.total * 0.3));
          try {
            const createRes = await fetch('/api/razorpay/create-order', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ amount: advanceAmount })
            });
            const data = await createRes.json();
            if (!createRes.ok || !data.order) return;

            const rzp = new window.Razorpay({
              key: data.keyId,
              amount: data.order.amount,
              currency: 'INR',
              name: state.store.name,
              description: `30% Advance for ${latest.designTitle} (${latest.id})`,
              order_id: data.order.id,
              prefill: { name: latest.name, contact: latest.phone },
              theme: { color: '#6E1B2A' },
              handler: async function (response) {
                const verifyRes = await fetch('/api/razorpay/verify', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    razorpay_order_id: response.razorpay_order_id,
                    razorpay_payment_id: response.razorpay_payment_id,
                    razorpay_signature: response.razorpay_signature,
                    orderId: latest.id
                  })
                });
                const vData = await verifyRes.json();
                if (vData.verified) {
                  latest.status = 'Advance Paid (Razorpay)';
                  if (typeof persistAll === 'function') persistAll();
                  if (typeof showToast === 'function') showToast(`Payment verified! Order ${latest.id} confirmed.`);
                }
              }
            });
            rzp.open();
          } catch (_) {}
        }
      }, 60);
    });
  });
})();
