import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { supabase, isSupabaseConfigured, getMonthRange } from '../lib/supabase.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';

const router = Router();
const PRODUCT_TYPES = ['mf_sip', 'mf_lumpsum', 'health_insurance', 'life_insurance'];

function getPagination(query) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 10));
  const from = (page - 1) * limit;
  const to = from + limit - 1;
  return { page, limit, from, to };
}

router.use(requireAuth, requireAdmin);

router.use((req, res, next) => {
  if (!isSupabaseConfigured) {
    return res.status(503).json({ error: 'Supabase is not configured on the server' });
  }
  return next();
});

// Cumulative dashboard + per-worker monthly payout breakdown
router.get('/dashboard', async (req, res) => {
  const { label: selectedMonth, startIso, endIso } = getMonthRange(req.query.month);

  const [workersRes, submissionsRes] = await Promise.all([
    supabase
      .from('users')
      .select('id, user_id, full_name, phone, is_active, created_at')
      .eq('role', 'worker')
      .order('created_at', { ascending: false }),
    supabase
      .from('client_submissions')
      .select('id, worker_id, product_type, investment_amount, status, is_active, calculated_commission, approved_at, created_at'),
  ]);

  if (workersRes.error || submissionsRes.error) {
    return res.status(500).json({ error: 'Failed to load dashboard data' });
  }

  const workers = workersRes.data || [];
  const submissions = submissionsRes.data || [];

  const byProductType = {};
  for (const pt of PRODUCT_TYPES) {
    byProductType[pt] = { count: 0, total_amount: 0 };
  }

  let totalFundSize = 0;
  let totalCustomersAcquired = 0;
  let pendingCount = 0;
  let monthlyCommissionTotal = 0;
  let monthlyFundSizeTotal = 0;

  const workerMap = new Map();
  for (const w of workers) {
    workerMap.set(w.id, {
      id: w.id,
      user_id: w.user_id,
      full_name: w.full_name,
      is_active: w.is_active,
      customers_acquired: 0,
      total_submissions: 0,
      total_fund_size: 0,
      monthly_fund_size: 0,
      monthly_customers: 0,
      monthly_commission: 0,
    });
  }

  for (const sub of submissions) {
    const wEntry = workerMap.get(sub.worker_id);
    if (wEntry) {
      wEntry.total_submissions += 1;
    }

    if (sub.status === 'pending') {
      pendingCount += 1;
      continue;
    }

    if (sub.status === 'approved' && sub.is_active !== false) {
      const amt = Number(sub.investment_amount || 0);
      const comm = Number(sub.calculated_commission || 0);

      totalFundSize += amt;
      totalCustomersAcquired += 1;

      if (byProductType[sub.product_type]) {
        byProductType[sub.product_type].count += 1;
        byProductType[sub.product_type].total_amount += amt;
      }

      if (wEntry) {
        wEntry.customers_acquired += 1;
        wEntry.total_fund_size += amt;
      }

      if (sub.approved_at && sub.approved_at >= startIso && sub.approved_at < endIso) {
        monthlyCommissionTotal += comm;
        monthlyFundSizeTotal += amt;
        if (wEntry) {
          wEntry.monthly_fund_size += amt;
          wEntry.monthly_customers += 1;
          wEntry.monthly_commission += comm;
        }
      }
    }
  }

  return res.json({
    selected_month: selectedMonth,
    cumulative: {
      total_fund_size: Number(totalFundSize.toFixed(2)),
      total_customers_acquired: totalCustomersAcquired,
      total_submissions: submissions.length,
      pending_count: pendingCount,
      active_workers: workers.filter((w) => w.is_active).length,
      total_workers: workers.length,
      monthly_fund_size: Number(monthlyFundSizeTotal.toFixed(2)),
      monthly_commission: Number(monthlyCommissionTotal.toFixed(2)),
      by_product_type: byProductType,
    },
    workers_summary: Array.from(workerMap.values())
      .map((w) => ({
        ...w,
        total_fund_size: Number(w.total_fund_size.toFixed(2)),
        monthly_fund_size: Number(w.monthly_fund_size.toFixed(2)),
        monthly_commission: Number(w.monthly_commission.toFixed(2)),
      }))
      .sort((a, b) => b.monthly_commission - a.monthly_commission || b.monthly_fund_size - a.monthly_fund_size),
  });
});

// List workers (supports server-side pagination, status filter, and search)
router.get('/workers', async (req, res) => {
  const { page, limit, from, to } = getPagination(req.query);
  const statusFilter = req.query.status;
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

  let query = supabase
    .from('users')
    .select(
      'id, user_id, full_name, phone, plain_password, bank_account_number, ifsc_code, branch_name, is_active, created_at',
      { count: 'exact' }
    )
    .eq('role', 'worker')
    .order('is_active', { ascending: false })
    .order('created_at', { ascending: false });

  if (statusFilter === 'active') query = query.eq('is_active', true);
  if (statusFilter === 'inactive') query = query.eq('is_active', false);
  if (q) {
    query = query.or(`full_name.ilike.%${q}%,user_id.ilike.%${q}%,phone.ilike.%${q}%`);
  }

  const { data, count, error } = await query.range(from, to);

  if (error) {
    return res.status(500).json({ error: 'Failed to load workers' });
  }
  return res.json({ workers: data || [], total: count ?? 0, page, limit });
});

// Create a worker account
router.post('/workers', async (req, res) => {
  const {
    user_id,
    password,
    full_name,
    phone,
    bank_account_number,
    ifsc_code,
    branch_name,
  } = req.body || {};
  const cleanUserId = String(user_id || '').trim();
  const cleanName = String(full_name || '').trim();
  const cleanPhone = String(phone || '').replace(/\D/g, '');
  const cleanBank = String(bank_account_number || '').replace(/\D/g, '');
  const cleanIfsc = String(ifsc_code || '').trim().toUpperCase();
  const cleanBranch = String(branch_name || '').trim();
  const cleanPassword = String(password || '');

  if (!cleanName || !cleanUserId || !cleanPassword || cleanPhone.length !== 10 || !cleanBank || !cleanIfsc || !cleanBranch) {
    return res.status(400).json({ error: 'All worker fields are required (10-digit phone required)' });
  }
  if (!/^[a-zA-Z\s]+$/.test(cleanName)) {
    return res.status(400).json({ error: 'Full name must contain only alphabets' });
  }
  if (!/^[a-zA-Z0-9]{3,}$/.test(cleanUserId)) {
    return res.status(400).json({ error: 'User ID must be alphanumeric (min 3 chars)' });
  }
  if (!/^[a-zA-Z0-9]{4,}$/.test(cleanPassword)) {
    return res.status(400).json({ error: 'Password must be alphanumeric (min 4 chars)' });
  }
  if (!/^[A-Z0-9]+$/.test(cleanIfsc)) {
    return res.status(400).json({ error: 'IFSC code must be alphanumeric' });
  }

  const { data: existing } = await supabase
    .from('users')
    .select('id')
    .eq('user_id', cleanUserId)
    .maybeSingle();

  if (existing) {
    return res.status(409).json({ error: 'User ID already exists' });
  }

  const passwordHash = await bcrypt.hash(cleanPassword, 10);
  const { data, error } = await supabase
    .from('users')
    .insert({
      user_id: cleanUserId,
      password_hash: passwordHash,
      plain_password: cleanPassword,
      full_name: cleanName,
      phone: `${cleanPhone.slice(0, 5)} ${cleanPhone.slice(5)}`,
      bank_account_number: cleanBank,
      ifsc_code: cleanIfsc,
      branch_name: cleanBranch,
      role: 'worker',
      is_active: true,
    })
    .select('id, user_id, full_name, phone, plain_password, bank_account_number, ifsc_code, branch_name, is_active, created_at')
    .single();

  if (error) {
    return res.status(500).json({ error: 'Failed to create worker' });
  }

  return res.status(201).json({ worker: data });
});

// Update worker (activate/deactivate, edit profile/bank details, or reset password)
router.patch('/workers/:id', async (req, res) => {
  const { id } = req.params;
  const {
    is_active,
    full_name,
    phone,
    user_id,
    password,
    bank_account_number,
    ifsc_code,
    branch_name,
  } = req.body || {};

  const updates = {};
  if (typeof is_active === 'boolean') updates.is_active = is_active;
  if (typeof full_name === 'string' && full_name.trim()) updates.full_name = full_name.trim();
  if (typeof phone === 'string') updates.phone = phone.trim() || null;
  if (typeof user_id === 'string' && user_id.trim()) {
    const cleanUid = user_id.trim();
    const { data: conflict } = await supabase
      .from('users')
      .select('id')
      .eq('user_id', cleanUid)
      .neq('id', id)
      .maybeSingle();
    if (conflict) {
      return res.status(409).json({ error: 'User ID already exists' });
    }
    updates.user_id = cleanUid;
  }
  if (typeof bank_account_number === 'string') {
    updates.bank_account_number = bank_account_number.trim() || null;
  }
  if (typeof ifsc_code === 'string') {
    updates.ifsc_code = ifsc_code.trim() ? ifsc_code.trim().toUpperCase() : null;
  }
  if (typeof branch_name === 'string') {
    updates.branch_name = branch_name.trim() || null;
  }
  if (typeof password === 'string' && password.length >= 4) {
    updates.password_hash = await bcrypt.hash(password, 10);
    updates.plain_password = password;
  }

  if (Object.keys(updates).length === 0) {
    return res.status(400).json({ error: 'No valid fields provided' });
  }

  const { data, error } = await supabase
    .from('users')
    .update(updates)
    .eq('id', id)
    .eq('role', 'worker')
    .select('id, user_id, full_name, phone, plain_password, bank_account_number, ifsc_code, branch_name, is_active, created_at')
    .maybeSingle();

  if (error || !data) {
    return res.status(404).json({ error: 'Worker not found or update failed' });
  }

  return res.json({ worker: data });
});

// List active approved clients across all workers (paginated + searchable)
router.get('/clients', async (req, res) => {
  const { page, limit, from, to } = getPagination(req.query);
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

  let query = supabase
    .from('client_submissions')
    .select(`
      id,
      worker_id,
      client_name,
      phone,
      email,
      product_type,
      investment_amount,
      calculated_commission,
      approved_at,
      created_at,
      worker:users!client_submissions_worker_id_fkey(id, user_id, full_name)
    `, { count: 'exact' })
    .eq('status', 'approved')
    .eq('is_active', true)
    .order('approved_at', { ascending: false });

  if (q) {
    query = query.or(`client_name.ilike.%${q}%,phone.ilike.%${q}%`);
  }

  const { data, count, error } = await query.range(from, to);

  if (error) {
    return res.status(500).json({ error: 'Failed to load clients' });
  }

  return res.json({ clients: data || [], total: count ?? 0, page, limit });
});

// List active approved clients tagged to a specific worker
router.get('/workers/:id/clients', async (req, res) => {
  const { id } = req.params;
  const { data, error } = await supabase
    .from('client_submissions')
    .select('id, client_name, phone, email, product_type, investment_amount, calculated_commission, approved_at, created_at')
    .eq('worker_id', id)
    .eq('status', 'approved')
    .eq('is_active', true)
    .order('approved_at', { ascending: false });

  if (error) {
    return res.status(500).json({ error: 'Failed to load worker clients' });
  }

  return res.json({ clients: data || [] });
});

// Update actual investment/SIP amount for an approved client and recalculate commission
router.patch('/clients/:id/amount', async (req, res) => {
  const { id } = req.params;
  const amount = Number(req.body?.investment_amount);
  if (Number.isNaN(amount) || amount <= 0) {
    return res.status(400).json({ error: 'Investment / SIP amount must be greater than 0' });
  }

  const { data: existing, error: fetchErr } = await supabase
    .from('client_submissions')
    .select('id, worker_id, product_type, applied_rate_per_100')
    .eq('id', id)
    .maybeSingle();

  if (fetchErr || !existing) {
    return res.status(404).json({ error: 'Client not found' });
  }

  let rateValue = existing.applied_rate_per_100;
  if (rateValue === undefined || rateValue === null) {
    const { data: workerRateRow } = await supabase
      .from('worker_commission_rates')
      .select('rate_per_100')
      .eq('worker_id', existing.worker_id)
      .eq('product_type', existing.product_type)
      .maybeSingle();
    rateValue = workerRateRow?.rate_per_100;
  }
  if (rateValue === undefined || rateValue === null) {
    const { data: defaultRateRow } = await supabase
      .from('commission_rates')
      .select('rate_per_100')
      .eq('product_type', existing.product_type)
      .maybeSingle();
    rateValue = defaultRateRow?.rate_per_100 ?? 0;
  }

  const rate = Number(rateValue);
  const commission = Number(((amount / 100) * rate).toFixed(2));

  const { data, error } = await supabase
    .from('client_submissions')
    .update({
      investment_amount: amount,
      applied_rate_per_100: rate,
      calculated_commission: commission,
    })
    .eq('id', id)
    .select('id, client_name, investment_amount, applied_rate_per_100, calculated_commission')
    .maybeSingle();

  if (error || !data) {
    return res.status(500).json({ error: 'Failed to update client amount' });
  }

  return res.json({ client: data });
});

// Deactivate a client so they are removed from worker list and stop earning commission
router.patch('/clients/:id/deactivate', async (req, res) => {
  const { id } = req.params;
  const { data, error } = await supabase
    .from('client_submissions')
    .update({ is_active: false })
    .eq('id', id)
    .select('id, client_name, is_active')
    .maybeSingle();

  if (error || !data) {
    return res.status(404).json({ error: 'Client not found or deactivation failed' });
  }

  return res.json({ client: data });
});

// List client submissions (paginated)
router.get('/submissions', async (req, res) => {
  const { page, limit, from, to } = getPagination(req.query);
  const statusFilter = req.query.status;

  let query = supabase
    .from('client_submissions')
    .select(`
      id,
      worker_id,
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
      status,
      admin_note,
      applied_rate_per_100,
      calculated_commission,
      approved_at,
      created_at,
      worker:users!client_submissions_worker_id_fkey(id, user_id, full_name)
    `, { count: 'exact' })
    .order('created_at', { ascending: false });

  if (statusFilter && ['pending', 'approved', 'rejected'].includes(statusFilter)) {
    query = query.eq('status', statusFilter);
  }

  const { data, count, error } = await query.range(from, to);
  if (error) {
    return res.status(500).json({ error: 'Failed to load submissions' });
  }

  return res.json({ submissions: data || [], total: count ?? 0, page, limit });
});

// Approve or reject a client submission
router.patch('/submissions/:id/review', async (req, res) => {
  const { id } = req.params;
  const { action, admin_note } = req.body || {};

  if (!['approve', 'reject'].includes(action)) {
    return res.status(400).json({ error: 'Action must be approve or reject' });
  }

  const { data: submission, error: fetchErr } = await supabase
    .from('client_submissions')
    .select('id, worker_id, product_type, investment_amount')
    .eq('id', id)
    .maybeSingle();

  if (fetchErr || !submission) {
    return res.status(404).json({ error: 'Submission not found' });
  }

  let updates;
  if (action === 'approve') {
    const { data: workerRateRow } = await supabase
      .from('worker_commission_rates')
      .select('rate_per_100')
      .eq('worker_id', submission.worker_id)
      .eq('product_type', submission.product_type)
      .maybeSingle();

    let rateValue = workerRateRow?.rate_per_100;
    if (rateValue === undefined || rateValue === null) {
      const { data: rateRow, error: rateErr } = await supabase
        .from('commission_rates')
        .select('rate_per_100')
        .eq('product_type', submission.product_type)
        .maybeSingle();

      if (rateErr) {
        return res.status(500).json({ error: 'Failed to read commission rate' });
      }
      rateValue = rateRow?.rate_per_100 ?? 0;
    }

    const rate = Number(rateValue);
    const commission = Number(((Number(submission.investment_amount) / 100) * rate).toFixed(2));

    updates = {
      status: 'approved',
      admin_note: admin_note ? String(admin_note).trim() : null,
      applied_rate_per_100: rate,
      calculated_commission: commission,
      approved_at: new Date().toISOString(),
    };
  } else {
    updates = {
      status: 'rejected',
      admin_note: admin_note ? String(admin_note).trim() : null,
      applied_rate_per_100: null,
      calculated_commission: null,
      approved_at: null,
    };
  }

  const { data: updated, error: updateErr } = await supabase
    .from('client_submissions')
    .update(updates)
    .eq('id', id)
    .select()
    .single();

  if (updateErr) {
    return res.status(500).json({ error: 'Failed to update submission' });
  }

  return res.json({ submission: updated });
});

// Get default and per-worker commission rates
router.get('/commission-rates', async (_req, res) => {
  const [defaultRes, workerRes] = await Promise.all([
    supabase
      .from('commission_rates')
      .select('id, product_type, rate_per_100, updated_at')
      .order('product_type', { ascending: true }),
    supabase
      .from('worker_commission_rates')
      .select('id, worker_id, product_type, rate_per_100, updated_at'),
  ]);

  if (defaultRes.error) {
    return res.status(500).json({ error: 'Failed to load commission rates' });
  }

  return res.json({
    rates: defaultRes.data || [],
    worker_rates: workerRes.error ? [] : workerRes.data || [],
  });
});

// Update default or worker-specific commission rates
router.put('/commission-rates', async (req, res) => {
  const { rates, worker_id } = req.body || {};
  if (!Array.isArray(rates) || rates.length === 0) {
    return res.status(400).json({ error: 'Rates array is required' });
  }

  const now = new Date().toISOString();
  const payload = [];

  for (const item of rates) {
    if (!PRODUCT_TYPES.includes(item.product_type)) {
      return res.status(400).json({ error: `Invalid product_type: ${item.product_type}` });
    }
    const val = Number(item.rate_per_100);
    if (Number.isNaN(val) || val < 0) {
      return res.status(400).json({ error: 'Rate must be a non-negative number' });
    }
    const entry = {
      product_type: item.product_type,
      rate_per_100: val,
      updated_at: now,
    };
    if (worker_id && worker_id !== 'default') {
      entry.worker_id = worker_id;
    }
    payload.push(entry);
  }

  if (worker_id && worker_id !== 'default') {
    const { data, error } = await supabase
      .from('worker_commission_rates')
      .upsert(payload, { onConflict: 'worker_id,product_type' })
      .select('id, worker_id, product_type, rate_per_100, updated_at');

    if (error) {
      return res.status(500).json({ error: 'Failed to save worker commission rates' });
    }
    return res.json({ rates: data || [] });
  }

  const { data, error } = await supabase
    .from('commission_rates')
    .upsert(payload, { onConflict: 'product_type' })
    .select('id, product_type, rate_per_100, updated_at');

  if (error) {
    return res.status(500).json({ error: 'Failed to save commission rates' });
  }

  return res.json({ rates: data || [] });
});

// Monthly ledger across workers (sorted by highest commission first, paginated 10 per page)
router.get('/ledger', async (req, res) => {
  const { label: selectedMonth, startIso, endIso } = getMonthRange(req.query.month);
  const { page, limit, from, to } = getPagination(req.query);

  const [workersRes, submissionsRes, paymentsRes] = await Promise.all([
    supabase
      .from('users')
      .select('id, user_id, full_name, is_active')
      .eq('role', 'worker')
      .order('created_at', { ascending: false }),
    supabase
      .from('client_submissions')
      .select('worker_id, investment_amount, calculated_commission, status, is_active, approved_at')
      .eq('status', 'approved')
      .gte('approved_at', startIso)
      .lt('approved_at', endIso),
    supabase
      .from('worker_payments')
      .select('id, worker_id, month, amount, status, note, paid_at')
      .eq('month', selectedMonth),
  ]);

  if (workersRes.error || submissionsRes.error) {
    return res.status(500).json({ error: 'Failed to load ledger' });
  }

  const workers = workersRes.data || [];
  const total = workers.length;
  const submissions = submissionsRes.data || [];
  const payments = paymentsRes.error ? [] : paymentsRes.data || [];

  const paymentMap = new Map();
  for (const p of payments) {
    paymentMap.set(p.worker_id, p);
  }

  const salesMap = new Map();
  for (const w of workers) {
    salesMap.set(w.id, { sales: 0, commission: 0 });
  }

  for (const sub of submissions) {
    if (sub.is_active === false) continue;
    const entry = salesMap.get(sub.worker_id);
    if (entry) {
      entry.sales += Number(sub.investment_amount || 0);
      entry.commission += Number(sub.calculated_commission || 0);
    }
  }

  const allEntries = workers
    .map((w) => {
      const totals = salesMap.get(w.id) || { sales: 0, commission: 0 };
      const pay = paymentMap.get(w.id);
      const effectiveCommission = pay ? Number(pay.amount) : Number(totals.commission.toFixed(2));
      return {
        worker_id: w.id,
        user_id: w.user_id,
        full_name: w.full_name,
        is_active: w.is_active,
        monthly_sales: Number(totals.sales.toFixed(2)),
        monthly_commission: Number(totals.commission.toFixed(2)),
        payment_status: pay ? 'paid' : 'unpaid',
        paid_amount: pay ? Number(pay.amount) : null,
        paid_at: pay ? pay.paid_at : null,
        note: pay ? pay.note : null,
        receipt_id: pay ? pay.id : null,
        _sortComm: effectiveCommission,
      };
    })
    .sort((a, b) => b._sortComm - a._sortComm || b.monthly_sales - a.monthly_sales)
    .map(({ _sortComm, ...rest }) => rest);

  const entries = allEntries.slice(from, to + 1);

  return res.json({
    selected_month: selectedMonth,
    entries,
    total,
    page,
    limit,
  });
});

// Mark a worker's monthly payment as done
router.post('/ledger/mark-paid', async (req, res) => {
  const { worker_id, month, amount, note } = req.body || {};
  if (!worker_id || !month || !/^\d{4}-\d{2}$/.test(String(month))) {
    return res.status(400).json({ error: 'Valid worker_id and month (YYYY-MM) are required' });
  }

  const numericAmount = Number(amount ?? 0);
  if (Number.isNaN(numericAmount) || numericAmount < 0) {
    return res.status(400).json({ error: 'Amount must be a non-negative number' });
  }

  const { data, error } = await supabase
    .from('worker_payments')
    .upsert(
      {
        worker_id,
        month: String(month),
        amount: numericAmount,
        status: 'paid',
        note: note ? String(note).trim() : null,
        paid_at: new Date().toISOString(),
      },
      { onConflict: 'worker_id,month' }
    )
    .select()
    .single();

  if (error) {
    return res.status(500).json({ error: 'Failed to mark payment as done' });
  }

  return res.json({ payment: data });
});

// Pending payment notifications for completed months (triggers from the 1st week of the next month until paid)
router.get('/notifications', async (_req, res) => {
  const now = new Date();
  const currentMonth = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;

  const [workersRes, submissionsRes, paymentsRes] = await Promise.all([
    supabase.from('users').select('id, user_id, full_name').eq('role', 'worker'),
    supabase
      .from('client_submissions')
      .select('worker_id, calculated_commission, status, is_active, approved_at')
      .eq('status', 'approved'),
    supabase.from('worker_payments').select('worker_id, month').eq('status', 'paid'),
  ]);

  if (workersRes.error || submissionsRes.error) {
    return res.status(500).json({ error: 'Failed to load notifications' });
  }

  const workerMap = new Map();
  for (const w of workersRes.data || []) {
    workerMap.set(w.id, w);
  }

  const paidSet = new Set();
  for (const p of paymentsRes.error ? [] : paymentsRes.data || []) {
    paidSet.add(`${p.worker_id}_${p.month}`);
  }

  const dueMap = new Map();
  for (const sub of submissionsRes.data || []) {
    if (sub.is_active === false || !sub.approved_at) continue;
    const month = String(sub.approved_at).slice(0, 7);
    if (month >= currentMonth) continue;
    const key = `${sub.worker_id}_${month}`;
    if (paidSet.has(key)) continue;

    const prev = dueMap.get(key) || { worker_id: sub.worker_id, month, amount: 0 };
    prev.amount += Number(sub.calculated_commission || 0);
    dueMap.set(key, prev);
  }

  const notifications = [];
  for (const [key, item] of dueMap.entries()) {
    if (item.amount <= 0) continue;
    const w = workerMap.get(item.worker_id);
    if (!w) continue;
    notifications.push({
      id: key,
      worker_id: item.worker_id,
      user_id: w.user_id,
      full_name: w.full_name,
      month: item.month,
      amount: Number(item.amount.toFixed(2)),
    });
  }

  notifications.sort((a, b) => b.month.localeCompare(a.month));
  return res.json({ notifications });
});

export default router;
