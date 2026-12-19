require('dotenv').config();
const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { MongoClient } = require('mongodb');

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, 'data');
const ORDERS_FILE = path.join(DATA_DIR, 'orders.json');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(ORDERS_FILE)) fs.writeFileSync(ORDERS_FILE, '[]', 'utf8');

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// ---------------------------------------------------------
// Optional Permanent Database (MongoDB Atlas Free Tier)
// ---------------------------------------------------------
let ordersCollection = null;
let storageMode = 'local-json';

async function initDatabase() {
  const uri = (process.env.MONGODB_URI || '').trim();
  if (!uri) {
    console.log('MONGODB_URI not set — using local data/orders.json fallback.');
    return;
  }
  try {
    const client = new MongoClient(uri);
    await client.connect();
    const db = client.db('utsav_pamphlet_studio');
    ordersCollection = db.collection('orders');
    await ordersCollection.createIndex({ createdAt: -1 });
    storageMode = 'mongodb-atlas';
    console.log('Connected to MongoDB Atlas (permanent order storage active).');
  } catch (err) {
    console.error('MongoDB connection failed, falling back to local JSON:', err.message);
  }
}

// ---------------------------------------------------------
// Optional Razorpay SDK Initialization
// ---------------------------------------------------------
let razorpay = null;
const rzpKey = (process.env.RAZORPAY_KEY_ID || '').trim();
const rzpSecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
if (rzpKey && rzpSecret && rzpKey.startsWith('rzp_')) {
  const Razorpay = require('razorpay');
  razorpay = new Razorpay({ key_id: rzpKey, key_secret: rzpSecret });
  console.log('Razorpay online checkout enabled.');
}

// ---------------------------------------------------------
// Storage Abstraction (MongoDB Atlas OR Local JSON)
// ---------------------------------------------------------
async function listOrders() {
  if (ordersCollection) {
    return ordersCollection.find({}, { projection: { _id: 0 } }).sort({ createdAt: -1 }).limit(200).toArray();
  }
  try {
    return JSON.parse(fs.readFileSync(ORDERS_FILE, 'utf8'));
  } catch {
    return [];
  }
}

async function insertOrder(order) {
  if (ordersCollection) {
    await ordersCollection.insertOne({ ...order });
    return;
  }
  const orders = await listOrders();
  orders.unshift(order);
  fs.writeFileSync(ORDERS_FILE, JSON.stringify(orders, null, 2), 'utf8');
}

async function updateOrderFields(orderId, fields) {
  if (ordersCollection) {
    await ordersCollection.updateOne({ id: orderId }, { $set: fields });
    return;
  }
  const orders = await listOrders();
  const target = orders.find(o => o.id === orderId);
  if (target) {
    Object.assign(target, fields);
    fs.writeFileSync(ORDERS_FILE, JSON.stringify(orders, null, 2), 'utf8');
  }
}

function checkAdminKey(req, res) {
  const key = req.query.key || req.headers['x-admin-key'];
  if (process.env.ADMIN_KEY && key !== process.env.ADMIN_KEY) {
    res.status(401).json({ error: 'Invalid admin key.' });
    return false;
  }
  return true;
}

// ---------------------------------------------------------
// API Routes
// ---------------------------------------------------------
app.get('/api/config', (req, res) => {
  res.json({
    businessName: process.env.BUSINESS_NAME || 'Utsav & Co.',
    whatsapp: process.env.BUSINESS_WHATSAPP || '919839011223',
    upiId: process.env.BUSINESS_UPI_ID || 'utsavstudio@upi',
    razorpayEnabled: Boolean(razorpay),
    razorpayKeyId: razorpay ? rzpKey : null,
    storageMode
  });
});

app.post('/api/orders', async (req, res) => {
  try {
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

    await insertOrder(order);
    res.status(201).json({ success: true, order, storageMode });
  } catch (err) {
    res.status(500).json({ error: 'Failed to save order.', details: err.message });
  }
});

app.get('/api/orders', async (req, res) => {
  if (!checkAdminKey(req, res)) return;
  try {
    const orders = await listOrders();
    res.json({ orders, storageMode, razorpayEnabled: Boolean(razorpay) });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load orders.' });
  }
});

app.patch('/api/orders/:id/status', async (req, res) => {
  if (!checkAdminKey(req, res)) return;
  const status = String((req.body && req.body.status) || '').trim();
  if (!status) return res.status(400).json({ error: 'Status is required.' });
  try {
    await updateOrderFields(req.params.id, { status });
    res.json({ success: true, id: req.params.id, status });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update status.' });
  }
});

app.post('/api/razorpay/create-order', async (req, res) => {
  if (!razorpay) {
    return res.status(503).json({ error: 'Razorpay is not configured yet.' });
  }
  const amountInRupees = Number(req.body.amount);
  if (!amountInRupees || amountInRupees <= 0) {
    return res.status(400).json({ error: 'Valid amount in INR is required.' });
  }
  try {
    const rzpOrder = await razorpay.orders.create({
      amount: Math.round(amountInRupees * 100),
      currency: 'INR',
      receipt: `rcpt_${Date.now()}`
    });
    res.json({ success: true, order: rzpOrder, keyId: rzpKey });
  } catch (err) {
    res.status(500).json({ error: 'Could not create Razorpay order.', details: err.message });
  }
});

app.post('/api/razorpay/verify', async (req, res) => {
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature, orderId } = req.body || {};
  if (!rzpSecret) {
    return res.status(503).json({ error: 'Razorpay secret not configured.' });
  }
  const expected = crypto
    .createHmac('sha256', rzpSecret)
    .update(`${razorpay_order_id}|${razorpay_payment_id}`)
    .digest('hex');

  if (expected !== razorpay_signature) {
    return res.status(400).json({ verified: false, error: 'Signature mismatch.' });
  }

  await updateOrderFields(orderId, {
    status: 'Advance Paid (Razorpay)',
    paymentId: razorpay_payment_id
  });
  res.json({ verified: true });
});

initDatabase().then(() => {
  app.listen(PORT, () => {
    console.log(`Utsav & Co. server running on port ${PORT} (${storageMode})`);
  });
});
