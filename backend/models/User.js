const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['admin', 'player'], default: 'admin' },
    // Admin can grant/revoke live match creation & scoring permission for a player without allowing roster edits
    canScore: { type: Boolean, default: false },
    // For players, points to the Admin who created their account so they share the same data
    adminId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
  },
  { timestamps: true }
);

module.exports = mongoose.model('User', userSchema);
