const { GoogleGenerativeAI } = require('@google/generative-ai');

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const embedModel = () => genAI.getGenerativeModel({ model: process.env.EMBED_MODEL });
const chatModel = () => genAI.getGenerativeModel({ model: process.env.CHAT_MODEL });

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// ---------- Retry helper (handles 429 rate limit + 503 busy) ----------
function retryDelayMs(err, fallback) {
  const m = String(err.message).match(/retry in ([\d.]+)s/i);
  return m ? Math.ceil(parseFloat(m[1]) * 1000) + 1000 : fallback;
}
const isRetryable = (err) => /\b(429|500|503)\b/.test(String(err.message));

async function withRetry(fn, label) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (attempt === 4 || !isRetryable(err)) throw err;
      const wait = retryDelayMs(err, 5000 * attempt);
      console.log(`${label}: retry ${attempt} in ${Math.round(wait / 1000)}s`);
      await sleep(wait);
    }
  }
}

// ---------- Language ----------
const LANGS = { en: 'English', ta: 'Tamil (தமிழ்)', si: 'Sinhala (සිංහල)' };
function langRule(lang) {
  const name = LANGS[lang] || 'English';
  return `Write your whole answer in ${name}. Keep technical terms (e.g. SQL, primary key, normalization) in English in brackets when it helps understanding.
Use plain text only: no markdown symbols like ** or #. Use simple numbering (1. 2. 3.) and new lines.`;
}

async function generate(prompt) {
  return withRetry(async () => {
    const result = await chatModel().generateContent(prompt);
    return result.response.text();
  }, 'generate');
}

// ---------- Embeddings (free tier: 100 per minute) ----------
async function embedMany(texts) {
  const all = [];
  const BATCH = 20;
  const PER_MINUTE = 80;
  let usedThisMinute = 0;
  let windowStart = Date.now();

  for (let i = 0; i < texts.length; i += BATCH) {
    const batch = texts.slice(i, i + BATCH);

    if (usedThisMinute + batch.length > PER_MINUTE) {
      const waitMs = 61000 - (Date.now() - windowStart);
      if (waitMs > 0) {
        console.log(`embedMany: waiting ${Math.ceil(waitMs / 1000)}s for rate limit`);
        await sleep(waitMs);
      }
      usedThisMinute = 0;
      windowStart = Date.now();
    }

    const res = await withRetry(() => embedModel().batchEmbedContents({
      requests: batch.map(t => ({ content: { role: 'user', parts: [{ text: t }] } })),
    }), 'embedMany');

    all.push(...res.embeddings.map(e => e.values));
    usedThisMinute += batch.length;
  }
  return all;
}

async function embedOne(text) {
  return withRetry(async () => {
    const res = await embedModel().embedContent(text);
    return res.embedding.values;
  }, 'embedOne');
}

// ---------- Q&A (RAG) ----------
async function generateAnswer(question, contextChunks, lang) {
  const context = contextChunks
    .map((c, i) => `[Source ${i + 1} - page ${c.page}]\n${c.text}`)
    .join('\n\n');

  return generate(`You are a helpful study assistant for a university student.
Answer the question using ONLY the lecture notes below.
If the answer is not in the notes, say you couldn't find it in the notes.
Mention the page numbers you used, like (page 12).
${langRule(lang)}

LECTURE NOTES:
${context}

QUESTION: ${question}`);
}

// ---------- Summary ----------
async function summarise(docText, lang) {
  return generate(`You are a helpful study assistant.
Summarise these lecture notes in exactly 10 clear, short points a student can revise before an exam.
Add the page number at the end of each point, like (page 4).
${langRule(lang)}

LECTURE NOTES:
${docText}`);
}

// ---------- Exam questions ----------
async function examQuestions(docText, lang) {
  return generate(`You are a university lecturer preparing an exam.
Using ONLY these lecture notes, write 10 exam questions with model answers.
Mix: 4 short definition questions, 4 explain/compare questions, 2 scenario/application questions.
Format each like:
Q1. question
Answer: model answer (page X)

${langRule(lang)}

LECTURE NOTES:
${docText}`);
}

module.exports = { embedMany, embedOne, generateAnswer, summarise, examQuestions };