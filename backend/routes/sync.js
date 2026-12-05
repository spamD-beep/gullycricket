const express = require('express');
const TeamData = require('../models/TeamData');
const User = require('../models/User');
const { authMiddleware } = require('../middleware/auth');

const router = express.Router();

// GET /api/sync/data — Admin & their Players both fetch the exact same team/match data + live canScore permission
router.get('/data', authMiddleware, async (req, res) => {
  try {
    let data = await TeamData.findOne({ adminId: req.user.adminId });
    if (!data) {
      data = await TeamData.create({ adminId: req.user.adminId });
    }
    let canScore = true;
    if (req.user.role !== 'admin') {
      const userDoc = await User.findById(req.user.userId).select('canScore');
      canScore = Boolean(userDoc && userDoc.canScore);
    }
    res.json({
      myTeam: data.myTeam,
      activeMatch: data.activeMatch,
      undoHistory: data.undoHistory,
      matchHistory: data.matchHistory || [],
      canScore,
      updatedAt: data.updatedAt
    });
  } catch (err) {
    res.status(500).json({ error: 'Server error loading data' });
  }
});

// PUT /api/sync/data — Admin pushes full sync; Scorer-permitted Player can push ONLY match creation/live scoring
router.put('/data', authMiddleware, async (req, res) => {
  try {
    const isAdmin = req.user.role === 'admin';
    if (!isAdmin) {
      const userDoc = await User.findById(req.user.userId).select('canScore');
      if (!userDoc || !userDoc.canScore) {
        return res.status(403).json({ error: 'Admin scorer access required' });
      }
    }

    const { myTeam, activeMatch, undoHistory, matchHistory } = req.body;
    const cleanUndo = Array.isArray(undoHistory) ? undoHistory.slice(-40) : [];

    if (isAdmin) {
      const updated = await TeamData.findOneAndUpdate(
        { adminId: req.user.adminId },
        {
          myTeam: myTeam || { teamName: '', players: [] },
          activeMatch: activeMatch ?? null,
          undoHistory: cleanUndo,
          matchHistory: Array.isArray(matchHistory) ? matchHistory.slice(0, 100) : []
        },
        { new: true, upsert: true }
      );
      return res.json({ ok: true, updatedAt: updated.updatedAt });
    }

    // Scorer Player: keep existing myTeam & existing matchHistory intact; only update match/undo and append new completed matches
    let existing = await TeamData.findOne({ adminId: req.user.adminId });
    if (!existing) {
      existing = await TeamData.create({ adminId: req.user.adminId });
    }
    const existingHist = Array.isArray(existing.matchHistory) ? existing.matchHistory : [];
    const existingIds = new Set(existingHist.map(m => m && m.id).filter(Boolean));
    const newlyArchived = Array.isArray(matchHistory)
      ? matchHistory.filter(m => m && m.id && !existingIds.has(m.id))
      : [];
    const mergedHistory = [...newlyArchived, ...existingHist].slice(0, 100);

    const updated = await TeamData.findOneAndUpdate(
      { adminId: req.user.adminId },
      {
        myTeam: existing.myTeam || { teamName: '', players: [] },
        activeMatch: activeMatch ?? null,
        undoHistory: cleanUndo,
        matchHistory: mergedHistory
      },
      { new: true }
    );
    res.json({ ok: true, updatedAt: updated.updatedAt });
  } catch (err) {
    res.status(500).json({ error: 'Server error syncing data' });
  }
});

module.exports = router;
