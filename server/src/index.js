import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';
import { supabase, isSupabaseConfigured } from './lib/supabase.js';
import authRoutes from './routes/auth.js';
import adminRoutes from './routes/admin.js';
import workerRoutes from './routes/worker.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors());
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    supabase_configured: isSupabaseConfigured,
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/worker', workerRoutes);

async function ensureAdminSeeded() {
  if (!isSupabaseConfigured) {
    console.warn('[server] Supabase credentials not set in .env. Database routes will return 503 until configured.');
    return;
  }

  const adminUserId = process.env.ADMIN_USER_ID || 'admin';
  const adminPassword = process.env.ADMIN_PASSWORD || 'admin123';
  const adminName = process.env.ADMIN_NAME || 'Owner';

  try {
    const { data: existingAdmin, error } = await supabase
      .from('users')
      .select('id')
      .eq('role', 'admin')
      .limit(1)
      .maybeSingle();

    if (error) {
      console.warn('[server] Could not verify admin user (ensure supabase/schema.sql has been run):', error.message);
      return;
    }

    if (!existingAdmin) {
      const passwordHash = await bcrypt.hash(adminPassword, 10);
      const { error: insertErr } = await supabase.from('users').insert({
        user_id: adminUserId,
        password_hash: passwordHash,
        full_name: adminName,
        role: 'admin',
        is_active: true,
      });
      if (insertErr) {
        console.warn('[server] Failed to seed admin user:', insertErr.message);
      } else {
        console.log(`[server] Seeded default admin account (${adminUserId})`);
      }
    }

    const { data: existingWorker } = await supabase
      .from('users')
      .select('id')
      .eq('role', 'worker')
      .limit(1)
      .maybeSingle();

    if (!existingWorker) {
      const workerHash = await bcrypt.hash('worker123', 10);
      const { error: workerErr } = await supabase.from('users').insert({
        user_id: 'worker1',
        password_hash: workerHash,
        plain_password: 'worker123',
        full_name: 'Test Worker',
        phone: '9876543210',
        role: 'worker',
        is_active: true,
      });
      if (!workerErr) {
        console.log('[server] Seeded default test worker account (worker1)');
      }
    }
  } catch (err) {
    console.warn('[server] Startup seed error:', err.message);
  }
}

if (!process.env.VERCEL) {
  app.listen(PORT, async () => {
    console.log(`[server] Running on http://localhost:${PORT}`);
    await ensureAdminSeeded();
  });
}

export default app;
