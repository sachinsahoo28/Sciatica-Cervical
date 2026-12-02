/**
 * श्री हनुमान जी मंदिर — जड़ी ऑनलाइन ऑर्डर सर्वर
 *
 * Flow:
 *  1. ग्राहक फॉर्म भरता है  ->  POST /api/orders           (सर्वर amount तय करता है, Razorpay order बनाता है)
 *  2. ब्राउज़र में Razorpay Checkout खुलता है
 *  3. पेमेंट के बाद        ->  POST /api/orders/verify    (signature verify, order "paid" हो जाता है)
 *  4. बैकअप के रूप में     ->  POST /api/razorpay/webhook (payment.captured / payment.failed)
 *
 * Orders data/orders.json में सेव होते हैं — बाद में एडमिन पैनल यहीं से मॉनिटर करेगा।
 * कीमत / व्हाट्सएप नंबर data/settings.json में हैं — एडमिन पैनल इन्हें बदल सकेगा।
 */
require('dotenv').config();

const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const Razorpay = require('razorpay');

const PORT = Number(process.env.PORT) || 3000;
const KEY_ID = process.env.RAZORPAY_KEY_ID || '';
const KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || '';
const WEBHOOK_SECRET = process.env.RAZORPAY_WEBHOOK_SECRET || '';

const DATA_DIR = path.join(__dirname, 'data');
const ORDERS_FILE = path.join(DATA_DIR, 'orders.json');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');

const DEFAULT_SETTINGS = {
  productName: 'परंपरागत जड़ी + लाल मौली धागा',
  productPrice: 250,      // ₹ प्रति पैकेट
  deliveryCharge: 0,      // ₹ प्रति ऑर्डर (0 = कीमत में शामिल)
  maxQuantity: 5,
  ordersEnabled: true,
  whatsappNumber: '919876543210',
  businessName: 'श्री हनुमान जी मंदिर, घाऊखेड़ा',
};

const razorpay = KEY_ID && KEY_SECRET ? new Razorpay({ key_id: KEY_ID, key_secret: KEY_SECRET }) : null;
if (!razorpay) {
  console.warn('⚠️  RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET सेट नहीं हैं — .env फ़ाइल बनाएं (.env.example देखें)। पेमेंट काम नहीं करेगा।');
}

/* ------------------------------------------------------------------ */
/* Simple JSON file storage (serialized writes, atomic rename)         */
/* ------------------------------------------------------------------ */
fs.mkdirSync(DATA_DIR, { recursive: true });

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

let writeQueue = Promise.resolve();
function writeJson(file, data) {
  writeQueue = writeQueue.then(() => {
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
    fs.renameSync(tmp, file);
  });
  return writeQueue;
}

function getSettings() {
  return { ...DEFAULT_SETTINGS, ...readJson(SETTINGS_FILE, {}) };
}
if (!fs.existsSync(SETTINGS_FILE)) writeJson(SETTINGS_FILE, DEFAULT_SETTINGS);

// orders एक ही प्रोसेस में बदले जाते हैं, इसलिए हर बदलाव queue में read-modify-write होता है
function updateOrders(mutator) {
  let result;
  writeQueue = writeQueue.then(() => {
    const orders = readJson(ORDERS_FILE, []);
    result = mutator(orders);
    const tmp = `${ORDERS_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(orders, null, 2));
    fs.renameSync(tmp, ORDERS_FILE);
  });
  return writeQueue.then(() => result);
}

function newOrderNumber() {
  const d = new Date(Date.now() + 5.5 * 3600 * 1000); // IST
  const ymd = d.toISOString().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `HMJ-${ymd}-${rand}`;
}

/* ------------------------------------------------------------------ */
/* Validation                                                          */
/* ------------------------------------------------------------------ */
const PAIN_TYPES = ['सायटिका', 'सर्वाइकल', 'दोनों'];

function clean(v, max) {
  return String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
}

function validateOrder(body, settings) {
  const errors = [];
  const o = {
    name: clean(body.name, 80),
    phone: clean(body.phone, 15).replace(/\D/g, ''),
    email: clean(body.email, 120),
    painType: clean(body.painType, 20),
    address: clean(body.address, 400),
    city: clean(body.city, 100),
    pincode: clean(body.pincode, 6),
    quantity: Number.parseInt(body.quantity, 10) || 1,
  };
  if (o.phone.length === 12 && o.phone.startsWith('91')) o.phone = o.phone.slice(2);

  if (o.name.length < 2) errors.push('कृपया पूरा नाम लिखें');
  if (!/^[6-9]\d{9}$/.test(o.phone)) errors.push('कृपया सही 10 अंकों का मोबाइल नंबर लिखें');
  if (o.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(o.email)) errors.push('ईमेल सही नहीं है');
  if (!PAIN_TYPES.includes(o.painType)) errors.push('कृपया तकलीफ चुनें');
  if (o.address.length < 10) errors.push('कृपया पूरा पता लिखें');
  if (o.city.length < 2) errors.push('कृपया शहर / जिला व राज्य लिखें');
  if (!/^[1-9]\d{5}$/.test(o.pincode)) errors.push('कृपया सही 6 अंकों का पिनकोड लिखें');
  if (o.quantity < 1 || o.quantity > settings.maxQuantity) errors.push(`मात्रा 1 से ${settings.maxQuantity} के बीच होनी चाहिए`);
  return { order: o, errors };
}

function priceFor(quantity, settings) {
  const subtotal = settings.productPrice * quantity;
  const total = subtotal + settings.deliveryCharge;
  return { subtotal, delivery: settings.deliveryCharge, total };
}

/* ------------------------------------------------------------------ */
/* Tiny in-memory rate limiter                                         */
/* ------------------------------------------------------------------ */
const hits = new Map();
function rateLimit(limit, windowMs) {
  return (req, res, next) => {
    const key = `${req.ip}:${req.path}`;
    const now = Date.now();
    const arr = (hits.get(key) || []).filter((t) => now - t < windowMs);
    if (arr.length >= limit) {
      return res.status(429).json({ error: 'बहुत अधिक प्रयास — कृपया कुछ देर बाद पुनः प्रयास करें।' });
    }
    arr.push(now);
    hits.set(key, arr);
    next();
  };
}
setInterval(() => hits.clear(), 60 * 60 * 1000).unref();

function safeEqualHex(a, b) {
  const ba = Buffer.from(String(a), 'utf8');
  const bb = Buffer.from(String(b), 'utf8');
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

/* ------------------------------------------------------------------ */
/* App                                                                 */
/* ------------------------------------------------------------------ */
const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

// Webhook को raw body चाहिए (signature verify करने के लिए) — इसलिए json parser से पहले
app.post('/api/razorpay/webhook', express.raw({ type: 'application/json', limit: '1mb' }), async (req, res) => {
  if (!WEBHOOK_SECRET) return res.status(503).send('webhook not configured');
  const signature = req.get('x-razorpay-signature') || '';
  const expected = crypto.createHmac('sha256', WEBHOOK_SECRET).update(req.body).digest('hex');
  if (!safeEqualHex(signature, expected)) return res.status(400).send('invalid signature');

  let event;
  try {
    event = JSON.parse(req.body.toString('utf8'));
  } catch {
    return res.status(400).send('bad json');
  }
  const payment = event?.payload?.payment?.entity;
  if (payment?.order_id) {
    await updateOrders((orders) => {
      const order = orders.find((o) => o.razorpay.orderId === payment.order_id);
      if (!order) return;
      if (event.event === 'payment.captured' || event.event === 'order.paid') {
        if (order.status !== 'paid') {
          order.status = 'paid';
          order.paidAt = new Date().toISOString();
        }
        order.razorpay.paymentId = payment.id;
        order.razorpay.method = payment.method || order.razorpay.method;
        order.updatedAt = new Date().toISOString();
      } else if (event.event === 'payment.failed' && order.status !== 'paid') {
        order.status = 'failed';
        order.failureReason = payment.error_description || 'payment failed';
        order.updatedAt = new Date().toISOString();
      }
    });
  }
  res.json({ ok: true });
});

app.use(express.json({ limit: '20kb' }));

// फ्रंटएंड के लिए सार्वजनिक सेटिंग्स (कीमत, व्हाट्सएप नंबर आदि)
app.get('/api/config', (req, res) => {
  const s = getSettings();
  res.json({
    productName: s.productName,
    productPrice: s.productPrice,
    deliveryCharge: s.deliveryCharge,
    maxQuantity: s.maxQuantity,
    ordersEnabled: s.ordersEnabled && Boolean(razorpay),
    whatsappNumber: s.whatsappNumber,
    businessName: s.businessName,
  });
});

// Step 1: ऑर्डर बनाएं + Razorpay order
app.post('/api/orders', rateLimit(15, 10 * 60 * 1000), async (req, res) => {
  const settings = getSettings();
  if (!settings.ordersEnabled) return res.status(503).json({ error: 'ऑनलाइन ऑर्डर अभी अस्थायी रूप से बंद हैं।' });
  if (!razorpay) return res.status(503).json({ error: 'पेमेंट गेटवे अभी उपलब्ध नहीं है। कृपया व्हाट्सएप पर संपर्क करें।' });

  const { order: input, errors } = validateOrder(req.body || {}, settings);
  if (errors.length) return res.status(400).json({ error: errors[0], errors });

  const price = priceFor(input.quantity, settings);
  const orderNumber = newOrderNumber();

  let rzpOrder;
  try {
    rzpOrder = await razorpay.orders.create({
      amount: price.total * 100, // paise
      currency: 'INR',
      receipt: orderNumber,
      notes: { order_number: orderNumber, phone: input.phone, pain_type: input.painType },
    });
  } catch (err) {
    console.error('Razorpay order create failed:', err?.error || err);
    return res.status(502).json({ error: 'पेमेंट शुरू नहीं हो सका। कृपया पुनः प्रयास करें।' });
  }

  const now = new Date().toISOString();
  const record = {
    orderNumber,
    status: 'payment_pending',      // payment_pending | paid | failed
    fulfillment: 'new',              // new | packed | shipped | delivered | cancelled  (एडमिन पैनल)
    trackingNumber: null,
    customer: { name: input.name, phone: input.phone, email: input.email || null },
    painType: input.painType,
    shipping: { address: input.address, city: input.city, pincode: input.pincode },
    item: { name: settings.productName, unitPrice: settings.productPrice, quantity: input.quantity },
    amount: price,                   // ₹ में
    currency: 'INR',
    razorpay: { orderId: rzpOrder.id, paymentId: null, method: null },
    createdAt: now,
    updatedAt: now,
    paidAt: null,
  };
  await updateOrders((orders) => {
    orders.push(record);
  });

  res.json({
    orderNumber,
    keyId: KEY_ID,
    razorpayOrderId: rzpOrder.id,
    amount: rzpOrder.amount,
    currency: rzpOrder.currency,
    businessName: settings.businessName,
    description: `${settings.productName} × ${input.quantity}`,
    prefill: { name: input.name, contact: `+91${input.phone}`, email: input.email || undefined },
  });
});

// Step 2: पेमेंट verify करें
app.post('/api/orders/verify', rateLimit(30, 10 * 60 * 1000), async (req, res) => {
  if (!razorpay) return res.status(503).json({ error: 'पेमेंट गेटवे उपलब्ध नहीं है।' });
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body || {};
  if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
    return res.status(400).json({ error: 'पेमेंट विवरण अधूरा है।' });
  }

  const expected = crypto
    .createHmac('sha256', KEY_SECRET)
    .update(`${razorpay_order_id}|${razorpay_payment_id}`)
    .digest('hex');
  if (!safeEqualHex(razorpay_signature, expected)) {
    return res.status(400).json({ error: 'पेमेंट सत्यापित नहीं हो सका। यदि पैसे कटे हैं तो व्हाट्सएप पर संपर्क करें।' });
  }

  const order = await updateOrders((orders) => {
    const o = orders.find((x) => x.razorpay.orderId === razorpay_order_id);
    if (!o) return null;
    if (o.status !== 'paid') {
      o.status = 'paid';
      o.paidAt = new Date().toISOString();
      o.updatedAt = o.paidAt;
    }
    o.razorpay.paymentId = razorpay_payment_id;
    return { ...o };
  });
  if (!order) return res.status(404).json({ error: 'ऑर्डर नहीं मिला।' });

  res.json({
    ok: true,
    orderNumber: order.orderNumber,
    amount: order.amount.total,
    name: order.customer.name,
    phone: order.customer.phone,
  });
});

// ग्राहक ने पेमेंट विंडो बंद की / पेमेंट फेल हुआ — केवल जानकारी के लिए
app.post('/api/orders/failed', rateLimit(30, 10 * 60 * 1000), async (req, res) => {
  const { razorpay_order_id, reason } = req.body || {};
  if (razorpay_order_id) {
    await updateOrders((orders) => {
      const o = orders.find((x) => x.razorpay.orderId === razorpay_order_id);
      if (o && o.status === 'payment_pending') {
        o.lastPaymentError = clean(reason, 200) || 'cancelled';
        o.updatedAt = new Date().toISOString();
      }
    });
  }
  res.json({ ok: true });
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'], maxAge: '1h' }));

app.listen(PORT, () => {
  console.log(`🚩 सर्वर चालू: http://localhost:${PORT}`);
});
