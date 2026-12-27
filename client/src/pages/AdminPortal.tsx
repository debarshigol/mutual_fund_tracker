import { FormEvent, useCallback, useEffect, useState } from 'react';
import { LayoutDashboard, Briefcase, CheckSquare, Users, Percent, LogOut, FileText, X, Search, Eye, EyeOff, Trash2, RotateCcw, Share2, Pencil, Receipt, Bell } from 'lucide-react';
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
import { Pagination } from '../components/Pagination';

interface AdminPortalProps {
  user: AuthUser;
  onLogout: () => void;
}

interface WorkerSummary {
  id: string;
  user_id: string;
  full_name: string;
  is_active: boolean;
  customers_acquired: number;
  total_submissions: number;
  total_fund_size: number;
  monthly_fund_size: number;
  monthly_customers: number;
  monthly_commission: number;
}

interface AdminDashboardData {
  selected_month: string;
  cumulative: {
    total_fund_size: number;
    total_customers_acquired: number;
    total_submissions: number;
    pending_count: number;
    active_workers: number;
    total_workers: number;
    monthly_fund_size: number;
    monthly_commission: number;
    by_product_type: Record<ProductType, { count: number; total_amount: number }>;
  };
  workers_summary: WorkerSummary[];
}

interface AdminSubmission {
  id: string;
  worker_id: string;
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
  worker: {
    id: string;
    user_id: string;
    full_name: string;
  } | null;
}

interface WorkerUser {
  id: string;
  user_id: string;
  full_name: string;
  phone: string | null;
  plain_password?: string | null;
  bank_account_number?: string | null;
  ifsc_code?: string | null;
  branch_name?: string | null;
  is_active: boolean;
  created_at: string;
}

interface WorkerClient {
  id: string;
  client_name: string;
  phone: string;
  email: string;
  product_type: ProductType;
  investment_amount: number;
  calculated_commission: number | null;
  approved_at: string | null;
  worker?: {
    id: string;
    user_id: string;
    full_name: string;
  } | null;
}

interface LedgerEntry {
  worker_id: string;
  user_id: string;
  full_name: string;
  is_active: boolean;
  monthly_sales: number;
  monthly_commission: number;
  payment_status: 'paid' | 'unpaid';
  paid_amount: number | null;
  paid_at: string | null;
  note: string | null;
  receipt_id: string | null;
}

interface PaymentNotification {
  id: string;
  worker_id: string;
  user_id: string;
  full_name: string;
  month: string;
  amount: number;
}

type AdminTab = 'dashboard' | 'clients' | 'approvals' | 'workers' | 'ledger' | 'commission';

export function AdminPortal({ user, onLogout }: AdminPortalProps) {
  const [tab, setTab] = useState<AdminTab>('dashboard');
  const [month, setMonth] = useState<string>(getCurrentMonth());
  const [dashboard, setDashboard] = useState<AdminDashboardData | null>(null);
  const [submissions, setSubmissions] = useState<AdminSubmission[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('pending');
  const [workers, setWorkers] = useState<WorkerUser[]>([]);
  const [rates, setRates] = useState<Record<ProductType, string>>({
    mf_sip: '0.5',
    mf_lumpsum: '0.5',
    health_insurance: '1',
    life_insurance: '1',
  });
  const [defaultRates, setDefaultRates] = useState<Record<ProductType, number>>({
    mf_sip: 0.5,
    mf_lumpsum: 0.5,
    health_insurance: 1,
    life_insurance: 1,
  });
  const [workerRatesList, setWorkerRatesList] = useState<
    { worker_id: string; product_type: ProductType; rate_per_100: number }[]
  >([]);
  const [selectedRateWorker, setSelectedRateWorker] = useState<string>('default');
  const [editingRateWorkerId, setEditingRateWorkerId] = useState<string | null>(null);
  const [rowRates, setRowRates] = useState<Record<ProductType, string>>({
    mf_sip: '0.5',
    mf_lumpsum: '0.5',
    health_insurance: '1',
    life_insurance: '1',
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Create worker form
  const [newFullName, setNewFullName] = useState('');
  const [newUserId, setNewUserId] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [newPhone, setNewPhone] = useState('');
  const [newBankAccount, setNewBankAccount] = useState('');
  const [newIfscCode, setNewIfscCode] = useState('');
  const [newBranchName, setNewBranchName] = useState('');
  const [creatingWorker, setCreatingWorker] = useState(false);

  // Commission saving
  const [savingRates, setSavingRates] = useState(false);

  // Submission detail modal + confirmation
  const [selectedSub, setSelectedSub] = useState<AdminSubmission | null>(null);
  const [confirmAction, setConfirmAction] = useState<'approve' | 'reject' | null>(null);
  const [adminNote, setAdminNote] = useState('');
  const [reviewing, setReviewing] = useState(false);

  // Worker tagged clients & all active clients
  const [allClients, setAllClients] = useState<WorkerClient[]>([]);
  const [clientsTotal, setClientsTotal] = useState(0);
  const [clientsPage, setClientsPage] = useState(1);

  const [submissionsTotal, setSubmissionsTotal] = useState(0);
  const [submissionsPage, setSubmissionsPage] = useState(1);

  const [workersTotal, setWorkersTotal] = useState(0);
  const [workersPage, setWorkersPage] = useState(1);

  const [ledgerEntries, setLedgerEntries] = useState<LedgerEntry[]>([]);
  const [ledgerTotal, setLedgerTotal] = useState(0);
  const [ledgerPage, setLedgerPage] = useState(1);

  const [dashboardWorkersPage, setDashboardWorkersPage] = useState(1);
  const [notifications, setNotifications] = useState<PaymentNotification[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [clientSearchInput, setClientSearchInput] = useState('');
  const [clientSearchQuery, setClientSearchQuery] = useState('');
  const [selectedWorker, setSelectedWorker] = useState<WorkerUser | null>(null);
  const [workerClients, setWorkerClients] = useState<WorkerClient[]>([]);
  const [loadingClients, setLoadingClients] = useState(false);
  const [editingClientId, setEditingClientId] = useState<string | null>(null);
  const [editingClientAmount, setEditingClientAmount] = useState('');
  const [detailWorker, setDetailWorker] = useState<WorkerUser | null>(null);
  const [showWorkerPassword, setShowWorkerPassword] = useState(false);
  const [resetPasswordInput, setResetPasswordInput] = useState('');
  const [shareWorker, setShareWorker] = useState<WorkerUser | null>(null);
  const [shareCopied, setShareCopied] = useState(false);
  const [workerSearchInput, setWorkerSearchInput] = useState('');
  const [workerSearchQuery, setWorkerSearchQuery] = useState('');
  const [workerStatusFilter, setWorkerStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  // Edit worker modal
  const [editWorker, setEditWorker] = useState<WorkerUser | null>(null);
  const [editWorkerForm, setEditWorkerForm] = useState({
    full_name: '',
    phone: '',
    user_id: '',
    password: '',
    bank_account_number: '',
    ifsc_code: '',
    branch_name: '',
  });

  // Generic action confirmation modal
  const [pendingConfirm, setPendingConfirm] = useState<{
    message: string;
    confirmLabel: string;
    variant: 'primary' | 'approve' | 'reject';
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const clientParams = new URLSearchParams({
        page: String(clientsPage),
        limit: '10',
      });
      if (clientSearchQuery.trim()) clientParams.set('q', clientSearchQuery.trim());

      const workerParams = new URLSearchParams({
        page: String(workersPage),
        limit: '10',
        status: workerStatusFilter,
      });
      if (workerSearchQuery.trim()) workerParams.set('q', workerSearchQuery.trim());

      const [dashRes, subRes, workersRes, ratesRes, clientsRes, ledgerRes, notifRes] = await Promise.all([
        apiFetch<AdminDashboardData>(`/admin/dashboard?month=${month}`),
        apiFetch<{ submissions: AdminSubmission[]; total: number }>(
          `/admin/submissions?status=${statusFilter}&page=${submissionsPage}&limit=10`
        ),
        apiFetch<{ workers: WorkerUser[]; total: number }>(`/admin/workers?${workerParams.toString()}`),
        apiFetch<{
          rates: { product_type: ProductType; rate_per_100: number }[];
          worker_rates: { worker_id: string; product_type: ProductType; rate_per_100: number }[];
        }>('/admin/commission-rates'),
        apiFetch<{ clients: WorkerClient[]; total: number }>(`/admin/clients?${clientParams.toString()}`),
        apiFetch<{ entries: LedgerEntry[]; total: number }>(
          `/admin/ledger?month=${month}&page=${ledgerPage}&limit=10`
        ),
        apiFetch<{ notifications: PaymentNotification[] }>('/admin/notifications'),
      ]);

      setDashboard(dashRes);
      setSubmissions(subRes.submissions);
      setSubmissionsTotal(subRes.total ?? subRes.submissions.length);
      setWorkers(workersRes.workers);
      setWorkersTotal(workersRes.total ?? workersRes.workers.length);
      setAllClients(clientsRes.clients);
      setClientsTotal(clientsRes.total ?? clientsRes.clients.length);
      setLedgerEntries(ledgerRes.entries || []);
      setLedgerTotal(ledgerRes.total ?? (ledgerRes.entries || []).length);
      setNotifications(notifRes.notifications || []);

      const nextDefaults: Record<ProductType, number> = {
        mf_sip: 0,
        mf_lumpsum: 0,
        health_insurance: 0,
        life_insurance: 0,
      };
      for (const r of ratesRes.rates) {
        nextDefaults[r.product_type] = Number(r.rate_per_100);
      }
      setDefaultRates(nextDefaults);
      setWorkerRatesList(ratesRes.worker_rates || []);

      const nextRates: Record<ProductType, string> = {
        mf_sip: String(nextDefaults.mf_sip),
        mf_lumpsum: String(nextDefaults.mf_lumpsum),
        health_insurance: String(nextDefaults.health_insurance),
        life_insurance: String(nextDefaults.life_insurance),
      };
      if (selectedRateWorker !== 'default') {
        for (const wr of ratesRes.worker_rates || []) {
          if (wr.worker_id === selectedRateWorker) {
            nextRates[wr.product_type] = String(wr.rate_per_100);
          }
        }
      }
      setRates(nextRates);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load data');
    } finally {
      setLoading(false);
    }
  }, [
    month,
    statusFilter,
    clientsPage,
    clientSearchQuery,
    submissionsPage,
    workersPage,
    workerStatusFilter,
    workerSearchQuery,
    ledgerPage,
  ]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleReview(id: string, action: 'approve' | 'reject', note?: string) {
    setError('');
    setNotice('');
    setReviewing(true);
    try {
      await apiFetch(`/admin/submissions/${id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({ action, admin_note: note }),
      });
      setSelectedSub(null);
      setConfirmAction(null);
      setAdminNote('');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setReviewing(false);
    }
  }

  function getDocNames(sub: AdminSubmission): string[] {
    const docs: string[] = [];
    if (sub.has_bank_details) docs.push('Bank');
    if (sub.has_pan_card) docs.push('PAN');
    if (sub.has_voter_card) docs.push('Voter');
    if (sub.has_aadhar_card) docs.push('Aadhar');
    return docs;
  }

  const sortedSubmissions = [...submissions].sort((a, b) => {
    if (a.status === 'pending' && b.status !== 'pending') return -1;
    if (a.status !== 'pending' && b.status === 'pending') return 1;
    return 0;
  });

  function formatPhoneInput(raw: string): string {
    const digits = raw.replace(/\D/g, '').slice(0, 10);
    if (digits.length <= 5) return digits;
    return `${digits.slice(0, 5)} ${digits.slice(5)}`;
  }

  const isCreateWorkerValid =
    newFullName.trim().length > 0 &&
    /^[a-zA-Z\s]+$/.test(newFullName.trim()) &&
    /^[a-zA-Z0-9]{3,}$/.test(newUserId) &&
    /^[a-zA-Z0-9]{4,}$/.test(newPassword) &&
    newPhone.replace(/\D/g, '').length === 10 &&
    /^[0-9]+$/.test(newBankAccount) &&
    /^[A-Z0-9]+$/.test(newIfscCode) &&
    newBranchName.trim().length > 0;

  function handleCreateWorker(e: FormEvent) {
    e.preventDefault();
    if (!isCreateWorkerValid) {
      setError('Please fill all required worker fields with valid values.');
      return;
    }
    setPendingConfirm({
      message: `Are you sure you want to create worker account "${newFullName}" (${newUserId})?`,
      confirmLabel: 'Yes, Create Worker',
      variant: 'primary',
      onConfirm: async () => {
        setError('');
        setNotice('');
        setCreatingWorker(true);
        try {
          await apiFetch('/admin/workers', {
            method: 'POST',
            body: JSON.stringify({
              full_name: newFullName,
              user_id: newUserId,
              password: newPassword,
              phone: newPhone,
              bank_account_number: newBankAccount,
              ifsc_code: newIfscCode,
              branch_name: newBranchName,
            }),
          });
          setNewFullName('');
          setNewUserId('');
          setNewPassword('');
          setNewPhone('');
          setNewBankAccount('');
          setNewIfscCode('');
          setNewBranchName('');
          setNotice('Worker account created.');
          await loadAll();
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Failed to create worker');
        } finally {
          setCreatingWorker(false);
        }
      },
    });
  }

  function handleOpenEditWorker(worker: WorkerUser) {
    setEditWorker(worker);
    setEditWorkerForm({
      full_name: worker.full_name,
      phone: worker.phone || '',
      user_id: worker.user_id,
      password: '',
      bank_account_number: worker.bank_account_number || '',
      ifsc_code: worker.ifsc_code || '',
      branch_name: worker.branch_name || '',
    });
  }

  function handleSaveEditWorker(e: FormEvent) {
    e.preventDefault();
    if (!editWorker) return;
    if (!editWorkerForm.full_name.trim() || !editWorkerForm.phone.trim() || !editWorkerForm.user_id.trim()) {
      setError('Full name, phone, and user ID are required.');
      return;
    }
    const target = editWorker;
    const payload: Record<string, string> = {
      full_name: editWorkerForm.full_name.trim(),
      phone: editWorkerForm.phone.trim(),
      user_id: editWorkerForm.user_id.trim(),
      bank_account_number: editWorkerForm.bank_account_number.trim(),
      ifsc_code: editWorkerForm.ifsc_code.trim(),
      branch_name: editWorkerForm.branch_name.trim(),
    };
    if (editWorkerForm.password.length >= 4) {
      payload.password = editWorkerForm.password;
    }

    setPendingConfirm({
      message: `Are you sure you want to save changes for "${target.full_name}"?`,
      confirmLabel: 'Yes, Save Changes',
      variant: 'primary',
      onConfirm: async () => {
        setError('');
        setNotice('');
        try {
          await apiFetch(`/admin/workers/${target.id}`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
          });
          setEditWorker(null);
          setNotice(`Updated worker "${payload.full_name}".`);
          await loadAll();
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Failed to update worker');
        }
      },
    });
  }

  function handleShareWorkerCredentials(worker: WorkerUser) {
    setError('');
    setShareCopied(false);
    setShareWorker(worker);
  }

  function getShareableCredentialText(worker: WorkerUser): string {
    return [
      `Meinvest Worker Login`,
      `Login URL: ${window.location.origin}/worker/login`,
      `User ID: ${worker.user_id}`,
      `Password: ${worker.plain_password || '(Not set — reset password in View)'}`,
    ].join('\n');
  }

  async function handleCopyShareText() {
    if (!shareWorker) return;
    try {
      await navigator.clipboard.writeText(getShareableCredentialText(shareWorker));
      setShareCopied(true);
    } catch {
      setError('Could not copy to clipboard.');
    }
  }

  function handleResetWorkerPassword(e: FormEvent) {
    e.preventDefault();
    if (!detailWorker) return;
    if (resetPasswordInput.length < 4) {
      setError('Password must be at least 4 characters');
      return;
    }
    const target = detailWorker;
    const nextPwd = resetPasswordInput;
    setPendingConfirm({
      message: `Are you sure you want to reset the password for "${target.full_name}" (${target.user_id})?`,
      confirmLabel: 'Yes, Reset Password',
      variant: 'primary',
      onConfirm: async () => {
        setError('');
        setNotice('');
        try {
          const res = await apiFetch<{ worker: WorkerUser }>(`/admin/workers/${target.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ password: nextPwd }),
          });
          setDetailWorker(res.worker);
          setResetPasswordInput('');
          setShowWorkerPassword(true);
          setNotice(`Password updated for ${target.full_name}.`);
          await loadAll();
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Failed to reset password');
        }
      },
    });
  }

  function handleToggleWorker(worker: WorkerUser) {
    const nextAction = worker.is_active ? 'deactivate' : 'activate';
    setPendingConfirm({
      message: `Are you sure you want to ${nextAction} worker "${worker.full_name}"?`,
      confirmLabel: worker.is_active ? 'Yes, Deactivate' : 'Yes, Activate',
      variant: worker.is_active ? 'reject' : 'approve',
      onConfirm: async () => {
        setError('');
        try {
          await apiFetch(`/admin/workers/${worker.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ is_active: !worker.is_active }),
          });
          await loadAll();
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Failed to update worker');
        }
      },
    });
  }

  async function handleViewWorkerClients(worker: WorkerUser) {
    setSelectedWorker(worker);
    setLoadingClients(true);
    setError('');
    try {
      const res = await apiFetch<{ clients: WorkerClient[] }>(`/admin/workers/${worker.id}/clients`);
      setWorkerClients(res.clients);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load worker clients');
    } finally {
      setLoadingClients(false);
    }
  }

  function handleDeactivateClient(client: WorkerClient) {
    setPendingConfirm({
      message: `Are you sure you want to deactivate "${client.client_name}"? They will be removed from the worker's active list and stop earning commission.`,
      confirmLabel: 'Yes, Deactivate',
      variant: 'reject',
      onConfirm: async () => {
        setError('');
        setNotice('');
        try {
          await apiFetch(`/admin/clients/${client.id}/deactivate`, { method: 'PATCH' });
          setNotice('Customer deactivated and removed from worker list.');
          if (selectedWorker) {
            await handleViewWorkerClients(selectedWorker);
          }
          await loadAll();
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Failed to deactivate customer');
        }
      },
    });
  }

  function handleMarkLedgerPaid(entry: LedgerEntry) {
    setPendingConfirm({
      message: `Are you sure you want to mark ${formatINR(entry.monthly_commission)} payment for "${entry.full_name}" (${month}) as done?`,
      confirmLabel: 'Yes, Mark Done',
      variant: 'approve',
      onConfirm: async () => {
        setError('');
        setNotice('');
        try {
          await apiFetch('/admin/ledger/mark-paid', {
            method: 'POST',
            body: JSON.stringify({
              worker_id: entry.worker_id,
              month,
              amount: entry.monthly_commission,
            }),
          });
          setNotice(`Payment marked as done for ${entry.full_name} (${month}).`);
          await loadAll();
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Failed to mark payment as done');
        }
      },
    });
  }

  function handleSaveClientAmount(client: WorkerClient) {
    const nextAmt = Number(editingClientAmount);
    if (Number.isNaN(nextAmt) || nextAmt <= 0) {
      setError('Amount must be greater than 0');
      return;
    }
    setPendingConfirm({
      message: `Are you sure you want to update "${client.client_name}" amount to ${formatINR(nextAmt)}? Commission will be recalculated automatically.`,
      confirmLabel: 'Yes, Save Amount',
      variant: 'primary',
      onConfirm: async () => {
        setError('');
        setNotice('');
        try {
          await apiFetch(`/admin/clients/${client.id}/amount`, {
            method: 'PATCH',
            body: JSON.stringify({ investment_amount: nextAmt }),
          });
          setEditingClientId(null);
          setNotice(`Updated amount and recalculated commission for ${client.client_name}.`);
          if (selectedWorker) {
            await handleViewWorkerClients(selectedWorker);
          }
          await loadAll();
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Failed to update client amount');
        }
      },
    });
  }

  function handleSelectRateWorker(workerId: string) {
    setSelectedRateWorker(workerId);
    const nextRates: Record<ProductType, string> = {
      mf_sip: String(defaultRates.mf_sip),
      mf_lumpsum: String(defaultRates.mf_lumpsum),
      health_insurance: String(defaultRates.health_insurance),
      life_insurance: String(defaultRates.life_insurance),
    };
    if (workerId !== 'default') {
      for (const wr of workerRatesList) {
        if (wr.worker_id === workerId) {
          nextRates[wr.product_type] = String(wr.rate_per_100);
        }
      }
    }
    setRates(nextRates);
  }

  function getWorkerEffectiveRate(workerId: string, productType: ProductType): { rate: number; isCustom: boolean } {
    const custom = workerRatesList.find(
      (wr) => wr.worker_id === workerId && wr.product_type === productType
    );
    if (custom) {
      return { rate: Number(custom.rate_per_100), isCustom: true };
    }
    return { rate: defaultRates[productType] ?? 0, isCustom: false };
  }

  function handleStartEditWorkerRate(worker: WorkerUser) {
    setEditingRateWorkerId(worker.id);
    setRowRates({
      mf_sip: String(getWorkerEffectiveRate(worker.id, 'mf_sip').rate),
      mf_lumpsum: String(getWorkerEffectiveRate(worker.id, 'mf_lumpsum').rate),
      health_insurance: String(getWorkerEffectiveRate(worker.id, 'health_insurance').rate),
      life_insurance: String(getWorkerEffectiveRate(worker.id, 'life_insurance').rate),
    });
  }

  function handleSaveRowRates(worker: WorkerUser) {
    setPendingConfirm({
      message: `Are you sure you want to update commission rates for ${worker.full_name} (${worker.user_id})?`,
      confirmLabel: 'Yes, Save Rates',
      variant: 'primary',
      onConfirm: async () => {
        setError('');
        setNotice('');
        setSavingRates(true);
        try {
          await apiFetch('/admin/commission-rates', {
            method: 'PUT',
            body: JSON.stringify({
              worker_id: worker.id,
              rates: PRODUCT_TYPES.map((pt) => ({
                product_type: pt,
                rate_per_100: Number(rowRates[pt] || 0),
              })),
            }),
          });
          setEditingRateWorkerId(null);
          setNotice(`Commission rates saved for ${worker.full_name} (${worker.user_id}).`);
          await loadAll();
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Failed to save rates');
        } finally {
          setSavingRates(false);
        }
      },
    });
  }

  function handleSaveRates(e: FormEvent) {
    e.preventDefault();
    const targetWorker = workers.find((w) => w.id === selectedRateWorker);
    const targetLabel = targetWorker
      ? `${targetWorker.full_name} (${targetWorker.user_id})`
      : 'Default (All Workers)';
    setPendingConfirm({
      message: `Are you sure you want to update commission rates for ${targetLabel}?`,
      confirmLabel: 'Yes, Save Rates',
      variant: 'primary',
      onConfirm: async () => {
        setError('');
        setNotice('');
        setSavingRates(true);
        try {
          await apiFetch('/admin/commission-rates', {
            method: 'PUT',
            body: JSON.stringify({
              worker_id: selectedRateWorker,
              rates: PRODUCT_TYPES.map((pt) => ({
                product_type: pt,
                rate_per_100: Number(rates[pt] || 0),
              })),
            }),
          });
          setNotice(`Commission rates saved for ${targetLabel}.`);
          await loadAll();
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Failed to save rates');
        } finally {
          setSavingRates(false);
        }
      },
    });
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-left">
          <div className="brand-mark">M</div>
          <span className="topbar-title">Meinvest Admin</span>
        </div>
        <div className="topbar-right">
          <div className="notif-wrap">
            <button
              type="button"
              className="notif-btn"
              aria-label="Notifications"
              onClick={() => setNotifOpen((prev) => !prev)}
            >
              <Bell size={17} />
              {notifications.length > 0 && (
                <span className="notif-badge tabular">{notifications.length}</span>
              )}
            </button>

            {notifOpen && (
              <div className="notif-dropdown">
                <div className="notif-header">Pending Payments</div>
                {notifications.length === 0 ? (
                  <div className="empty-state" style={{ padding: '20px 14px' }}>
                    No pending payments due.
                  </div>
                ) : (
                  notifications.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      className="notif-item"
                      onClick={() => {
                        setMonth(n.month);
                        setTab('ledger');
                        setNotifOpen(false);
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 500, fontSize: 13 }}>{n.full_name}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          {formatMonthLabel(n.month)} &middot; {n.user_id}
                        </div>
                      </div>
                      <div className="tabular" style={{ fontWeight: 600, fontSize: 13, color: 'var(--danger)' }}>
                        {formatINR(n.amount)}
                      </div>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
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
            onClick={() => {
              setNotice('');
              setTab('dashboard');
            }}
          >
            <LayoutDashboard size={16} />
            Dashboard
          </button>
          <button
            type="button"
            className={`nav-item ${tab === 'clients' ? 'active' : ''}`}
            onClick={() => {
              setNotice('');
              setTab('clients');
            }}
          >
            <Briefcase size={16} />
            Clients
          </button>
          <button
            type="button"
            className={`nav-item ${tab === 'approvals' ? 'active' : ''}`}
            onClick={() => {
              setNotice('');
              setTab('approvals');
            }}
          >
            <CheckSquare size={16} />
            Approvals
          </button>
          <button
            type="button"
            className={`nav-item ${tab === 'workers' ? 'active' : ''}`}
            onClick={() => {
              setNotice('');
              setTab('workers');
            }}
          >
            <Users size={16} />
            Workers
          </button>
          <button
            type="button"
            className={`nav-item ${tab === 'ledger' ? 'active' : ''}`}
            onClick={() => {
              setNotice('');
              setTab('ledger');
            }}
          >
            <Receipt size={16} />
            Ledger
          </button>
          <button
            type="button"
            className={`nav-item ${tab === 'commission' ? 'active' : ''}`}
            onClick={() => {
              setNotice('');
              setTab('commission');
            }}
          >
            <Percent size={16} />
            Commission
          </button>
        </aside>

        <main className="main-content">
          {error && <div className="alert-error">{error}</div>}
          {notice && <div className="alert-success">{notice}</div>}

          {tab === 'dashboard' && (
            <>
              <div className="section-header">
                <h1 className="section-title">Cumulative Dashboard</h1>
                <MonthSelector month={month} onChange={setMonth} />
              </div>

              {loading && !dashboard ? (
                <div className="card empty-state">Loading...</div>
              ) : (
                dashboard && (
                  <>
                    <div className="kpi-grid">
                      <div className="card">
                        <div className="kpi-label">Total Fund Size Sold</div>
                        <div className="kpi-value tabular">
                          {formatINR(dashboard.cumulative.total_fund_size)}
                        </div>
                      </div>
                      <div className="card">
                        {dashboard.cumulative.pending_count > 0 && (
                          <span className="kpi-pending-badge tabular" title="Pending approvals">
                            {dashboard.cumulative.pending_count}
                          </span>
                        )}
                        <div className="kpi-label">Customers Acquired</div>
                        <div className="kpi-value tabular">
                          {dashboard.cumulative.total_customers_acquired}
                        </div>
                      </div>
                      <div className="card">
                        <div className="kpi-label">Monthly Worker Payout</div>
                        <div className="kpi-value tabular">
                          {formatINR(dashboard.cumulative.monthly_commission)}
                        </div>
                        <div className="kpi-meta tabular">{dashboard.selected_month}</div>
                      </div>
                      <div className="card">
                        <div className="kpi-label">Active Workers</div>
                        <div className="kpi-value tabular">
                          {dashboard.cumulative.active_workers}
                        </div>
                        <div className="kpi-meta tabular">
                          of {dashboard.cumulative.total_workers} total
                        </div>
                      </div>
                    </div>

                    <div className="card">
                      <div className="kpi-label" style={{ marginBottom: 12 }}>
                        Worker Monthly Earnings ({dashboard.selected_month})
                      </div>
                      {dashboard.workers_summary.length === 0 ? (
                        <div className="empty-state">No workers created yet.</div>
                      ) : (
                        <div className="table-wrap">
                          <table>
                            <thead>
                              <tr>
                                <th>Worker</th>
                                <th>Customers</th>
                                <th>Total Fund Size</th>
                                <th>Monthly Sales</th>
                                <th>Monthly Commission</th>
                              </tr>
                            </thead>
                            <tbody>
                              {dashboard.workers_summary
                                .slice((dashboardWorkersPage - 1) * 10, dashboardWorkersPage * 10)
                                .map((w) => (
                                <tr key={w.id}>
                                  <td>
                                    <div style={{ fontWeight: 500 }}>{w.full_name}</div>
                                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                                      {w.user_id}
                                    </div>
                                  </td>
                                  <td className="tabular">{w.customers_acquired}</td>
                                  <td className="tabular">{formatINR(w.total_fund_size)}</td>
                                  <td className="tabular">{formatINR(w.monthly_fund_size)}</td>
                                  <td
                                    className="tabular"
                                    style={{ fontWeight: 600, color: w.monthly_commission > 0 ? 'var(--danger)' : undefined }}
                                  >
                                    {formatINR(w.monthly_commission)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                      <Pagination
                        page={dashboardWorkersPage}
                        total={dashboard.workers_summary.length}
                        onPageChange={setDashboardWorkersPage}
                      />
                    </div>

                    <div className="card">
                      <div className="kpi-label" style={{ marginBottom: 12 }}>
                        Product Breakdown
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
                              const item = dashboard.cumulative.by_product_type[pt];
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

          {tab === 'clients' && (
              <>
                <div className="section-header">
                  <h1 className="section-title">Clients</h1>
                </div>

                <form
                  className="search-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    setClientsPage(1);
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
                        if (!e.target.value) {
                          setClientsPage(1);
                          setClientSearchQuery('');
                        }
                      }}
                    />
                    {clientSearchInput && (
                      <button
                        type="button"
                        className="search-clear"
                        aria-label="Clear search"
                        onClick={() => {
                          setClientSearchInput('');
                          setClientsPage(1);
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
                  {allClients.length === 0 ? (
                    <div className="empty-state">
                      {clientSearchQuery.trim() ? 'No matching clients found.' : 'No active clients yet.'}
                    </div>
                  ) : (
                    <>
                      <div className="table-wrap">
                        <table className="approvals-table clients-table">
                          <thead>
                            <tr>
                              <th>Client</th>
                              <th>Worker</th>
                              <th>Product</th>
                              <th>Amount</th>
                              <th>Commission</th>
                              <th>Action</th>
                            </tr>
                          </thead>
                          <tbody>
                            {allClients.map((c) => {
                            const isEditingAmt = editingClientId === c.id;
                            return (
                              <tr key={c.id}>
                                <td>
                                  <div style={{ fontWeight: 500 }}>{c.client_name}</div>
                                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                                    {c.phone}
                                  </div>
                                </td>
                                <td>
                                  <div>{c.worker?.full_name || '—'}</div>
                                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                                    {c.worker?.user_id}
                                  </div>
                                </td>
                                <td>{PRODUCT_LABELS[c.product_type]}</td>
                                <td className="tabular">
                                  {isEditingAmt ? (
                                    <input
                                      className="input tabular"
                                      style={{ width: '100%', maxWidth: 110, padding: '6px 8px', fontSize: 13 }}
                                      type="number"
                                      min="1"
                                      step="any"
                                      value={editingClientAmount}
                                      onChange={(e) => setEditingClientAmount(e.target.value)}
                                    />
                                  ) : (
                                    formatINR(c.investment_amount)
                                  )}
                                </td>
                                <td className="tabular">{formatINR(c.calculated_commission)}</td>
                                <td>
                                  {isEditingAmt ? (
                                    <div style={{ display: 'flex', gap: 6 }}>
                                      <button
                                        type="button"
                                        className="btn btn-approve"
                                        onClick={() => handleSaveClientAmount(c)}
                                      >
                                        Save
                                      </button>
                                      <button
                                        type="button"
                                        className="btn btn-secondary btn-sm"
                                        onClick={() => setEditingClientId(null)}
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  ) : (
                                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                                      <div className="doc-tooltip-wrap">
                                        <button
                                          type="button"
                                          className="btn btn-secondary btn-sm"
                                          style={{ padding: '6px 8px' }}
                                          aria-label="Edit"
                                          onClick={() => {
                                            setEditingClientId(c.id);
                                            setEditingClientAmount(String(c.investment_amount));
                                          }}
                                        >
                                          <Pencil size={15} />
                                        </button>
                                        <div className="doc-tooltip">Edit</div>
                                      </div>
                                      <div className="doc-tooltip-wrap">
                                        <button
                                          type="button"
                                          className="btn btn-reject"
                                          style={{ padding: '6px 8px' }}
                                          aria-label="Deactivate"
                                          onClick={() => handleDeactivateClient(c)}
                                        >
                                          <Trash2 size={15} />
                                        </button>
                                        <div className="doc-tooltip">Deactivate</div>
                                      </div>
                                    </div>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                    <Pagination
                      page={clientsPage}
                      total={clientsTotal}
                      onPageChange={setClientsPage}
                    />
                    </>
                  )}
                </div>
              </>
          )}

          {tab === 'approvals' && (
            <>
              <div className="section-header">
                <h1 className="section-title">Client Approvals</h1>
                <div className="filter-tabs">
                  {(['pending', 'approved', 'rejected', 'all'] as const).map((status) => (
                    <button
                      key={status}
                      type="button"
                      className={`filter-tab ${statusFilter === status ? 'active' : ''}`}
                      onClick={() => {
                        setSubmissionsPage(1);
                        setStatusFilter(status);
                      }}
                    >
                      {status.charAt(0).toUpperCase() + status.slice(1)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="card">
                {sortedSubmissions.length === 0 ? (
                  <div className="empty-state">No {statusFilter === 'all' ? '' : statusFilter} submissions.</div>
                ) : (
                  <>
                  <div className="table-wrap">
                    <table className="approvals-table">
                      <thead>
                        <tr>
                          <th>Client</th>
                          <th>Product &amp; Amount</th>
                          <th>Documents</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {sortedSubmissions.map((sub) => {
                          const docs = getDocNames(sub);
                          return (
                            <tr
                              key={sub.id}
                              className={`row-clickable ${sub.status === 'pending' ? 'row-pending' : ''}`}
                              onClick={() => {
                                setSelectedSub(sub);
                                setConfirmAction(null);
                                setAdminNote('');
                              }}
                            >
                              <td style={{ fontWeight: 500 }}>{sub.client_name}</td>
                              <td>
                                <div>{PRODUCT_LABELS[sub.product_type]}</div>
                                <div className="tabular" style={{ fontWeight: 500 }}>
                                  {formatINR(sub.investment_amount)}
                                </div>
                                {sub.status === 'approved' && (
                                  <div className="tabular" style={{ fontSize: 12, color: 'var(--accent)' }}>
                                    Commission: {formatINR(sub.calculated_commission)}
                                  </div>
                                )}
                              </td>
                              <td>
                                <div className="doc-tooltip-wrap">
                                  <FileText size={17} />
                                  <span className="tabular" style={{ fontSize: 12 }}>
                                    {docs.length}/4
                                  </span>
                                  <div className="doc-tooltip">
                                    {docs.length > 0 ? docs.join(', ') : 'No documents'}
                                  </div>
                                </div>
                              </td>
                              <td>
                                <StatusBadge status={sub.status} />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <Pagination
                    page={submissionsPage}
                    total={submissionsTotal}
                    onPageChange={setSubmissionsPage}
                  />
                  </>
                )}
              </div>
            </>
          )}

          {tab === 'workers' && (
            <>
              <div className="section-header">
                <h1 className="section-title">Workers</h1>
                <div className="filter-tabs">
                  {(['all', 'active', 'inactive'] as const).map((status) => (
                    <button
                      key={status}
                      type="button"
                      className={`filter-tab ${workerStatusFilter === status ? 'active' : ''}`}
                      onClick={() => {
                        setWorkersPage(1);
                        setWorkerStatusFilter(status);
                      }}
                    >
                      {status.charAt(0).toUpperCase() + status.slice(1)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="card">
                <form onSubmit={handleCreateWorker} className="form-stack">
                  <div className="kpi-label">Create Worker Access</div>
                  <div className="form-grid">
                    <div className="field">
                      <label className="field-label" htmlFor="w_name">
                        Full Name <span style={{ color: '#dc2626' }}>*</span>
                      </label>
                      <input
                        id="w_name"
                        className="input"
                        type="text"
                        value={newFullName}
                        onChange={(e) => setNewFullName(e.target.value.replace(/[^a-zA-Z\s]/g, ''))}
                        required
                      />
                    </div>
                    <div className="field">
                      <label className="field-label" htmlFor="w_uid">
                        User ID <span style={{ color: '#dc2626' }}>*</span>
                      </label>
                      <input
                        id="w_uid"
                        className="input"
                        type="text"
                        value={newUserId}
                        onChange={(e) => setNewUserId(e.target.value.replace(/[^a-zA-Z0-9]/g, ''))}
                        required
                      />
                    </div>
                    <div className="field">
                      <label className="field-label" htmlFor="w_pwd">
                        Password <span style={{ color: '#dc2626' }}>*</span>
                      </label>
                      <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                        <input
                          id="w_pwd"
                          className="input"
                          style={{ paddingRight: 36 }}
                          type={showNewPassword ? 'text' : 'password'}
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value.replace(/[^a-zA-Z0-9]/g, ''))}
                          required
                        />
                        <button
                          type="button"
                          className="search-clear"
                          style={{ right: 8 }}
                          onClick={() => setShowNewPassword((prev) => !prev)}
                          aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                        >
                          {showNewPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                        </button>
                      </div>
                    </div>
                    <div className="field">
                      <label className="field-label" htmlFor="w_phone">
                        Phone <span style={{ color: '#dc2626' }}>*</span>
                      </label>
                      <input
                        id="w_phone"
                        className="input tabular"
                        type="tel"
                        placeholder="00000 00000"
                        maxLength={11}
                        value={newPhone}
                        onChange={(e) => setNewPhone(formatPhoneInput(e.target.value))}
                        required
                      />
                    </div>
                    <div className="field">
                      <label className="field-label" htmlFor="w_bank">
                        Bank Account Number <span style={{ color: '#dc2626' }}>*</span>
                      </label>
                      <input
                        id="w_bank"
                        className="input tabular"
                        type="text"
                        inputMode="numeric"
                        value={newBankAccount}
                        onChange={(e) => setNewBankAccount(e.target.value.replace(/[^0-9]/g, ''))}
                        required
                      />
                    </div>
                    <div className="field">
                      <label className="field-label" htmlFor="w_ifsc">
                        IFSC Code <span style={{ color: '#dc2626' }}>*</span>
                      </label>
                      <input
                        id="w_ifsc"
                        className="input"
                        type="text"
                        value={newIfscCode}
                        onChange={(e) =>
                          setNewIfscCode(e.target.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase())
                        }
                        required
                      />
                    </div>
                    <div className="field">
                      <label className="field-label" htmlFor="w_branch">
                        Branch Name <span style={{ color: '#dc2626' }}>*</span>
                      </label>
                      <input
                        id="w_branch"
                        className="input"
                        type="text"
                        value={newBranchName}
                        onChange={(e) => setNewBranchName(e.target.value)}
                        required
                      />
                    </div>
                  </div>
                  <div>
                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={creatingWorker || !isCreateWorkerValid}
                    >
                      {creatingWorker ? 'Creating...' : 'Create Worker'}
                    </button>
                  </div>
                </form>
              </div>

              <form
                className="search-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  setWorkersPage(1);
                  setWorkerSearchQuery(workerSearchInput);
                }}
              >
                <div className="search-input-wrap">
                  <Search size={15} className="search-icon" />
                  <input
                    className="input search-input"
                    type="text"
                    placeholder="Search worker name, user ID, or mobile..."
                    value={workerSearchInput}
                    onChange={(e) => {
                      setWorkerSearchInput(e.target.value);
                      if (!e.target.value) {
                        setWorkersPage(1);
                        setWorkerSearchQuery('');
                      }
                    }}
                  />
                  {workerSearchInput && (
                    <button
                      type="button"
                      className="search-clear"
                      aria-label="Clear search"
                      onClick={() => {
                        setWorkerSearchInput('');
                        setWorkersPage(1);
                        setWorkerSearchQuery('');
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
                {workers.length === 0 ? (
                  <div className="empty-state">
                    {workerSearchQuery.trim() ? 'No matching workers found.' : 'No workers yet.'}
                  </div>
                ) : (
                  <>
                  <div className="table-wrap">
                    <table className="approvals-table">
                      <thead>
                        <tr>
                          <th>Name</th>
                          <th>User ID</th>
                          <th>Phone</th>
                          <th>Status</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {workers.map((w) => (
                          <tr
                            key={w.id}
                            className="row-clickable"
                            onClick={() => {
                              setDetailWorker(w);
                              setShowWorkerPassword(false);
                            }}
                          >
                            <td style={{ fontWeight: 500 }}>{w.full_name}</td>
                            <td>{w.user_id}</td>
                            <td>{w.phone || '—'}</td>
                            <td>
                              <span className={`badge ${w.is_active ? 'badge-approved' : 'badge-rejected'}`}>
                                {w.is_active ? 'Active' : 'Inactive'}
                              </span>
                            </td>
                            <td onClick={(e) => e.stopPropagation()}>
                              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  onClick={() => handleViewWorkerClients(w)}
                                >
                                  Clients
                                </button>
                                <div className="doc-tooltip-wrap">
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    style={{ padding: '6px 8px' }}
                                    aria-label="Edit"
                                    onClick={() => handleOpenEditWorker(w)}
                                  >
                                    <Pencil size={15} />
                                  </button>
                                  <div className="doc-tooltip">Edit</div>
                                </div>
                                <div className="doc-tooltip-wrap">
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    style={{ padding: '6px 8px' }}
                                    aria-label="Share Credential"
                                    onClick={() => handleShareWorkerCredentials(w)}
                                  >
                                    <Share2 size={15} />
                                  </button>
                                  <div className="doc-tooltip">Share Credential</div>
                                </div>
                                <div className="doc-tooltip-wrap">
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    style={{ padding: '6px 8px' }}
                                    aria-label="View"
                                    onClick={() => {
                                      setDetailWorker(w);
                                      setShowWorkerPassword(false);
                                      setResetPasswordInput('');
                                    }}
                                  >
                                    <Eye size={15} />
                                  </button>
                                  <div className="doc-tooltip">View</div>
                                </div>
                                <div className="doc-tooltip-wrap">
                                  <button
                                    type="button"
                                    className={w.is_active ? 'btn btn-reject' : 'btn btn-secondary btn-sm'}
                                    style={{ padding: '6px 8px' }}
                                    aria-label={w.is_active ? 'Deactivate' : 'Activate'}
                                    onClick={() => handleToggleWorker(w)}
                                  >
                                    {w.is_active ? <Trash2 size={15} /> : <RotateCcw size={15} />}
                                  </button>
                                  <div className="doc-tooltip">
                                    {w.is_active ? 'Deactivate' : 'Activate'}
                                  </div>
                                </div>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <Pagination
                    page={workersPage}
                    total={workersTotal}
                    onPageChange={setWorkersPage}
                  />
                  </>
                )}
              </div>

              {selectedWorker && (
                <div className="card">
                  <div className="section-header" style={{ marginBottom: 12 }}>
                    <div className="kpi-label" style={{ marginBottom: 0 }}>
                      Active Clients — {selectedWorker.full_name} ({selectedWorker.user_id})
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setSelectedWorker(null)}
                    >
                      Close
                    </button>
                  </div>

                  {loadingClients ? (
                    <div className="empty-state">Loading...</div>
                  ) : workerClients.length === 0 ? (
                    <div className="empty-state">No active clients tagged to this worker.</div>
                  ) : (
                    <div className="table-wrap">
                      <table className="approvals-table">
                        <thead>
                          <tr>
                            <th>Client</th>
                            <th>Product</th>
                            <th>Amount</th>
                            <th>Commission</th>
                            <th>Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {workerClients.map((c) => {
                            const isEditingAmt = editingClientId === c.id;
                            return (
                              <tr key={c.id}>
                                <td>
                                  <div style={{ fontWeight: 500 }}>{c.client_name}</div>
                                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                                    {c.phone}
                                  </div>
                                </td>
                                <td>{PRODUCT_LABELS[c.product_type]}</td>
                                <td className="tabular">
                                  {isEditingAmt ? (
                                    <input
                                      className="input tabular"
                                      style={{ width: '100%', maxWidth: 110, padding: '6px 8px', fontSize: 13 }}
                                      type="number"
                                      min="1"
                                      step="any"
                                      value={editingClientAmount}
                                      onChange={(e) => setEditingClientAmount(e.target.value)}
                                    />
                                  ) : (
                                    formatINR(c.investment_amount)
                                  )}
                                </td>
                                <td className="tabular">{formatINR(c.calculated_commission)}</td>
                                <td>
                                  {isEditingAmt ? (
                                    <div style={{ display: 'flex', gap: 6 }}>
                                      <button
                                        type="button"
                                        className="btn btn-approve"
                                        onClick={() => handleSaveClientAmount(c)}
                                      >
                                        Save
                                      </button>
                                      <button
                                        type="button"
                                        className="btn btn-secondary btn-sm"
                                        onClick={() => setEditingClientId(null)}
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  ) : (
                                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                                      <div className="doc-tooltip-wrap">
                                        <button
                                          type="button"
                                          className="btn btn-secondary btn-sm"
                                          style={{ padding: '6px 8px' }}
                                          aria-label="Edit"
                                          onClick={() => {
                                            setEditingClientId(c.id);
                                            setEditingClientAmount(String(c.investment_amount));
                                          }}
                                        >
                                          <Pencil size={15} />
                                        </button>
                                        <div className="doc-tooltip">Edit</div>
                                      </div>
                                      <div className="doc-tooltip-wrap">
                                        <button
                                          type="button"
                                          className="btn btn-reject"
                                          style={{ padding: '6px 8px' }}
                                          aria-label="Deactivate"
                                          onClick={() => handleDeactivateClient(c)}
                                        >
                                          <Trash2 size={15} />
                                        </button>
                                        <div className="doc-tooltip">Deactivate</div>
                                      </div>
                                    </div>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {tab === 'ledger' && (
            <>
              <div className="section-header">
                <h1 className="section-title">Ledger</h1>
                <MonthSelector month={month} onChange={setMonth} />
              </div>

              <div className="card">
                {ledgerEntries.length === 0 ? (
                  <div className="empty-state">No workers found.</div>
                ) : (
                  <>
                  <div className="table-wrap">
                    <table className="approvals-table">
                      <thead>
                        <tr>
                          <th>Worker</th>
                          <th>Monthly Sales</th>
                          <th>Commission</th>
                          <th>Payment</th>
                          <th>Paid On</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ledgerEntries.map((entry) => {
                          const isPaid = entry.payment_status === 'paid';
                          return (
                            <tr key={entry.worker_id}>
                              <td>
                                <div style={{ fontWeight: 500 }}>{entry.full_name}</div>
                                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                                  {entry.user_id}
                                </div>
                              </td>
                              <td className="tabular">{formatINR(entry.monthly_sales)}</td>
                              <td
                                className="tabular"
                                style={{
                                  fontWeight: 600,
                                  color: !isPaid && entry.monthly_commission > 0 ? 'var(--danger)' : undefined,
                                }}
                              >
                                {formatINR(isPaid && entry.paid_amount !== null ? entry.paid_amount : entry.monthly_commission)}
                              </td>
                              <td>
                                <StatusBadge status={isPaid ? 'approved' : 'pending'} />
                              </td>
                              <td style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                                {isPaid && entry.paid_at
                                  ? new Date(entry.paid_at).toLocaleDateString()
                                  : '—'}
                              </td>
                              <td>
                                {isPaid ? (
                                  <span style={{ fontSize: 13, color: 'var(--accent)', fontWeight: 500 }}>
                                    Done
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    className="btn btn-approve"
                                    onClick={() => handleMarkLedgerPaid(entry)}
                                  >
                                    Mark Done
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <Pagination
                    page={ledgerPage}
                    total={ledgerTotal}
                    onPageChange={setLedgerPage}
                  />
                  </>
                )}
              </div>
            </>
          )}

          {tab === 'commission' && (
            <>
              <div className="section-header">
                <h1 className="section-title">Commission Rates</h1>
              </div>

              <div className="card">
                <form onSubmit={handleSaveRates} className="form-stack">
                  <div className="kpi-label">Worker Commission per ₹100</div>

                  <div className="field">
                    <label className="field-label" htmlFor="rate_worker_select">
                      Select Worker
                    </label>
                    <select
                      id="rate_worker_select"
                      className="select"
                      value={selectedRateWorker}
                      onChange={(e) => handleSelectRateWorker(e.target.value)}
                    >
                      <option value="default">Default (All Workers)</option>
                      {workers.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.full_name} ({w.user_id})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="form-grid">
                    {PRODUCT_TYPES.map((pt) => (
                      <div className="field" key={pt}>
                        <label className="field-label" htmlFor={`rate_${pt}`}>
                          {PRODUCT_LABELS[pt]} (₹ per ₹100)
                        </label>
                        <input
                          id={`rate_${pt}`}
                          className="input tabular"
                          type="number"
                          min="0"
                          step="0.01"
                          value={rates[pt]}
                          onChange={(e) =>
                            setRates((prev) => ({ ...prev, [pt]: e.target.value }))
                          }
                          required
                        />
                      </div>
                    ))}
                  </div>
                  <div>
                    <button type="submit" className="btn btn-primary" disabled={savingRates}>
                      {savingRates ? 'Saving...' : 'Submit'}
                    </button>
                  </div>
                </form>
              </div>

              <div className="card">
                <div className="kpi-label" style={{ marginBottom: 12 }}>
                  Worker Commission Rates (per ₹100)
                </div>
                {workers.length === 0 ? (
                  <div className="empty-state">No workers created yet.</div>
                ) : (
                  <>
                  <div className="table-wrap">
                    <table className="approvals-table rates-table">
                      <thead>
                        <tr>
                          <th>Worker</th>
                          {PRODUCT_TYPES.map((pt) => (
                            <th key={pt}>{PRODUCT_LABELS[pt]}</th>
                          ))}
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {workers.map((w) => {
                          const isEditing = editingRateWorkerId === w.id;
                          return (
                            <tr key={w.id}>
                              <td>
                                <div style={{ fontWeight: 500 }}>{w.full_name}</div>
                                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                                  {w.user_id}
                                </div>
                              </td>
                              {PRODUCT_TYPES.map((pt) => {
                                if (isEditing) {
                                  return (
                                    <td key={pt}>
                                      <input
                                        className="input tabular"
                                        style={{ width: '100%', maxWidth: 84, padding: '6px 8px', fontSize: 13 }}
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        value={rowRates[pt]}
                                        onChange={(e) =>
                                          setRowRates((prev) => ({ ...prev, [pt]: e.target.value }))
                                        }
                                      />
                                    </td>
                                  );
                                }
                                const { rate, isCustom } = getWorkerEffectiveRate(w.id, pt);
                                return (
                                  <td key={pt} className="tabular">
                                    <span style={{ fontWeight: isCustom ? 600 : 400 }}>
                                      ₹{rate.toFixed(2)}
                                    </span>
                                    {isCustom && (
                                      <span
                                        className="badge badge-approved"
                                        style={{ marginLeft: 6, fontSize: 11 }}
                                      >
                                        Custom
                                      </span>
                                    )}
                                  </td>
                                );
                              })}
                              <td>
                                {isEditing ? (
                                  <div style={{ display: 'flex', gap: 6 }}>
                                    <button
                                      type="button"
                                      className="btn btn-approve"
                                      onClick={() => handleSaveRowRates(w)}
                                      disabled={savingRates}
                                    >
                                      Save
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn-secondary btn-sm"
                                      onClick={() => setEditingRateWorkerId(null)}
                                      disabled={savingRates}
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => handleStartEditWorkerRate(w)}
                                  >
                                    Edit
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <Pagination
                    page={workersPage}
                    total={workersTotal}
                    onPageChange={setWorkersPage}
                  />
                  </>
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
          className={`mobile-nav-btn ${tab === 'clients' ? 'active' : ''}`}
          onClick={() => setTab('clients')}
        >
          <Briefcase size={18} />
          Clients
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${tab === 'approvals' ? 'active' : ''}`}
          onClick={() => setTab('approvals')}
        >
          <CheckSquare size={18} />
          Approvals
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${tab === 'workers' ? 'active' : ''}`}
          onClick={() => setTab('workers')}
        >
          <Users size={18} />
          Workers
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${tab === 'ledger' ? 'active' : ''}`}
          onClick={() => setTab('ledger')}
        >
          <Receipt size={18} />
          Ledger
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${tab === 'commission' ? 'active' : ''}`}
          onClick={() => setTab('commission')}
        >
          <Percent size={18} />
          Rates
        </button>
      </nav>

      {selectedSub && (
        <div
          className="modal-backdrop"
          onClick={() => {
            if (!reviewing) {
              setSelectedSub(null);
              setConfirmAction(null);
            }
          }}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 4 }}>{selectedSub.client_name}</div>
                <StatusBadge status={selectedSub.status} />
              </div>
              <button
                type="button"
                className="month-btn"
                onClick={() => {
                  setSelectedSub(null);
                  setConfirmAction(null);
                }}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <div className="detail-grid">
              <div>
                <div className="detail-label">Phone</div>
                <div className="detail-val">{selectedSub.phone}</div>
              </div>
              <div>
                <div className="detail-label">Email</div>
                <div className="detail-val">{selectedSub.email}</div>
              </div>
              <div>
                <div className="detail-label">Product Type</div>
                <div className="detail-val">{PRODUCT_LABELS[selectedSub.product_type]}</div>
              </div>
              <div>
                <div className="detail-label">Amount</div>
                <div className="detail-val tabular">{formatINR(selectedSub.investment_amount)}</div>
              </div>
              <div>
                <div className="detail-label">Worker</div>
                <div className="detail-val">
                  {selectedSub.worker?.full_name || '—'} ({selectedSub.worker?.user_id || '—'})
                </div>
              </div>
              {selectedSub.status === 'approved' && (
                <div>
                  <div className="detail-label">Commission</div>
                  <div className="detail-val tabular" style={{ color: 'var(--accent)' }}>
                    {formatINR(selectedSub.calculated_commission)}
                  </div>
                </div>
              )}
            </div>

            <div>
              <div className="detail-label">Address</div>
              <div className="detail-val">{selectedSub.address}</div>
            </div>

            <div>
              <div className="detail-label" style={{ marginBottom: 6 }}>
                Documents
              </div>
              <div className="doc-list">
                <span className={`badge ${selectedSub.has_bank_details ? 'badge-approved' : 'badge-neutral'}`}>
                  Bank: {selectedSub.has_bank_details ? 'Yes' : 'No'}
                </span>
                <span className={`badge ${selectedSub.has_pan_card ? 'badge-approved' : 'badge-neutral'}`}>
                  PAN: {selectedSub.has_pan_card ? 'Yes' : 'No'}
                </span>
                <span className={`badge ${selectedSub.has_voter_card ? 'badge-approved' : 'badge-neutral'}`}>
                  Voter: {selectedSub.has_voter_card ? 'Yes' : 'No'}
                </span>
                <span className={`badge ${selectedSub.has_aadhar_card ? 'badge-approved' : 'badge-neutral'}`}>
                  Aadhar: {selectedSub.has_aadhar_card ? 'Yes' : 'No'}
                </span>
              </div>
            </div>

            {selectedSub.admin_note && (
              <div>
                <div className="detail-label">Admin Note</div>
                <div className="detail-val">{selectedSub.admin_note}</div>
              </div>
            )}

            {selectedSub.status === 'pending' && confirmAction && (
              <div className="confirm-box">
                <div style={{ fontSize: 14, fontWeight: 500 }}>
                  {confirmAction === 'approve'
                    ? 'Are you sure you want to approve this client?'
                    : 'Are you sure you want to reject this client?'}
                </div>
                {confirmAction === 'reject' && (
                  <input
                    className="input"
                    type="text"
                    placeholder="Reason (optional)"
                    value={adminNote}
                    onChange={(e) => setAdminNote(e.target.value)}
                  />
                )}
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setConfirmAction(null)}
                    disabled={reviewing}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className={confirmAction === 'approve' ? 'btn btn-approve' : 'btn btn-reject'}
                    onClick={() => handleReview(selectedSub.id, confirmAction, adminNote)}
                    disabled={reviewing}
                  >
                    {reviewing
                      ? 'Processing...'
                      : confirmAction === 'approve'
                      ? 'Yes, Approve'
                      : 'Yes, Reject'}
                  </button>
                </div>
              </div>
            )}

            {selectedSub.status === 'pending' && !confirmAction && (
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-reject"
                  onClick={() => setConfirmAction('reject')}
                >
                  Reject
                </button>
                <button
                  type="button"
                  className="btn btn-approve"
                  onClick={() => setConfirmAction('approve')}
                >
                  Approve
                </button>
              </div>
            )}
          </div>
        </div>
      )}
      {detailWorker && (
        <div
          className="modal-backdrop"
          onClick={() => setDetailWorker(null)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 4 }}>
                  {detailWorker.full_name}
                </div>
                <span className={`badge ${detailWorker.is_active ? 'badge-approved' : 'badge-rejected'}`}>
                  {detailWorker.is_active ? 'Active' : 'Inactive'}
                </span>
              </div>
              <button
                type="button"
                className="month-btn"
                onClick={() => setDetailWorker(null)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <div className="detail-grid">
              <div>
                <div className="detail-label">User ID</div>
                <div className="detail-val">{detailWorker.user_id}</div>
              </div>
              <div>
                <div className="detail-label">Phone</div>
                <div className="detail-val">{detailWorker.phone || '—'}</div>
              </div>
              <div>
                <div className="detail-label">Password</div>
                <div className="detail-val" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span>
                    {detailWorker.plain_password
                      ? showWorkerPassword
                        ? detailWorker.plain_password
                        : '••••••••'
                      : 'Not stored'}
                  </span>
                  {detailWorker.plain_password && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      style={{ padding: '4px 8px' }}
                      onClick={() => setShowWorkerPassword((prev) => !prev)}
                      aria-label={showWorkerPassword ? 'Hide password' : 'Show password'}
                    >
                      {showWorkerPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  )}
                </div>
              </div>
              <div>
                <div className="detail-label">Created</div>
                <div className="detail-val">
                  {new Date(detailWorker.created_at).toLocaleDateString()}
                </div>
              </div>
              <div>
                <div className="detail-label">Bank Account</div>
                <div className="detail-val tabular">{detailWorker.bank_account_number || '—'}</div>
              </div>
              <div>
                <div className="detail-label">IFSC Code</div>
                <div className="detail-val">{detailWorker.ifsc_code || '—'}</div>
              </div>
              <div>
                <div className="detail-label">Branch Name</div>
                <div className="detail-val">{detailWorker.branch_name || '—'}</div>
              </div>
            </div>

            <form
              onSubmit={handleResetWorkerPassword}
              className="form-stack"
              style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}
            >
              <div className="detail-label">Reset Password</div>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="input"
                  type="text"
                  placeholder="Enter new password (min 4 chars)"
                  value={resetPasswordInput}
                  onChange={(e) => setResetPasswordInput(e.target.value)}
                  required
                  minLength={4}
                />
                <button type="submit" className="btn btn-primary" style={{ whiteSpace: 'nowrap' }}>
                  Update
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {shareWorker && (
        <div className="modal-backdrop" onClick={() => setShareWorker(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <div style={{ fontSize: 16, fontWeight: 600 }}>
                  Share Credentials — {shareWorker.full_name}
                </div>
              </div>
              <button
                type="button"
                className="month-btn"
                onClick={() => setShareWorker(null)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <textarea
              className="textarea"
              readOnly
              rows={5}
              value={getShareableCredentialText(shareWorker)}
              onClick={(e) => (e.target as HTMLTextAreaElement).select()}
            />

            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setShareWorker(null)}
              >
                Close
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleCopyShareText}
              >
                {shareCopied ? 'Copied!' : 'Copy Text'}
              </button>
            </div>
          </div>
        </div>
      )}

      {editWorker && (
        <div className="modal-backdrop" onClick={() => setEditWorker(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div style={{ fontSize: 16, fontWeight: 600 }}>
                Edit Worker — {editWorker.full_name}
              </div>
              <button
                type="button"
                className="month-btn"
                onClick={() => setEditWorker(null)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveEditWorker} className="form-stack">
              <div className="form-grid">
                <div className="field">
                  <label className="field-label">Full Name *</label>
                  <input
                    className="input"
                    type="text"
                    value={editWorkerForm.full_name}
                    onChange={(e) => setEditWorkerForm((p) => ({ ...p, full_name: e.target.value }))}
                    required
                  />
                </div>
                <div className="field">
                  <label className="field-label">Phone *</label>
                  <input
                    className="input"
                    type="tel"
                    value={editWorkerForm.phone}
                    onChange={(e) => setEditWorkerForm((p) => ({ ...p, phone: e.target.value }))}
                    required
                  />
                </div>
                <div className="field">
                  <label className="field-label">User ID *</label>
                  <input
                    className="input"
                    type="text"
                    value={editWorkerForm.user_id}
                    onChange={(e) => setEditWorkerForm((p) => ({ ...p, user_id: e.target.value }))}
                    required
                  />
                </div>
                <div className="field">
                  <label className="field-label">New Password (optional)</label>
                  <input
                    className="input"
                    type="text"
                    placeholder="Leave blank to keep current"
                    value={editWorkerForm.password}
                    onChange={(e) => setEditWorkerForm((p) => ({ ...p, password: e.target.value }))}
                  />
                </div>
                <div className="field">
                  <label className="field-label">Bank Account Number</label>
                  <input
                    className="input tabular"
                    type="text"
                    value={editWorkerForm.bank_account_number}
                    onChange={(e) =>
                      setEditWorkerForm((p) => ({ ...p, bank_account_number: e.target.value }))
                    }
                  />
                </div>
                <div className="field">
                  <label className="field-label">IFSC Code</label>
                  <input
                    className="input"
                    type="text"
                    value={editWorkerForm.ifsc_code}
                    onChange={(e) => setEditWorkerForm((p) => ({ ...p, ifsc_code: e.target.value }))}
                  />
                </div>
              </div>
              <div className="field">
                <label className="field-label">Branch Name</label>
                <input
                  className="input"
                  type="text"
                  value={editWorkerForm.branch_name}
                  onChange={(e) => setEditWorkerForm((p) => ({ ...p, branch_name: e.target.value }))}
                />
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setEditWorker(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(pendingConfirm)}
        message={pendingConfirm?.message || ''}
        confirmLabel={pendingConfirm?.confirmLabel || 'Confirm'}
        confirmVariant={pendingConfirm?.variant || 'primary'}
        loading={confirmBusy}
        onCancel={() => setPendingConfirm(null)}
        onConfirm={async () => {
          if (!pendingConfirm) return;
          setConfirmBusy(true);
          try {
            await pendingConfirm.onConfirm();
          } finally {
            setConfirmBusy(false);
            setPendingConfirm(null);
          }
        }}
      />
    </div>
  );
}
