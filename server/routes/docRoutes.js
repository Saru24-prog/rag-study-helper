const express = require('express');
const multer = require('multer');
const crypto = require('crypto');
const mongoose = require('mongoose');
const pdfParse = require('pdf-parse/lib/pdf-parse.js');
const Chunk = require('../models/Chunk');
const { chunkText } = require('../utils/chunker');
const { embedMany, embedOne, generateAnswer, summarise, examQuestions } = require('../utils/gemini');

const router = express.Router();

// Keep the file in memory (no disk) - max 5 MB, PDF only
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(null, file.mimetype === 'application/pdf'),
});

// GridFS = store files inside MongoDB
const bucket = () => new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: 'pdfs' });

// Each browser sends its own random ID
const owner = (req) => (req.get('x-client-id') || 'anonymous').slice(0, 64);

function savePdf(docId, buffer, ownerId, name) {
  return new Promise((resolve, reject) => {
    const stream = bucket().openUploadStream(`${docId}.pdf`, { metadata: { docId, ownerId, name } });
    stream.on('finish', resolve);
    stream.on('error', reject);
    stream.end(buffer);
  });
}

function cosine(a, b) {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] ** 2; nb += b[i] ** 2; }
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

async function getDocText(docId, ownerId, maxChars = 60000) {
  const chunks = await Chunk.find({ docId, ownerId }).sort({ page: 1, _id: 1 }).select('page text').lean();
  if (!chunks.length) return null;
  let out = '';
  for (const c of chunks) {
    const line = `[Page ${c.page}] ${c.text}\n`;
    if (out.length + line.length > maxChars) break;
    out += line;
  }
  return out;
}

// ---------- Upload ----------
router.post('/upload', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ message: 'Please upload a PDF file (max 5 MB)' });

    const ownerId = owner(req);
    const docId = crypto.randomUUID();
    const pages = [];
    await pdfParse(req.file.buffer, {
      pagerender: async (pageData) => {
        const content = await pageData.getTextContent();
        const text = content.items.map(i => i.str).join(' ');
        pages.push(text);
        return text;
      },
    });

    const pieces = [];
    pages.forEach((text, idx) => chunkText(text).forEach(t => pieces.push({ page: idx + 1, text: t })));
    if (!pieces.length) return res.status(400).json({ message: 'No text found (scanned PDF?)' });

    const embeddings = await embedMany(pieces.map(p => p.text));
    await Chunk.insertMany(pieces.map((p, i) => ({
      docId, ownerId, docName: req.file.originalname, page: p.page, text: p.text, embedding: embeddings[i],
    })));
    await savePdf(docId, req.file.buffer, ownerId, req.file.originalname);

    res.json({ docId, docName: req.file.originalname, pages: pages.length, chunks: pieces.length });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Upload failed', error: err.message });
  }
});

// ---------- Ask (RAG) ----------
router.post('/ask', async (req, res) => {
  try {
    const { docId, question, language = 'en' } = req.body;
    if (!docId || !question) return res.status(400).json({ message: 'docId and question required' });
    if (question.length > 500) return res.status(400).json({ message: 'Question too long (max 500 characters)' });

    const chunks = await Chunk.find({ docId, ownerId: owner(req) }).lean();
    if (!chunks.length) return res.status(404).json({ message: 'Document not found' });

    const qEmbedding = await embedOne(question);
    const top = chunks
      .map(c => ({ ...c, score: cosine(qEmbedding, c.embedding) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 4);

    const answer = await generateAnswer(question, top, language);
    res.json({
      answer,
      sources: top.map(c => ({ page: c.page, score: c.score.toFixed(3), preview: c.text.slice(0, 150) })),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Ask failed', error: err.message });
  }
});

// ---------- Summary ----------
router.post('/summary', async (req, res) => {
  try {
    const { docId, language = 'en' } = req.body;
    const text = await getDocText(docId, owner(req));
    if (!text) return res.status(404).json({ message: 'Document not found' });
    res.json({ answer: await summarise(text, language) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Summary failed', error: err.message });
  }
});

// ---------- Exam questions ----------
router.post('/questions', async (req, res) => {
  try {
    const { docId, language = 'en' } = req.body;
    const text = await getDocText(docId, owner(req));
    if (!text) return res.status(404).json({ message: 'Document not found' });
    res.json({ answer: await examQuestions(text, language) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Questions failed', error: err.message });
  }
});

// ---------- My documents ----------
router.get('/docs', async (req, res) => {
  const docs = await Chunk.aggregate([
    { $match: { ownerId: owner(req) } },
    { $group: { _id: '$docId', docName: { $first: '$docName' }, chunks: { $sum: 1 } } },
  ]);
  res.json(docs.map(d => ({ docId: d._id, docName: d.docName, chunks: d.chunks })));
});

// ---------- Serve a PDF for the viewer ----------
router.get('/files/:docId', async (req, res) => {
  try {
    const files = await bucket().find({ filename: `${req.params.docId}.pdf` }).toArray();
    if (!files.length) return res.status(404).send('PDF not found');
    res.set('Content-Type', 'application/pdf');
    res.set('Content-Disposition', 'inline');
    bucket().openDownloadStream(files[0]._id).pipe(res);
  } catch (err) {
    res.status(500).send('Could not load PDF');
  }
});

module.exports = router;

//upload, ask, list