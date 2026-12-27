import { FormEvent, useCallback, useEffect, useState } from 'react';
import { LayoutDashboard, UserPlus, FileText, Users, LogOut, Search, X, Receipt } from 'lucide-react';
import {
  apiFetch,
  AuthUser,
  formatINR,
  formatMonthLabel,
  getCurrentMonth,
  PRODUCT_LABELS,
  PRODUCT_TYPES,
  ProductType,
} from '../lib/api';
import { MonthSelector } from '../components/MonthSelector';
import { ConfirmModal } from '../components/ConfirmModal';
import { StatusBadge } from '../components/StatusBadge';

interface WorkerPortalProps {
  user: AuthUser;
  onLogout: () => void;
}

interface WorkerDashboardData {
  selected_month: string;
  summary: {
    total_submissions: number;
    customers_acquired: number;
    pending_count: number;
    rejected_count: number;
    total_fund_size: number;
    monthly_commission: number;
    monthly_fund_size: number;
    monthly_customers: number;
    by_product_type: Record<ProductType, { count: number; total_amount: number }>;
  };
}

interface Submission {
  id: string;
  client_name: string;
  phone: string;
  email: string;
  address: string;
  product_type: ProductType;
  investment_amount: number;
  has_bank_details: boolean;
  has_pan_card: boolean;
  has_voter_card: boolean;
  has_aadhar_card: boolean;
  status: 'pending' | 'approved' | 'rejected';
  admin_note: string | null;
  calculated_commission: number | null;
  created_at: string;
}

interface ActiveClient {
  id: string;
  client_name: string;
  phone: string;
  email: string;
  product_type: ProductType;
  investment_amount: number;
  calculated_commission: number | null;
  approved_at: string | null;
}

interface WorkerPayment {
  month: string;
  amount: number;
  status: 'paid' | 'pending';
  paid_at: string | null;
  note: string | null;
  receipt_id: string | null;
}

type WorkerTab = 'dashboard' | 'new-client' | 'my-clients' | 'payments' | 'clients';

export function WorkerPortal({ user, onLogout }: WorkerPortalProps) {
  const [tab, setTab] = useState<WorkerTab>('dashboard');
  const [month, setMonth] = useState<string>(getCurrentMonth());
  const [dashboard, setDashboard] = useState<WorkerDashboardData | null>(null);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [activeClients, setActiveClients] = useState<ActiveClient[]>([]);
  const [payments, setPayments] = useState<WorkerPayment[]>([]);
  const [clientSearchInput, setClientSearchInput] = useState('');
  const [clientSearchQuery, setClientSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Form state
  const [clientName, setClientName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [productType, setProductType] = useState<ProductType>('mf_sip');
  const [investmentAmount, setInvestmentAmount] = useState('');
  const [hasBank, setHasBank] = useState(false);
  const [hasPan, setHasPan] = useState(false);
  const [hasVoter, setHasVoter] = useState(false);
  const [hasAadhar, setHasAadhar] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState('');
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [dashRes, subRes, clientsRes, payRes] = await Promise.all([
        apiFetch<WorkerDashboardData>(`/worker/dashboard?month=${month}`),
        apiFetch<{ submissions: Submission[] }>('/worker/submissions'),
        apiFetch<{ clients: ActiveClient[] }>('/worker/clients'),
        apiFetch<{ payments: WorkerPayment[] }>('/worker/payments'),
      ]);
      setDashboard(dashRes);
      setSubmissions(subRes.submissions);
      setActiveClients(clientsRes.clients);
      setPayments(payRes.payments || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load data');
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function formatPhoneInput(raw: string): string {
    const digits = raw.replace(/\D/g, '').slice(0, 10);
    if (digits.length <= 5) return digits;
    return `${digits.slice(0, 5)} ${digits.slice(5)}`;
  }

  const isNewClientValid =
    clientName.trim().length > 0 &&
    /^[a-zA-Z\s]+$/.test(clientName.trim()) &&
    phone.replace(/\D/g, '').length === 10 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) &&
    address.trim().length > 0 &&
    /^[0-9]+$/.test(investmentAmount) &&
    Number(investmentAmount) > 0 &&
    (hasBank || hasPan || hasVoter || hasAadhar);

  function resetNewClientForm() {
    setClientName('');
    setPhone('');
    setEmail('');
    setAddress('');
    setProductType('mf_sip');
    setInvestmentAmount('');
    setHasBank(false);
    setHasPan(false);
    setHasVoter(false);
    setHasAadhar(false);
    setError('');
    setSubmitSuccess('');
  }

  function handleClientSubmit(e: FormEvent) {
    e.preventDefault();
    if (!isNewClientValid) {
      setError('Please fill all required fields and select at least one document.');
      return;
    }
    setConfirmSubmitOpen(true);
  }

  async function executeClientSubmit() {
    setError('');
    setSubmitSuccess('');
    setSubmitting(true);
    try {
      await apiFetch('/worker/submissions', {
        method: 'POST',
        body: JSON.stringify({
          client_name: clientName,
          phone,
          email,
          address,
          product_type: productType,
          investment_amount: Number(investmentAmount),
          has_bank_details: hasBank,
          has_pan_card: hasPan,
          has_voter_card: hasVoter,
          has_aadhar_card: hasAadhar,
        }),
      });
      setClientName('');
      setPhone('');
      setEmail('');
      setAddress('');
      setProductType('mf_sip');
      setInvestmentAmount('');
      setHasBank(false);
      setHasPan(false);
      setHasVoter(false);
      setHasAadhar(false);
      setSubmitSuccess('Client submitted for approval.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed');
    } finally {
      setSubmitting(false);
      setConfirmSubmitOpen(false);
    }
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-left">
          <div className="brand-mark">M</div>
          <span className="topbar-title">Meinvest</span>
        </div>
        <div className="topbar-right">
          <span className="user-pill">{user.full_name}</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onLogout}>
            <LogOut size={14} />
            Logout
          </button>
        </div>
      </header>

      <div className="app-body">
        <aside className="sidebar">
          <button
            type="button"
            className={`nav-item ${tab === 'dashboard' ? 'active' : ''}`}
            onClick={() => setTab('dashboard')}
          >
            <LayoutDashboard size={16} />
            Dashboard
          </button>
          <button
            type="button"
            className={`nav-item ${tab === 'new-client' ? 'active' : ''}`}
            onClick={() => {
              setSubmitSuccess('');
              setTab('new-client');
            }}
          >
            <UserPlus size={16} />
            New Client
          </button>
          <button
            type="button"
            className={`nav-item ${tab === 'my-clients' ? 'active' : ''}`}
            onClick={() => setTab('my-clients')}
          >
            <Users size={16} />
            Active Clients
          </button>
          <button
            type="button"
            className={`nav-item ${tab === 'payments' ? 'active' : ''}`}
            onClick={() => setTab('payments')}
          >
            <Receipt size={16} />
            Payments
          </button>
          <button
            type="button"
            className={`nav-item ${tab === 'clients' ? 'active' : ''}`}
            onClick={() => setTab('clients')}
          >
            <FileText size={16} />
            Submissions
          </button>
        </aside>

        <main className="main-content">
          {error && <div className="alert-error">{error}</div>}

          {tab === 'dashboard' && (
            <>
              <div className="section-header">
                <h1 className="section-title">Dashboard</h1>
                <MonthSelector month={month} onChange={setMonth} />
              </div>

              {loading && !dashboard ? (
                <div className="card empty-state">Loading...</div>
              ) : (
                dashboard && (
                  <>
                    <div className="kpi-grid">
                      <div className="card">
                        <div className="kpi-label">Monthly Commission</div>
                        <div className="kpi-value tabular">
                          {formatINR(dashboard.summary.monthly_commission)}
                        </div>
                        <div className="kpi-meta tabular">
                          {dashboard.summary.monthly_customers} approved in {dashboard.selected_month}
                        </div>
                      </div>
                      <div className="card">
                        <div className="kpi-label">Total Fund Size Sold</div>
                        <div className="kpi-value tabular">
                          {formatINR(dashboard.summary.total_fund_size)}
                        </div>
                      </div>
                      <div className="card">
                        <div className="kpi-label">Customers Acquired</div>
                        <div className="kpi-value tabular">
                          {dashboard.summary.customers_acquired}
                        </div>
                        <div className="kpi-meta tabular">
                          of {dashboard.summary.total_submissions} submitted
                        </div>
                      </div>
                      <div className="card">
                        <div className="kpi-label">Pending Approval</div>
                        <div className="kpi-value tabular">{dashboard.summary.pending_count}</div>
                      </div>
                    </div>

                    <div className="card">
                      <div className="kpi-label" style={{ marginBottom: 12 }}>
                        Selling Breakdown
                      </div>
                      <div className="table-wrap">
                        <table>
                          <thead>
                            <tr>
                              <th>Type</th>
                              <th>Customers</th>
                              <th>Total Amount</th>
                            </tr>
                          </thead>
                          <tbody>
                            {PRODUCT_TYPES.map((pt) => {
                              const item = dashboard.summary.by_product_type[pt];
                              return (
                                <tr key={pt}>
                                  <td>{PRODUCT_LABELS[pt]}</td>
                                  <td className="tabular">{item?.count ?? 0}</td>
                                  <td className="tabular">{formatINR(item?.total_amount ?? 0)}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </>
                )
              )}
            </>
          )}

          {tab === 'new-client' && (
            <>
              <div className="section-header">
                <h1 className="section-title">New Client</h1>
              </div>

              <div className="card">
                <form onSubmit={handleClientSubmit} className="form-stack">
                  {submitSuccess && <div className="alert-success">{submitSuccess}</div>}

                  <div className="form-grid">
                    <div className="field">
                      <label className="field-label" htmlFor="client_name">
                        Client Name <span style={{ color: '#dc2626' }}>*</span>
                      </label>
                      <input
                        id="client_name"
                        className="input"
                        type="text"
                        placeholder="Enter client full name"
                        value={clientName}
                        onChange={(e) => setClientName(e.target.value.replace(/[^a-zA-Z\s]/g, ''))}
                        required
                      />
                    </div>

                    <div className="field">
                      <label className="field-label" htmlFor="client_phone">
                        Phone Number <span style={{ color: '#dc2626' }}>*</span>
                      </label>
                      <input
                        id="client_phone"
                        className="input tabular"
                        type="tel"
                        placeholder="00000 00000"
                        maxLength={11}
                        value={phone}
                        onChange={(e) => setPhone(formatPhoneInput(e.target.value))}
                        required
                      />
                    </div>

                    <div className="field">
                      <label className="field-label" htmlFor="client_email">
                        Email ID <span style={{ color: '#dc2626' }}>*</span>
                      </label>
                      <input
                        id="client_email"
                        className="input"
                        type="email"
                        placeholder="client@example.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        required
                      />
                    </div>

                    <div className="field">
                      <label className="field-label" htmlFor="product_type">
                        Product Type <span style={{ color: '#dc2626' }}>*</span>
                      </label>
                      <select
                        id="product_type"
                        className="select"
                        value={productType}
                        onChange={(e) => setProductType(e.target.value as ProductType)}
                      >
                        {PRODUCT_TYPES.map((pt) => (
                          <option key={pt} value={pt}>
                            {PRODUCT_LABELS[pt]}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="field">
                    <label className="field-label" htmlFor="investment_amount">
                      {productType === 'mf_sip' ? 'Monthly SIP Amount (₹)' : 'Total Investment Size (₹)'}{' '}
                      <span style={{ color: '#dc2626' }}>*</span>
                    </label>
                    <input
                      id="investment_amount"
                      className="input tabular"
                      type="text"
                      inputMode="numeric"
                      placeholder="e.g. 5000"
                      value={investmentAmount}
                      onChange={(e) => setInvestmentAmount(e.target.value.replace(/[^0-9]/g, ''))}
                      required
                    />
                  </div>

                  <div className="field">
                    <label className="field-label" htmlFor="client_address">
                      Full Address <span style={{ color: '#dc2626' }}>*</span>
                    </label>
                    <textarea
                      id="client_address"
                      className="textarea"
                      placeholder="House/Flat no., Street, City, PIN"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      required
                    />
                  </div>

                  <div className="field">
                    <span className="field-label">
                      Documents Available <span style={{ color: '#dc2626' }}>*</span>
                    </span>
                    <div className="checkbox-grid">
                      <label className="checkbox-item">
                        <input
                          type="checkbox"
                          checked={hasBank}
                          onChange={(e) => setHasBank(e.target.checked)}
                        />
                        Bank Account Details
                      </label>
                      <label className="checkbox-item">
                        <input
                          type="checkbox"
                          checked={hasPan}
                          onChange={(e) => setHasPan(e.target.checked)}
                        />
                        PAN Card
                      </label>
                      <label className="checkbox-item">
                        <input
                          type="checkbox"
                          checked={hasVoter}
                          onChange={(e) => setHasVoter(e.target.checked)}
                        />
                        Voter Card
                      </label>
                      <label className="checkbox-item">
                        <input
                          type="checkbox"
                          checked={hasAadhar}
                          onChange={(e) => setHasAadhar(e.target.checked)}
                        />
                        Aadhar Card
                      </label>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={submitting || !isNewClientValid}
                    >
                      {submitting ? 'Submitting...' : 'Proceed to Submit'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={submitting}
                      onClick={() => setConfirmResetOpen(true)}
                    >
                      Reset
                    </button>
                  </div>
                </form>
              </div>
            </>
          )}

          {tab === 'my-clients' && (() => {
            const q = clientSearchQuery.trim().toLowerCase();
            const filteredClients = q
              ? activeClients.filter(
                  (c) =>
                    c.client_name.toLowerCase().includes(q) ||
                    c.phone.toLowerCase().includes(q)
                )
              : activeClients;

            return (
              <>
                <div className="section-header">
                  <h1 className="section-title">Active Clients</h1>
                </div>

                <form
                  className="search-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    setClientSearchQuery(clientSearchInput);
                  }}
                >
                  <div className="search-input-wrap">
                    <Search size={15} className="search-icon" />
                    <input
                      className="input search-input"
                      type="text"
                      placeholder="Search name or mobile..."
                      value={clientSearchInput}
                      onChange={(e) => {
                        setClientSearchInput(e.target.value);
                        if (!e.target.value) setClientSearchQuery('');
                      }}
                    />
                    {clientSearchInput && (
                      <button
                        type="button"
                        className="search-clear"
                        aria-label="Clear search"
                        onClick={() => {
                          setClientSearchInput('');
                          setClientSearchQuery('');
                        }}
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>
                  <button type="submit" className="btn btn-primary">
                    Search
                  </button>
                </form>

                <div className="card">
                  {filteredClients.length === 0 ? (
                    <div className="empty-state">
                      {q ? 'No matching clients found.' : 'No active clients yet.'}
                    </div>
                  ) : (
                    <div className="table-wrap">
                      <table className="approvals-table">
                        <thead>
                          <tr>
                            <th>Client</th>
                            <th>Product</th>
                            <th>Amount</th>
                            <th>Commission</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredClients.map((c) => (
                            <tr key={c.id}>
                              <td>
                                <div style={{ fontWeight: 500 }}>{c.client_name}</div>
                                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                                  {c.phone}
                                </div>
                              </td>
                              <td>{PRODUCT_LABELS[c.product_type]}</td>
                              <td className="tabular">{formatINR(c.investment_amount)}</td>
                              <td className="tabular">{formatINR(c.calculated_commission)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            );
          })()}

          {tab === 'payments' && (
            <>
              <div className="section-header">
                <h1 className="section-title">Payments</h1>
              </div>

              <div className="card">
                {payments.length === 0 ? (
                  <div className="empty-state">No payment records yet.</div>
                ) : (
                  <div className="table-wrap">
                    <table className="approvals-table">
                      <thead>
                        <tr>
                          <th>Month</th>
                          <th>Amount</th>
                          <th>Status</th>
                          <th>Paid On</th>
                          <th>Receipt</th>
                        </tr>
                      </thead>
                      <tbody>
                        {payments.map((p) => (
                          <tr key={p.month}>
                            <td style={{ fontWeight: 500 }}>{formatMonthLabel(p.month)}</td>
                            <td className="tabular" style={{ fontWeight: 600 }}>
                              {formatINR(p.amount)}
                            </td>
                            <td>
                              <StatusBadge status={p.status === 'paid' ? 'approved' : 'pending'} />
                            </td>
                            <td style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                              {p.paid_at ? new Date(p.paid_at).toLocaleDateString() : '—'}
                            </td>
                            <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                              {p.receipt_id ? p.receipt_id.slice(0, 8).toUpperCase() : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}

          {tab === 'clients' && (
            <>
              <div className="section-header">
                <h1 className="section-title">Submissions</h1>
              </div>

              <div className="card">
                {submissions.length === 0 ? (
                  <div className="empty-state">No submissions yet.</div>
                ) : (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Client</th>
                          <th>Product</th>
                          <th>Amount</th>
                          <th>Commission</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {submissions.map((sub) => (
                          <tr key={sub.id}>
                            <td>
                              <div style={{ fontWeight: 500 }}>{sub.client_name}</div>
                              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                                {sub.phone}
                              </div>
                            </td>
                            <td>{PRODUCT_LABELS[sub.product_type]}</td>
                            <td className="tabular">{formatINR(sub.investment_amount)}</td>
                            <td className="tabular">
                              {sub.status === 'approved'
                                ? formatINR(sub.calculated_commission)
                                : '—'}
                            </td>
                            <td>
                              <StatusBadge status={sub.status} />
                              {sub.admin_note && (
                                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                                  {sub.admin_note}
                                </div>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </main>
      </div>

      <nav className="mobile-nav">
        <button
          type="button"
          className={`mobile-nav-btn ${tab === 'dashboard' ? 'active' : ''}`}
          onClick={() => setTab('dashboard')}
        >
          <LayoutDashboard size={18} />
          Dashboard
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${tab === 'new-client' ? 'active' : ''}`}
          onClick={() => {
            setSubmitSuccess('');
            setTab('new-client');
          }}
        >
          <UserPlus size={18} />
          New Client
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${tab === 'my-clients' ? 'active' : ''}`}
          onClick={() => setTab('my-clients')}
        >
          <Users size={18} />
          Clients
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${tab === 'payments' ? 'active' : ''}`}
          onClick={() => setTab('payments')}
        >
          <Receipt size={18} />
          Payments
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${tab === 'clients' ? 'active' : ''}`}
          onClick={() => setTab('clients')}
        >
          <FileText size={18} />
          Submissions
        </button>
      </nav>
      <ConfirmModal
        open={confirmSubmitOpen}
        message={`Are you sure you want to submit "${clientName}" for admin approval?`}
        confirmLabel="Yes, Submit"
        confirmVariant="primary"
        loading={submitting}
        onCancel={() => setConfirmSubmitOpen(false)}
        onConfirm={executeClientSubmit}
      />
      <ConfirmModal
        open={confirmResetOpen}
        message="Are you sure you want to reset all fields?"
        confirmLabel="Yes, Reset"
        confirmVariant="reject"
        onCancel={() => setConfirmResetOpen(false)}
        onConfirm={() => {
          resetNewClientForm();
          setConfirmResetOpen(false);
        }}
      />
    </div>
  );
}
