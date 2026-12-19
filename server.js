require('dotenv').config();
const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, 'data');
const ORDERS_FILE = path.join(DATA_DIR, 'orders.json');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(ORDERS_FILE)) fs.writeFileSync(ORDERS_FILE, '[]', 'utf8');

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// Optional Razorpay SDK initialization
let razorpay = null;
if (process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET) {
  const Razorpay = require('razorpay');
  razorpay = new Razorpay({
    key_id: process.env.RAZORPAY_KEY_ID,
    key_secret: process.env.RAZORPAY_KEY_SECRET
  });
}

function readOrders() {
  try {
    return JSON.parse(fs.readFileSync(ORDERS_FILE, 'utf8'));
  } catch {
    return [];
  }
}

function saveOrders(orders) {
  fs.writeFileSync(ORDERS_FILE, JSON.stringify(orders, null, 2), 'utf8');
}

// Public config for frontend
app.get('/api/config', (req, res) => {
  res.json({
    businessName: process.env.BUSINESS_NAME || 'Utsav & Co.',
    whatsapp: process.env.BUSINESS_WHATSAPP || '919839011223',
    upiId: process.env.BUSINESS_UPI_ID || 'utsavstudio@upi',
    razorpayEnabled: Boolean(razorpay),
    razorpayKeyId: process.env.RAZORPAY_KEY_ID || null
  });
});

// Create & persist a new print order
app.post('/api/orders', (req, res) => {
  const body = req.body || {};
  if (!body.name || !body.phone) {
    return res.status(400).json({ error: 'Customer name and phone are required.' });
  }

  const order = {
    id: body.id || `UTS-${Date.now().toString().slice(-6)}`,
    name: String(body.name).trim(),
    phone: String(body.phone).trim(),
    city: String(body.city || '').trim(),
    designTitle: String(body.designTitle || '').trim(),
    occasion: String(body.occasion || 'Celebration').trim(),
    packageName: String(body.packageName || '').trim(),
    qtyLabel: String(body.qtyLabel || '').trim(),
    total: Number(body.total) || 0,
    payModeLabel: String(body.payModeLabel || 'UPI'),
    upiRef: String(body.upiRef || '').trim(),
    notes: String(body.notes || '').trim(),
    status: body.status || 'New Order',
    createdAt: new Date().toISOString()
  };

  const orders = readOrders();
  orders.unshift(order);
  saveOrders(orders);

  res.status(201).json({ success: true, order });
});

// Admin-protected orders list (pass ?key=YOUR_ADMIN_KEY)
app.get('/api/orders', (req, res) => {
  const key = req.query.key || req.headers['x-admin-key'];
  if (process.env.ADMIN_KEY && key !== process.env.ADMIN_KEY) {
    return res.status(401).json({ error: 'Invalid admin key.' });
  }
  res.json({ orders: readOrders() });
});

// Create Razorpay order (for 30% advance or full payment)
app.post('/api/razorpay/create-order', async (req, res) => {
  if (!razorpay) {
    return res.status(503).json({ error: 'Razorpay is not configured in .env yet.' });
  }
  const amountInRupees = Number(req.body.amount);
  if (!amountInRupees || amountInRupees <= 0) {
    return res.status(400).json({ error: 'Valid amount in INR is required.' });
  }
  try {
    const rzpOrder = await razorpay.orders.create({
      amount: Math.round(amountInRupees * 100), // paise
      currency: 'INR',
      receipt: `rcpt_${Date.now()}`
    });
    res.json({ success: true, order: rzpOrder, keyId: process.env.RAZORPAY_KEY_ID });
  } catch (err) {
    res.status(500).json({ error: 'Could not create Razorpay order.', details: err.message });
  }
});

// Verify Razorpay payment signature
app.post('/api/razorpay/verify', (req, res) => {
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature, orderId } = req.body || {};
  if (!process.env.RAZORPAY_KEY_SECRET) {
    return res.status(503).json({ error: 'Razorpay secret not configured.' });
  }
  const expected = crypto
    .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
    .update(`${razorpay_order_id}|${razorpay_payment_id}`)
    .digest('hex');

  if (expected !== razorpay_signature) {
    return res.status(400).json({ verified: false, error: 'Signature mismatch.' });
  }

  // Mark order as paid in local JSON store
  const orders = readOrders();
  const target = orders.find(o => o.id === orderId);
  if (target) {
    target.status = 'Advance Paid (Razorpay)';
    target.paymentId = razorpay_payment_id;
    saveOrders(orders);
  }
  res.json({ verified: true });
});

app.listen(PORT, () => {
  console.log(`Utsav & Co. Pamphlet Business Server running at http://localhost:${PORT}`);
});
