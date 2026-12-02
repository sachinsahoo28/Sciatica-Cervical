# श्री हनुमान जी मंदिर — परंपरागत जड़ी ऑनलाइन ऑर्डर

ग्राहक फॉर्म भरता है → Razorpay पेमेंट विंडो खुलती है → भुगतान सफल होने पर सर्वर signature verify करता है → ऑर्डर `paid` होकर सेव हो जाता है।

## चलाने का तरीका

```bash
npm install
cp .env.example .env   # फिर .env में Razorpay keys डालें
npm start              # http://localhost:3000
```

Node.js 18 या उससे नया चाहिए।

## Razorpay सेटअप

1. [Razorpay Dashboard](https://dashboard.razorpay.com) → **Account & Settings → API Keys** से Key ID और Key Secret बनाएं।
2. टेस्टिंग के लिए `rzp_test_...` keys इस्तेमाल करें (टेस्ट UPI: `success@razorpay`)। लाइव होने पर `rzp_live_...` डालें।
3. (सलाह दी जाती है) **Webhooks** में URL `https://<आपकी-साइट>/api/razorpay/webhook` जोड़ें, events: `payment.captured`, `payment.failed`, `order.paid`। जो secret डालें वही `.env` में `RAZORPAY_WEBHOOK_SECRET` में लिखें। इससे अगर ग्राहक का इंटरनेट पेमेंट के बाद बंद हो जाए तब भी ऑर्डर `paid` हो जाएगा।

## फ़ाइलें

| फ़ाइल | काम |
|---|---|
| `public/index.html` | पूरी वेबसाइट (डिज़ाइन के अनुसार) |
| `public/js/app.js` | मंदिर का लाइव समय, कीमत, फॉर्म व Razorpay Checkout |
| `src/styles.css`, `tailwind.config.js` | स्टाइल का सोर्स — बदलने के बाद `npm run build:css` चलाएं |
| `public/css/styles.css` | बना हुआ CSS (कमिट किया गया है, सर्वर पर बिल्ड की ज़रूरत नहीं) |
| `public/images/hero.jpg` | हीरो फोटो — अपनी जड़ी/मंदिर की फोटो इसी नाम से रखें |
| `server.js` | API: ऑर्डर बनाना, पेमेंट verify, webhook |
| `data/settings.json` | कीमत, डिलीवरी चार्ज, अधिकतम मात्रा, व्हाट्सएप नंबर (एडमिन पैनल यहीं बदलेगा) |
| `data/orders.json` | सारे ऑर्डर (git में नहीं जाता; एडमिन पैनल यहीं से मॉनिटर करेगा) |

## API

| Method | Path | काम |
|---|---|---|
| GET | `/api/config` | फ्रंटएंड के लिए कीमत, व्हाट्सएप नंबर |
| POST | `/api/orders` | फॉर्म डेटा → ऑर्डर + Razorpay order बनाता है (कीमत सर्वर तय करता है) |
| POST | `/api/orders/verify` | पेमेंट signature verify करके ऑर्डर `paid` करता है |
| POST | `/api/orders/failed` | पेमेंट रद्द/फेल होने की जानकारी |
| POST | `/api/razorpay/webhook` | Razorpay webhook (बैकअप पुष्टि) |

## ऑर्डर का स्वरूप (`data/orders.json`)

- `status`: `payment_pending` → `paid` (या `failed`)
- `fulfillment`: `new` → `packed` → `shipped` → `delivered` / `cancelled` (एडमिन पैनल बदलेगा)
- `trackingNumber`, `customer`, `shipping`, `item`, `amount`, `razorpay.orderId/paymentId`

## आगे: एडमिन पैनल

अगले चरण में एडमिन पैनल: लॉगिन, ऑर्डर लिस्ट/फ़िल्टर, फुलफ़िलमेंट स्टेटस व ट्रैकिंग नंबर, और कीमत/व्हाट्सएप नंबर की सेटिंग्स।
