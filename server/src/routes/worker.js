import { Router } from 'express';
import { supabase, isSupabaseConfigured, getMonthRange } from '../lib/supabase.js';
import { requireAuth, requireWorker } from '../middleware/auth.js';

const router = Router();
const PRODUCT_TYPES = ['mf_sip', 'mf_lumpsum', 'health_insurance', 'life_insurance'];

router.use(requireAuth, requireWorker);

router.use((req, res, next) => {
  if (!isSupabaseConfigured) {
    return res.status(503).json({ error: 'Supabase is not configured on the server' });
  }
  return next();
});

// Worker dashboard + monthly commission for selected month
router.get('/dashboard', async (req, res) => {
  const { label: selectedMonth, startIso, endIso } = getMonthRange(req.query.month);

  const { data: submissions, error } = await supabase
    .from('client_submissions')
    .select('id, product_type, investment_amount, status, is_active, calculated_commission, approved_at, created_at')
    .eq('worker_id', req.user.id);

  if (error) {
    return res.status(500).json({ error: 'Failed to load worker dashboard' });
  }

  const rows = submissions || [];
  const byProductType = {};
  for (const pt of PRODUCT_TYPES) {
    byProductType[pt] = { count: 0, total_amount: 0 };
  }

  let totalFundSize = 0;
  let customersAcquired = 0;
  let pendingCount = 0;
  let rejectedCount = 0;
  let monthlyCommission = 0;
  let monthlyFundSize = 0;
  let monthlyCustomers = 0;

  for (const sub of rows) {
    if (sub.status === 'pending') {
      pendingCount += 1;
      continue;
    }
    if (sub.status === 'rejected') {
      rejectedCount += 1;
      continue;
    }
    if (sub.status === 'approved' && sub.is_active !== false) {
      const amt = Number(sub.investment_amount || 0);
      const comm = Number(sub.calculated_commission || 0);

      totalFundSize += amt;
      customersAcquired += 1;

      if (byProductType[sub.product_type]) {
        byProductType[sub.product_type].count += 1;
        byProductType[sub.product_type].total_amount += amt;
      }

      if (sub.approved_at && sub.approved_at >= startIso && sub.approved_at < endIso) {
        monthlyCommission += comm;
        monthlyFundSize += amt;
        monthlyCustomers += 1;
      }
    }
  }

  return res.json({
    selected_month: selectedMonth,
    summary: {
      total_submissions: rows.length,
      customers_acquired: customersAcquired,
      pending_count: pendingCount,
      rejected_count: rejectedCount,
      total_fund_size: Number(totalFundSize.toFixed(2)),
      monthly_commission: Number(monthlyCommission.toFixed(2)),
      monthly_fund_size: Number(monthlyFundSize.toFixed(2)),
      monthly_customers: monthlyCustomers,
      by_product_type: byProductType,
    },
  });
});

// List worker's monthly payment receipts and pending monthly balances
router.get('/payments', async (req, res) => {
  const [paymentsRes, submissionsRes] = await Promise.all([
    supabase
      .from('worker_payments')
      .select('id, month, amount, status, note, paid_at')
      .eq('worker_id', req.user.id)
      .order('month', { ascending: false }),
    supabase
      .from('client_submissions')
      .select('calculated_commission, status, is_active, approved_at')
      .eq('worker_id', req.user.id)
      .eq('status', 'approved'),
  ]);

  if (submissionsRes.error) {
    return res.status(500).json({ error: 'Failed to load payments' });
  }

  const paidRows = paymentsRes.error ? [] : paymentsRes.data || [];
  const monthMap = new Map();

  for (const p of paidRows) {
    monthMap.set(p.month, {
      month: p.month,
      amount: Number(p.amount || 0),
      status: 'paid',
      paid_at: p.paid_at,
      note: p.note,
      receipt_id: p.id,
    });
  }

  const earnedByMonth = new Map();
  for (const sub of submissionsRes.data || []) {
    if (sub.is_active === false || !sub.approved_at) continue;
    const m = String(sub.approved_at).slice(0, 7);
    earnedByMonth.set(m, (earnedByMonth.get(m) || 0) + Number(sub.calculated_commission || 0));
  }

  for (const [m, total] of earnedByMonth.entries()) {
    if (!monthMap.has(m)) {
      monthMap.set(m, {
        month: m,
        amount: Number(total.toFixed(2)),
        status: 'pending',
        paid_at: null,
        note: null,
        receipt_id: null,
      });
    }
  }

  const payments = Array.from(monthMap.values()).sort((a, b) => b.month.localeCompare(a.month));
  return res.json({ payments });
});

// List worker's active approved clients
router.get('/clients', async (req, res) => {
  const { data, error } = await supabase
    .from('client_submissions')
    .select('id, client_name, phone, email, product_type, investment_amount, calculated_commission, approved_at, created_at')
    .eq('worker_id', req.user.id)
    .eq('status', 'approved')
    .eq('is_active', true)
    .order('approved_at', { ascending: false });

  if (error) {
    return res.status(500).json({ error: 'Failed to load active clients' });
  }

  return res.json({ clients: data || [] });
});

// List worker's own submissions
router.get('/submissions', async (req, res) => {
  const { data, error } = await supabase
    .from('client_submissions')
    .select('*')
    .eq('worker_id', req.user.id)
    .order('created_at', { ascending: false });

  if (error) {
    return res.status(500).json({ error: 'Failed to load submissions' });
  }

  return res.json({ submissions: data || [] });
});

// Submit a new client visit / lead
router.post('/submissions', async (req, res) => {
  const {
    client_name,
    phone,
    email,
    address,
    product_type,
    investment_amount,
    has_bank_details,
    has_pan_card,
    has_voter_card,
    has_aadhar_card,
  } = req.body || {};

  const cleanName = String(client_name || '').trim();
  const cleanPhone = String(phone || '').replace(/\D/g, '');
  const cleanEmail = String(email || '').trim();
  const cleanAddress = String(address || '').trim();

  if (!cleanName || !cleanPhone || !cleanEmail || !cleanAddress || !product_type) {
    return res.status(400).json({ error: 'All client details and product type are required' });
  }

  if (!/^[a-zA-Z\s]+$/.test(cleanName)) {
    return res.status(400).json({ error: 'Client name must contain only alphabets' });
  }

  if (cleanPhone.length !== 10) {
    return res.status(400).json({ error: 'Phone number must be 10 digits' });
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return res.status(400).json({ error: 'Valid email ID is required' });
  }

  if (!has_bank_details && !has_pan_card && !has_voter_card && !has_aadhar_card) {
    return res.status(400).json({ error: 'At least one available document must be selected' });
  }

  if (!PRODUCT_TYPES.includes(product_type)) {
    return res.status(400).json({ error: 'Invalid product type' });
  }

  const amount = Number(investment_amount);
  if (Number.isNaN(amount) || amount <= 0) {
    return res.status(400).json({ error: 'Investment / SIP amount must be greater than 0' });
  }

  const { data, error } = await supabase
    .from('client_submissions')
    .insert({
      worker_id: req.user.id,
      client_name: cleanName,
      phone: `${cleanPhone.slice(0, 5)} ${cleanPhone.slice(5)}`,
      email: cleanEmail,
      address: cleanAddress,
      product_type,
      investment_amount: amount,
      has_bank_details: Boolean(has_bank_details),
      has_pan_card: Boolean(has_pan_card),
      has_voter_card: Boolean(has_voter_card),
      has_aadhar_card: Boolean(has_aadhar_card),
      status: 'pending',
    })
    .select()
    .single();

  if (error) {
    return res.status(500).json({ error: 'Failed to submit client details' });
  }

  return res.status(201).json({ submission: data });
});

export default router;
