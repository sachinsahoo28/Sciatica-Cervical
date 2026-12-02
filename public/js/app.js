/* श्री हनुमान जी मंदिर — फ्रंटएंड लॉजिक
 * - मंदिर का लाइव स्टेटस (Asia/Kolkata)
 * - सर्वर से कीमत / व्हाट्सएप नंबर
 * - ऑर्डर फॉर्म -> Razorpay Checkout -> पेमेंट verify -> ऑर्डर कन्फर्म
 */
(function () {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const state = {
    config: {
      productName: 'परंपरागत जड़ी + लाल मौली धागा',
      productPrice: 250,
      deliveryCharge: 0,
      maxQuantity: 5,
      ordersEnabled: true,
      whatsappNumber: '919876543210',
    },
    busy: false,
  };

  const rupee = (n) => '₹' + Number(n).toLocaleString('en-IN');

  /* ---------------- Temple live status ---------------- */
  function updateTempleStatus() {
    const pill = $('#live-status-pill');
    const text = $('#live-status-text');
    if (!pill || !text) return;
    try {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Kolkata', hour12: false, weekday: 'short', hour: '2-digit',
      }).formatToParts(new Date());
      const weekday = parts.find((p) => p.type === 'weekday').value;
      const hour = parseInt(parts.find((p) => p.type === 'hour').value, 10) % 24;
      const isTempleDay = weekday === 'Sun' || weekday === 'Tue';
      const isOpen = isTempleDay && hour >= 7 && hour < 16;
      const base = 'inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-sm font-bold border ';

      if (isOpen) {
        pill.className = base + 'bg-emerald-100 text-emerald-900 border-emerald-300';
        text.innerHTML = '🟢 <strong>आज मंदिर में जड़ी बांधी जा रही है</strong> — अभी खुला है (शाम 4:00 बजे तक)';
      } else if (isTempleDay) {
        pill.className = base + 'bg-amber-100 text-amber-900 border-amber-300';
        text.textContent = '🚩 आज मंदिर का दिन है (सेवा समय: सुबह 7:00 से शाम 4:00 बजे तक)';
      } else {
        pill.className = base + 'bg-neutral-100 text-neutral-800 border-neutral-300';
        text.textContent = '🗓️ आगामी जड़ी सेवा: रविवार व मंगलवार (सुबह 7:00 से शाम 4:00)';
      }
    } catch (e) {
      text.textContent = 'हर रविवार और मंगलवार, सुबह 7:00 से शाम 4:00 बजे तक';
    }
  }

  /* ---------------- Video modal ---------------- */
  window.openVideoModal = function () {
    $('#videoModal').classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  };
  window.closeVideoModal = function () {
    $('#videoModal').classList.add('hidden');
    document.body.style.overflow = '';
  };
  window.scrollToOrder = function () {
    const el = $('#order-now');
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') window.closeVideoModal();
  });

  /* ---------------- Config & pricing ---------------- */
  function applyWhatsappNumber(num) {
    $$('[data-wa-link]').forEach((a) => {
      try {
        const url = new URL(a.href);
        url.pathname = '/' + num;
        a.href = url.toString();
      } catch (e) { /* ignore */ }
    });
  }

  function getQty() {
    const input = $('#quantity');
    let q = parseInt(input.value, 10);
    if (!Number.isFinite(q) || q < 1) q = 1;
    if (q > state.config.maxQuantity) q = state.config.maxQuantity;
    return q;
  }

  function renderPrice() {
    const c = state.config;
    const qty = getQty();
    const subtotal = c.productPrice * qty;
    const total = subtotal + c.deliveryCharge;
    $$('[data-product-name]').forEach((el) => (el.textContent = c.productName));
    $$('[data-qty]').forEach((el) => (el.textContent = qty));
    $$('[data-subtotal]').forEach((el) => (el.textContent = rupee(subtotal)));
    $$('[data-delivery]').forEach((el) => (el.textContent = c.deliveryCharge > 0 ? rupee(c.deliveryCharge) : 'शामिल'));
    $$('[data-total]').forEach((el) => (el.textContent = rupee(total)));
    $$('[data-total-num]').forEach((el) => (el.textContent = total.toLocaleString('en-IN')));
  }

  async function loadConfig() {
    try {
      const res = await fetch('/api/config', { headers: { Accept: 'application/json' } });
      if (!res.ok) throw new Error('config ' + res.status);
      Object.assign(state.config, await res.json());
    } catch (e) {
      console.warn('Config load failed, using defaults', e);
    }
    $('#quantity').max = state.config.maxQuantity;
    applyWhatsappNumber(state.config.whatsappNumber);
    renderPrice();
    if (!state.config.ordersEnabled) {
      showError('ऑनलाइन ऑर्डर अभी अस्थायी रूप से बंद हैं। कृपया व्हाट्सएप पर संपर्क करें।');
      $('#submitBtn').disabled = true;
    }
  }

  /* ---------------- Form helpers ---------------- */
  function showError(msg) {
    const box = $('#formError');
    box.textContent = msg;
    box.classList.remove('hidden');
  }
  function clearError() {
    const box = $('#formError');
    box.textContent = '';
    box.classList.add('hidden');
  }

  function setBusy(busy, label) {
    state.busy = busy;
    const btn = $('#submitBtn');
    btn.disabled = busy;
    const lbl = $('#submitLabel');
    if (busy) {
      lbl.dataset.original = lbl.dataset.original || lbl.innerHTML;
      lbl.textContent = label || 'कृपया प्रतीक्षा करें...';
    } else if (lbl.dataset.original) {
      lbl.innerHTML = lbl.dataset.original;
      delete lbl.dataset.original;
      renderPrice();
    }
  }

  const MESSAGES = {
    name: 'कृपया श्रद्धालु का पूरा नाम लिखें।',
    phone: 'कृपया सही 10 अंकों का मोबाइल नंबर लिखें।',
    email: 'कृपया सही ईमेल लिखें या खाली छोड़ दें।',
    address: 'कृपया डिलीवरी का पूरा पता लिखें (कम से कम 10 अक्षर)।',
    city: 'कृपया शहर / जिला व राज्य लिखें।',
    pincode: 'कृपया सही 6 अंकों का पिनकोड लिखें।',
    quantity: 'कृपया पैकेट की सही संख्या चुनें।',
  };

  function validateForm(form) {
    $$('input, textarea', form).forEach((el) => el.classList.remove('border-red-500'));
    for (const el of $$('input[name], textarea[name]', form)) {
      if (el.type === 'radio') continue;
      if (el.type !== 'number') el.value = el.value.trim();
      if (!el.checkValidity()) {
        el.classList.add('border-red-500');
        el.focus();
        return MESSAGES[el.name] || 'कृपया सभी आवश्यक जानकारी भरें।';
      }
    }
    return null;
  }

  function collect(form) {
    const fd = new FormData(form);
    return {
      name: (fd.get('name') || '').trim(),
      phone: (fd.get('phone') || '').replace(/\D/g, ''),
      email: (fd.get('email') || '').trim(),
      painType: fd.get('painType'),
      address: (fd.get('address') || '').trim(),
      city: (fd.get('city') || '').trim(),
      pincode: (fd.get('pincode') || '').trim(),
      quantity: getQty(),
    };
  }

  async function postJson(url, body) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
    });
    let data = {};
    try { data = await res.json(); } catch (e) { /* ignore */ }
    if (!res.ok) throw new Error(data.error || 'कुछ गड़बड़ हो गई। कृपया पुनः प्रयास करें।');
    return data;
  }

  /* ---------------- Order + Razorpay ---------------- */
  async function handleSubmit(e) {
    e.preventDefault();
    if (state.busy) return;
    clearError();

    const form = e.currentTarget;
    const invalid = validateForm(form);
    if (invalid) return showError(invalid);

    if (typeof window.Razorpay !== 'function') {
      return showError('पेमेंट गेटवे लोड नहीं हुआ। कृपया इंटरनेट जांचें और पेज रीफ़्रेश करें।');
    }

    const payload = collect(form);
    setBusy(true, 'पेमेंट विंडो खुल रही है...');

    let order;
    try {
      order = await postJson('/api/orders', payload);
    } catch (err) {
      setBusy(false);
      return showError(err.message);
    }

    const rzp = new window.Razorpay({
      key: order.keyId,
      order_id: order.razorpayOrderId,
      amount: order.amount,
      currency: order.currency,
      name: order.businessName,
      description: order.description,
      prefill: order.prefill,
      notes: { order_number: order.orderNumber },
      theme: { color: '#E65100' },
      retry: { enabled: true },
      modal: {
        confirm_close: true,
        ondismiss: function () {
          setBusy(false);
          showError('भुगतान पूरा नहीं हुआ। ऑर्डर कन्फर्म करने के लिए कृपया पुनः "भुगतान करें" दबाएं।');
          postJson('/api/orders/failed', { razorpay_order_id: order.razorpayOrderId, reason: 'dismissed' }).catch(() => {});
        },
      },
      handler: async function (response) {
        setBusy(true, 'भुगतान की पुष्टि हो रही है...');
        try {
          const result = await postJson('/api/orders/verify', response);
          showSuccess(result);
        } catch (err) {
          setBusy(false);
          showError(err.message + ' (Payment ID: ' + response.razorpay_payment_id + ')');
        }
      },
    });

    rzp.on('payment.failed', function (resp) {
      const reason = (resp && resp.error && resp.error.description) || 'payment failed';
      postJson('/api/orders/failed', { razorpay_order_id: order.razorpayOrderId, reason }).catch(() => {});
    });

    rzp.open();
  }

  function showSuccess(result) {
    setBusy(false);
    $('#orderForm').classList.add('hidden');
    $('#successOrderNo').textContent = result.orderNumber;
    $('#successAmount').textContent = rupee(result.amount);
    $('#successPhone').textContent = result.phone;

    const wa = $('#successWhatsapp');
    const msg = `जय श्री राम! मैंने जड़ी का ऑनलाइन ऑर्डर किया है।\nऑर्डर नंबर: ${result.orderNumber}\nनाम: ${result.name}`;
    wa.href = `https://wa.me/${state.config.whatsappNumber}?text=${encodeURIComponent(msg)}`;

    const box = $('#orderSuccess');
    box.classList.remove('hidden');
    box.scrollIntoView({ behavior: 'smooth', block: 'center' });
    box.focus({ preventScroll: true });
  }

  function resetForNewOrder() {
    const form = $('#orderForm');
    form.reset();
    clearError();
    $('#orderSuccess').classList.add('hidden');
    form.classList.remove('hidden');
    renderPrice();
    $('#fullName').focus();
  }

  /* ---------------- Init ---------------- */
  document.addEventListener('DOMContentLoaded', () => {
    updateTempleStatus();
    setInterval(updateTempleStatus, 60 * 1000);

    $$('[data-year]').forEach((el) => (el.textContent = new Date().getFullYear()));

    const qty = $('#quantity');
    $$('[data-qty-step]').forEach((btn) =>
      btn.addEventListener('click', () => {
        qty.value = Math.min(state.config.maxQuantity, Math.max(1, getQty() + Number(btn.dataset.qtyStep)));
        renderPrice();
      })
    );
    qty.addEventListener('input', renderPrice);
    qty.addEventListener('blur', () => { qty.value = getQty(); renderPrice(); });

    // केवल अंक
    ['#phone', '#pincode'].forEach((sel) => {
      const el = $(sel);
      el.addEventListener('input', () => { el.value = el.value.replace(/\D/g, ''); });
    });

    $('#orderForm').addEventListener('input', (e) => e.target.classList.remove('border-red-500'));
    $('#orderForm').addEventListener('submit', handleSubmit);
    $('#newOrderBtn').addEventListener('click', resetForNewOrder);

    loadConfig();
  });
})();
