require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const path = require('path');

const authRoutes = require('./routes/auth');
const syncRoutes = require('./routes/sync');

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json({ limit: '5mb' }));

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', service: 'PitchPulse Live Backend' });
});

app.use('/api/auth', authRoutes);
app.use('/api/sync', syncRoutes);

// Serve frontend static files (index.html, manifest.json, sw.js, icon.svg) for single-link hosting
app.use(express.static(path.join(__dirname, '..')));
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'index.html'));
});

let _dbPromise = null;
async function connectDB() {
  if (mongoose.connection.readyState === 1) return;
  if (!_dbPromise) {
    _dbPromise = mongoose
      .connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/gullycricket')
      .catch((err) => {
        _dbPromise = null;
        throw err;
      });
  }
  await _dbPromise;
}

if (require.main === module) {
  connectDB()
    .then(() => {
      console.log('MongoDB connected');
      app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
    })
    .catch((err) => {
      console.error('MongoDB connection error:', err.message);
      process.exit(1);
    });
}

module.exports = { app, connectDB };
