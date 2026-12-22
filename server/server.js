require('dotenv').config();
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const rateLimit = require('express-rate-limit');

const app = express();
app.set('trust proxy', 1); // needed on Render for correct user IPs

// Only allow your own frontend(s)
const allowed = (process.env.CLIENT_URL || 'http://localhost:5173').split(',');
app.use(cors({ origin: allowed }));
app.use(express.json({ limit: '1mb' }));

// Protect your Gemini quota
const hour = 60 * 60 * 1000;
const aiLimiter = rateLimit({ windowMs: hour, limit: 30, message: { message: 'Too many requests. Try again in an hour.' } });
const uploadLimiter = rateLimit({ windowMs: hour, limit: 5, message: { message: 'Upload limit reached (5 per hour).' } });
app.use(['/api/ask', '/api/summary', '/api/questions'], aiLimiter);
app.use('/api/upload', uploadLimiter);

app.use('/api', require('./routes/docRoutes'));
app.get('/', (req, res) => res.send('RAG Study Helper API running'));

// Friendly error for files that are too big
app.use((err, req, res, next) => {
  const msg = err.code === 'LIMIT_FILE_SIZE' ? 'PDF must be under 5 MB' : err.message;
  res.status(400).json({ message: msg });
});

mongoose.connect(process.env.MONGO_URI)
  .then(() => {
    console.log('MongoDB connected');
    const port = process.env.PORT || 5000;
    app.listen(port, () => console.log(`Server on port ${port}`));
  })
  .catch(err => console.error('DB error:', err.message));