const mongoose = require('mongoose');

const teamDataSchema = new mongoose.Schema(
  {
    adminId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    myTeam: {
      teamName: { type: String, default: '' },
      players: { type: Array, default: [] }
    },
    activeMatch: { type: mongoose.Schema.Types.Mixed, default: null },
    undoHistory: { type: Array, default: [] },
    matchHistory: { type: Array, default: [] }
  },
  { timestamps: true }
);

module.exports = mongoose.model('TeamData', teamDataSchema);
