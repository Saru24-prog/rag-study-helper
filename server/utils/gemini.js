const { GoogleGenerativeAI } = require('@google/generative-ai');

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const embedModel = () => genAI.getGenerativeModel({ model: process.env.EMBED_MODEL });
const chatModel = () => genAI.getGenerativeModel({ model: process.env.CHAT_MODEL });

// ---------- Language (feature 3) ----------
const LANGS = { en: 'English', ta: 'Tamil (தமிழ்)', si: 'Sinhala (සිංහල)' };
function langRule(lang) {
  const name = LANGS[lang] || 'English';
  return `Write your whole answer in ${name}. Keep technical terms (e.g. SQL, primary key, normalization) in English in brackets when it helps understanding.
Use plain text only: no markdown symbols like ** or #. Use simple numbering (1. 2. 3.) and new lines.`;
}

async function generate(prompt) {
  const result = await chatModel().generateContent(prompt);
  return result.response.text();
}

// ---------- Embeddings ----------
async function embedMany(texts) {
  const all = [];
  for (let i = 0; i < texts.length; i += 50) {
    const batch = texts.slice(i, i + 50);
    const res = await embedModel().batchEmbedContents({
      requests: batch.map(t => ({ content: { role: 'user', parts: [{ text: t }] } })),
    });
    all.push(...res.embeddings.map(e => e.values));
  }
  return all;
}

async function embedOne(text) {
  const res = await embedModel().embedContent(text);
  return res.embedding.values;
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

// ---------- Summary (feature 2) ----------
async function summarise(docText, lang) {
  return generate(`You are a helpful study assistant.
Summarise these lecture notes in exactly 10 clear, short points a student can revise before an exam.
Add the page number at the end of each point, like (page 4).
${langRule(lang)}

LECTURE NOTES:
${docText}`);
}

// ---------- Exam questions (feature 1) ----------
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

//talks to Gemini