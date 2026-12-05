const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const TeamData = require('../models/TeamData');
const { authMiddleware, adminOnly } = require('../middleware/auth');

const router = express.Router();

function signToken(user) {
  const effectiveAdminId = user.role === 'admin' ? user._id : user.adminId;
  return jwt.sign(
    { userId: user._id, role: user.role, adminId: effectiveAdminId },
    process.env.JWT_SECRET,
    { expiresIn: '30d' }
  );
}

// POST /api/auth/signup-admin
router.post('/signup-admin', async (req, res) => {
  try {
    const { name, email, password } = req.body;
    if (!name || !email || !password || password.length < 6) {
      return res.status(400).json({ error: 'Name, valid email, and password (min 6 chars) are required' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      return res.status(409).json({ error: 'Account already exists with this email' });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const admin = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      passwordHash,
      role: 'admin',
      adminId: null
    });

    await TeamData.create({ adminId: admin._id });

    const token = signToken(admin);
    res.status(201).json({
      token,
      user: { id: admin._id, name: admin.name, email: admin.email, role: admin.role }
    });
  } catch (err) {
    res.status(500).json({ error: 'Server error during signup' });
  }
});

// POST /api/auth/login (Works for both Admin and Player)
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const user = await User.findOne({ email: email.trim().toLowerCase() });
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const match = await bcrypt.compare(password, user.passwordHash);
    if (!match) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const token = signToken(user);
    res.json({
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        canScore: user.role === 'admin' ? true : Boolean(user.canScore)
      }
    });
  } catch (err) {
    res.status(500).json({ error: 'Server error during login' });
  }
});

// POST /api/auth/create-player (Admin only — creates a player account linked to this Admin)
router.post('/create-player', authMiddleware, adminOnly, async (req, res) => {
  try {
    const { name, email, password, canScore } = req.body;
    if (!name || !email || !password || password.length < 6) {
      return res.status(400).json({ error: 'Name, email, and password (min 6 chars) are required' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      return res.status(409).json({ error: 'Account already exists with this email' });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const player = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      passwordHash,
      role: 'player',
      canScore: Boolean(canScore),
      adminId: req.user.userId
    });

    res.status(201).json({
      player: { id: player._id, name: player.name, email: player.email, role: player.role, canScore: player.canScore }
    });
  } catch (err) {
    res.status(500).json({ error: 'Server error creating player account' });
  }
});

// GET /api/auth/players (Admin only — list player accounts created by this Admin)
router.get('/players', authMiddleware, adminOnly, async (req, res) => {
  try {
    const players = await User.find({ adminId: req.user.userId, role: 'player' })
      .select('_id name email role canScore createdAt')
      .sort({ createdAt: -1 });
    res.json({ players });
  } catch (err) {
    res.status(500).json({ error: 'Server error fetching players' });
  }
});

// PATCH /api/auth/players/:id/scorer (Admin only — grant or revoke match create & live scoring access)
router.patch('/players/:id/scorer', authMiddleware, adminOnly, async (req, res) => {
  try {
    const { canScore } = req.body;
    const updated = await User.findOneAndUpdate(
      { _id: req.params.id, adminId: req.user.userId, role: 'player' },
      { canScore: Boolean(canScore) },
      { new: true }
    ).select('_id name email role canScore');
    if (!updated) return res.status(404).json({ error: 'Player account not found' });
    res.json({ player: updated });
  } catch (err) {
    res.status(500).json({ error: 'Server error updating scorer access' });
  }
});

// DELETE /api/auth/players/:id (Admin only — delete a player account created by this Admin)
router.delete('/players/:id', authMiddleware, adminOnly, async (req, res) => {
  try {
    const deleted = await User.findOneAndDelete({
      _id: req.params.id,
      adminId: req.user.userId,
      role: 'player'
    });
    if (!deleted) return res.status(404).json({ error: 'Player account not found' });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Server error deleting player account' });
  }
});

// PUT /api/auth/profile (Any logged-in user — update own name, email, password; stats are never editable here)
router.put('/profile', authMiddleware, async (req, res) => {
  try {
    const { name, email, password } = req.body;
    const user = await User.findById(req.user.userId);
    if (!user) return res.status(404).json({ error: 'User not found' });

    const prevName = user.name;
    if (name !== undefined) {
      if (!name.trim()) return res.status(400).json({ error: 'Name is required' });
      user.name = name.trim();
    }
    if (email !== undefined) {
      if (!email.trim() || !email.includes('@')) {
        return res.status(400).json({ error: 'Valid email is required' });
      }
      const normalized = email.trim().toLowerCase();
      const dup = await User.findOne({ email: normalized, _id: { $ne: user._id } });
      if (dup) return res.status(409).json({ error: 'Email already in use' });
      user.email = normalized;
    }
    if (password !== undefined && password !== '') {
      if (password.length < 6) {
        return res.status(400).json({ error: 'New password must be at least 6 characters' });
      }
      user.passwordHash = await bcrypt.hash(password, 12);
    }

    await user.save();

    // Keep linked squad player name in sync so My Career stats stay matched after rename
    if (user.name !== prevName && req.user.adminId) {
      const teamDoc = await TeamData.findOne({ adminId: req.user.adminId });
      if (teamDoc && teamDoc.myTeam && Array.isArray(teamDoc.myTeam.players)) {
        let changed = false;
        teamDoc.myTeam.players.forEach((p) => {
          if (p && typeof p.name === 'string' && p.name.trim().toLowerCase() === prevName.trim().toLowerCase()) {
            p.name = user.name;
            changed = true;
          }
        });
        if (changed) {
          teamDoc.markModified('myTeam');
          await teamDoc.save();
        }
      }
    }

    res.json({
      user: { id: user._id, name: user.name, email: user.email, role: user.role }
    });
  } catch (err) {
    res.status(500).json({ error: 'Server error updating profile' });
  }
});

// DELETE /api/auth/admin-account (Admin only — permanently delete Admin account, linked players, and TeamData)
router.delete('/admin-account', authMiddleware, adminOnly, async (req, res) => {
  try {
    const adminId = req.user.userId;
    await TeamData.deleteMany({ adminId });
    await User.deleteMany({ adminId, role: 'player' });
    const deleted = await User.findOneAndDelete({ _id: adminId, role: 'admin' });
    if (!deleted) return res.status(404).json({ error: 'Admin account not found' });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Server error deleting admin account' });
  }
});

module.exports = router;
