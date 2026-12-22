require('dotenv').config();
const express = require('express');
const path = require('path');
const cors = require('cors');
const mongoose = require('mongoose');

const app = express();
app.use(cors());
app.use(express.json());
app.use('/files', express.static(path.join(__dirname, 'uploads')));

app.use('/api', require('./routes/docRoutes'));
app.get('/', (req, res) => res.send('RAG Study Helper API running'));

mongoose.connect(process.env.MONGO_URI)
  .then(() => {
    console.log('MongoDB connected');
    app.listen(process.env.PORT || 5000, () => console.log(`Server on port ${process.env.PORT || 5000}`));
  })
  .catch(err => console.error('DB error:', err.message));