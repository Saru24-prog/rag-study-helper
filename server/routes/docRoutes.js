const express = require('express');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const pdfParse = require('pdf-parse/lib/pdf-parse.js');
const Chunk = require('../models/Chunk');
const { chunkText } = require('../utils/chunker');
const { embedMany, embedOne, generateAnswer, summarise, examQuestions } = require('../utils/gemini');

const router = express.Router();
const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR);
const upload = multer({ dest: UPLOAD_DIR, limits: { fileSize: 10 * 1024 * 1024 } });

function cosine(a, b) {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] ** 2; nb += b[i] ** 2; }
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

// Whole document text in page order (for summary + exam questions)
async function getDocText(docId, maxChars = 60000) {
  const chunks = await Chunk.find({ docId }).sort({ page: 1, _id: 1 }).select('page text').lean();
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
    if (!req.file) return res.status(400).json({ message: 'No PDF uploaded' });

    const docId = crypto.randomUUID();
    const buffer = fs.readFileSync(req.file.path);
    const pages = [];
    await pdfParse(buffer, {
      pagerender: async (pageData) => {
        const content = await pageData.getTextContent();
        const text = content.items.map(i => i.str).join(' ');
        pages.push(text);
        return text;
      },
    });

    // Keep the PDF so the viewer can show it (feature 4)
    fs.renameSync(req.file.path, path.join(UPLOAD_DIR, `${docId}.pdf`));

    const pieces = [];
    pages.forEach((text, idx) => chunkText(text).forEach(t => pieces.push({ page: idx + 1, text: t })));
    if (!pieces.length) return res.status(400).json({ message: 'No text found (scanned PDF?)' });

    const embeddings = await embedMany(pieces.map(p => p.text));
    await Chunk.insertMany(pieces.map((p, i) => ({
      docId, docName: req.file.originalname, page: p.page, text: p.text, embedding: embeddings[i],
    })));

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

    const qEmbedding = await embedOne(question);
    const chunks = await Chunk.find({ docId }).lean();
    if (!chunks.length) return res.status(404).json({ message: 'Document not found' });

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

// ---------- Summary (feature 2) ----------
router.post('/summary', async (req, res) => {
  try {
    const { docId, language = 'en' } = req.body;
    const text = await getDocText(docId);
    if (!text) return res.status(404).json({ message: 'Document not found' });
    res.json({ answer: await summarise(text, language) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Summary failed', error: err.message });
  }
});

// ---------- Exam questions (feature 1) ----------
router.post('/questions', async (req, res) => {
  try {
    const { docId, language = 'en' } = req.body;
    const text = await getDocText(docId);
    if (!text) return res.status(404).json({ message: 'Document not found' });
    res.json({ answer: await examQuestions(text, language) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Questions failed', error: err.message });
  }
});

// ---------- List documents ----------
router.get('/docs', async (req, res) => {
  const docs = await Chunk.aggregate([
    { $group: { _id: '$docId', docName: { $first: '$docName' }, chunks: { $sum: 1 } } },
  ]);
  res.json(docs.map(d => ({ docId: d._id, docName: d.docName, chunks: d.chunks })));
});

module.exports = router;

//upload, ask, list