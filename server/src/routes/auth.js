import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { supabase, isSupabaseConfigured } from '../lib/supabase.js';
import { requireAuth, signToken } from '../middleware/auth.js';

const router = Router();

router.post('/login', async (req, res) => {
  if (!isSupabaseConfigured) {
    return res.status(503).json({ error: 'Supabase is not configured on the server' });
  }

  const { user_id, password, expected_role } = req.body || {};
  if (!user_id || !password) {
    return res.status(400).json({ error: 'User ID and password are required' });
  }

  const cleanUserId = String(user_id).trim();
  const { data: user, error } = await supabase
    .from('users')
    .select('id, user_id, password_hash, full_name, phone, role, is_active')
    .eq('user_id', cleanUserId)
    .maybeSingle();

  if (error) {
    return res.status(500).json({ error: 'Database query failed' });
  }

  if (!user) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }

  if (expected_role && user.role !== expected_role) {
    return res.status(403).json({ error: `Please sign in via the ${user.role} portal` });
  }

  if (!user.is_active) {
    return res.status(403).json({ error: 'Account is deactivated. Contact admin.' });
  }

  const valid = await bcrypt.compare(String(password), user.password_hash);
  if (!valid) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }

  const token = signToken(user);
  return res.json({
    token,
    user: {
      id: user.id,
      user_id: user.user_id,
      full_name: user.full_name,
      phone: user.phone,
      role: user.role,
    },
  });
});

router.get('/me', requireAuth, async (req, res) => {
  if (!isSupabaseConfigured) {
    return res.status(503).json({ error: 'Supabase is not configured on the server' });
  }

  const { data: user, error } = await supabase
    .from('users')
    .select('id, user_id, full_name, phone, role, is_active')
    .eq('id', req.user.id)
    .maybeSingle();

  if (error || !user || !user.is_active) {
    return res.status(401).json({ error: 'Session invalid' });
  }

  return res.json({ user });
});

export default router;
