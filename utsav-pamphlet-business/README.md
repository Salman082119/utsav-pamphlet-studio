# Utsav & Co. — Live Celebration Pamphlet Business Website

Complete production package (Frontend + Node.js/Express Backend) for Wedding, Birthday, Anniversary, Engagement, Griha Pravesh, Baby Shower & All Functions Pamphlets.

## What's Inside
- `public/index.html` — Full responsive website with EN/हिंदी templates, custom photo upload, live pamphlet designer, PNG/PDF export, UPI 30% advance checkout, and direct WhatsApp order forwarding.
- `server.js` — Node.js + Express backend with order persistence (`data/orders.json`), `/api/orders`, and Razorpay order creation + HMAC signature verification (`/api/razorpay/create-order`, `/api/razorpay/verify`).
- `.env.example` — Environment variables template for your real WhatsApp number, UPI ID, and Razorpay keys.

## Quick Start (Local Run)
1. Install Node.js (v18+).
2. Copy `.env.example` to `.env` and fill in your `BUSINESS_NAME`, `BUSINESS_WHATSAPP` (e.g., `9198XXXXXXXX`), `BUSINESS_UPI_ID`, and optional Razorpay keys.
3. Run:
   ```bash
   npm install
   npm start
   ```
4. Open `http://localhost:3000` in your browser.
5. View all saved customer orders at `http://localhost:3000/api/orders?key=YOUR_ADMIN_KEY`.

## Live Hosting (Hinglish Guide)
- **Free / Easy Hosting (Render.com / Railway.app):**
  1. Is folder ko GitHub repo mein push karein.
  2. Render.com par **New Web Service** banayein aur repo connect karein.
  3. Build Command: `npm install` | Start Command: `npm start`.
  4. Environment Variables mein `.env` wali values (`BUSINESS_WHATSAPP`, `BUSINESS_UPI_ID`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `ADMIN_KEY`) daal dein.
  5. Deploy hote hi aapki live business website online ho jayegi!
