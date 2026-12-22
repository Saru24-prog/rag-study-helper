# 📚 Study Helper: AI Lecture Notes Assistant (RAG)

Ask questions about your lecture PDFs and get answers **from your own notes**, with page numbers.
Generate exam questions and summaries in **English, தமிழ் or සිංහල**.

Built with **MERN + Google Gemini** using **Retrieval-Augmented Generation (RAG)**.

## ✨ Features
- 📄 Upload lecture PDFs
- 💬 Ask questions → answers grounded in your notes, with page citations
- 🎯 Generate 10 exam questions with model answers
- 📝 One-click 10-point lecture summary
- 🌐 Answers in English, Tamil or Sinhala
- 📖 Click a source to open the PDF at that exact page
- 🛡️ Anti-hallucination: says "not found" instead of guessing

## 🧠 How RAG works here
1. **Extract** text from each PDF page (pdf-parse)
2. **Chunk** text into 1000-character pieces with 200 overlap
3. **Embed** each chunk with `gemini-embedding-001`
4. **Store** chunks + embeddings in MongoDB
5. **Retrieve** the top 4 chunks using cosine similarity to the question
6. **Augment** the prompt with those chunks
7. **Generate** the answer with Gemini, citing page numbers

## 🛠️ Tech Stack
| Layer | Tech |
|---|---|
| Frontend | React (Vite), Axios |
| Backend | Node.js, Express, Multer, pdf-parse |
| Database | MongoDB Atlas (Mongoose) |
| AI | Google Gemini API (embeddings + generation) |

## 🚀 Run locally
### Backend
```bash
cd server
npm install
cp .env.example .env   # then add your own keys
npm run dev
```
### Frontend
```bash
cd client
npm install
npm run dev
```
Open http://localhost:5173

## 📡 API
| Method | Route | Description |
|---|---|---|
| POST | `/api/upload` | Upload a PDF (form-data field `file`) |
| POST | `/api/ask` | `{ docId, question, language }` |
| POST | `/api/summary` | `{ docId, language }` |
| POST | `/api/questions` | `{ docId, language }` |
| GET | `/api/docs` | List uploaded documents |

## 🔮 Future improvements
- MongoDB Atlas Vector Search
- Chat history and login (JWT)
- OCR for scanned PDFs
- Streaming answers and online deployment

## 👤 Author
**Sarangan Kanapathy**, Final-year BSc (Hons) IT, SLIIT
[LinkedIn](https://linkedin.com/in/sarangan-kanapathy24) · [GitHub](https://github.com/Saru24-prog) · [Portfolio](https://saru24-prog.github.io)