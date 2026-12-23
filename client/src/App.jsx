import Splash from './Splash';
import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import './App.css';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

// Give each browser its own ID so users only see their own PDFs
function getClientId() {
  let id = localStorage.getItem('clientId');
  if (!id) { id = crypto.randomUUID(); localStorage.setItem('clientId', id); }
  return id;
}
const api = axios.create({ baseURL: API, headers: { 'x-client-id': getClientId() } });

const LANGS = [
  { code: 'en', label: 'English' },
  { code: 'ta', label: 'தமிழ் (Tamil)' },
  { code: 'si', label: 'සිංහල (Sinhala)' },
];

export default function App() {
  const [showSplash, setShowSplash] = useState(true);
  const [docs, setDocs] = useState([]);
  const [docId, setDocId] = useState('');
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [messages, setMessages] = useState([]);
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [language, setLanguage] = useState('en');
  const [viewerPage, setViewerPage] = useState(null);   // feature 4
  const [error, setError] = useState('');
  const bottomRef = useRef(null);
  const [userName, setUserName] = useState(() => {
  try { return localStorage.getItem('userName') || ''; } catch { return ''; }
});
const [nameInput, setNameInput] = useState('');

const saveName = (e) => {
  e.preventDefault();
  const n = nameInput.trim();
  if (!n) return;
  setUserName(n);
  try { localStorage.setItem('userName', n); } catch {}
};

  const currentDoc = docs.find(d => d.docId === docId);

  const loadDocs = async () => {
    try {
      const { data } = await api.get('/docs')
      setDocs(data);
      if (!docId && data.length) setDocId(data[0].docId);
    } catch {
      setError('Cannot reach the server. Is the backend running?');
    }
  };
  useEffect(() => { loadDocs(); }, []);
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages, busy]);

  const addMsg = (msg) => setMessages(m => [...m, msg]);

  // ---------- Upload ----------
  const handleUpload = async () => {
    if (!file) return setError('Choose a PDF first');
    setError(''); setUploading(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const { data } = await api.post('/upload', form);
      await loadDocs();
      setDocId(data.docId);
      setViewerPage(null);
      setMessages([{ role: 'bot', text: `✅ "${data.docName}" is ready (${data.pages} pages). Ask a question, or use Summary / Exam questions above.` }]);
      setFile(null);
    } catch (err) {
     setError(err.response?.data?.error || err.response?.data?.message || 'Upload failed (server may be waking up – try again in 1 minute)');
    } finally {
      setUploading(false);
    }
  };

  // ---------- Ask ----------
  const handleAsk = async (e) => {
    e.preventDefault();
    if (!question.trim() || !docId) return;
    const q = question.trim();
    addMsg({ role: 'user', text: q });
    setQuestion(''); setBusy(true);
    try {
      const { data } = await api.post('/ask', { docId, question: q, language });
      addMsg({ role: 'bot', text: data.answer, sources: data.sources });
    } catch (err) {
      addMsg({ role: 'bot', text: '⚠️ ' + (err.response?.data?.error || 'Something went wrong') });
    } finally {
      setBusy(false);
    }
  };

  // ---------- Summary / Exam questions (features 1 + 2) ----------
  const runTool = async (type) => {
    if (!docId || busy) return;
    const label = type === 'summary' ? '📝 Summarise this lecture in 10 points' : '🎯 Generate 10 exam questions with answers';
    addMsg({ role: 'user', text: label });
    setBusy(true);
    try {
      const { data } = await api.post(`/${type}`, { docId, language });
      addMsg({ role: 'bot', text: data.answer });
    } catch (err) {
      addMsg({ role: 'bot', text: '⚠️ ' + (err.response?.data?.error || 'Something went wrong') });
    } finally {
      setBusy(false);
    }
  };
  if (showSplash) return <Splash onFinish={() => setShowSplash(false)} />;

  return (
    <div className={`app ${viewerPage ? 'with-viewer' : ''}`}>
      {/* ---------- Sidebar ---------- */}
      <aside className="sidebar">
        <h1>📚 Study Helper</h1>
        <p className="subtitle">Ask questions about your lecture PDFs</p>

        <div className="card">
          <h3>Upload PDF</h3>
          <input type="file" accept="application/pdf" onChange={e => setFile(e.target.files[0])} />
          <button onClick={handleUpload} disabled={uploading || !file}>
           {uploading ? 'Processing… big PDFs take 1–3 min' : 'Upload'}
          </button>
        </div>

        <div className="card">
          <h3>Answer language</h3>
          <select value={language} onChange={e => setLanguage(e.target.value)}>
            {LANGS.map(l => <option key={l.code} value={l.code}>{l.label}</option>)}
          </select>
        </div>

        <div className="card">
          <h3>My documents</h3>
          {docs.length === 0 && <p className="muted">No documents yet</p>}
          {docs.map(d => (
            <div
              key={d.docId}
              className={`doc ${d.docId === docId ? 'active' : ''}`}
              onClick={() => { setDocId(d.docId); setMessages([]); setViewerPage(null); }}
            >
              📄 {d.docName}
              <span>{d.chunks} chunks</span>
            </div>
          ))}
        </div>

        {error && <p className="error">{error}</p>}
      </aside>

      {/* ---------- Chat ---------- */}
      <main className="chat">
        {docId && (
          <div className="toolbar">
            <span className="doc-title">📄 {currentDoc?.docName}</span>
            <div className="tools">
              <button className="ghost" onClick={() => runTool('summary')} disabled={busy}>📝 Summary</button>
              <button className="ghost" onClick={() => runTool('questions')} disabled={busy}>🎯 Exam questions</button>
              <button className="ghost" onClick={() => setViewerPage(1)}>📖 Open PDF</button>
            </div>
          </div>
        )}

        <div className="messages">
          {messages.length === 0 && (
           <div className="empty">
  {userName ? (
    <>
      <h2>👋 Hi {userName}!</h2>
      <p>Upload a PDF or pick a document, then ask a question.</p>
      <p className="muted">Try the Summary or Exam questions buttons, in English, Tamil or Sinhala.</p>
    </>
  ) : (
    <>
      <h2>👋 Welcome to Study Helper!</h2>
      <p>What should we call you?</p>
      <form onSubmit={saveName} className="name-form">
        <input
          value={nameInput}
          onChange={e => setNameInput(e.target.value)}
          placeholder="Your name"
          maxLength={30}
        />
        <button type="submit">Start</button>
      </form>
    </>
  )}
</div>
          )}

          {messages.map((m, i) => (
            <div key={i} className={`msg ${m.role}`}>
              <div className="bubble">
                <p>{m.text}</p>
                {m.sources && (
                  <details>
                    <summary>📎 Sources ({m.sources.length}) · click a page to open it</summary>
                    {m.sources.map((s, j) => (
                      <div key={j} className="source" onClick={() => setViewerPage(s.page)}>
                        <b>Page {s.page} ↗</b> <span className="score">match {s.score}</span>
                        <p>{s.preview}…</p>
                      </div>
                    ))}
                  </details>
                )}
              </div>
            </div>
          ))}

          {busy && <div className="msg bot"><div className="bubble typing">Thinking…</div></div>}
          <div ref={bottomRef} />
        </div>

        <form className="input-bar" onSubmit={handleAsk}>
          <input
            value={question}
            onChange={e => setQuestion(e.target.value)}
            placeholder={docId ? 'Ask a question about your notes…' : 'Upload a PDF first'}
            disabled={!docId || busy}
          />
          <button type="submit" disabled={!docId || busy || !question.trim()}>Send</button>
        </form>
      </main>

      {/* ---------- PDF viewer (feature 4) ---------- */}
      {viewerPage && (
        <aside className="viewer">
          <div className="viewer-head">
            <span>Page {viewerPage}</span>
            <button className="ghost small" onClick={() => setViewerPage(null)}>✕ Close</button>
          </div>
          <iframe
            key={`${docId}-${viewerPage}`}
            title="PDF viewer"
            src={`${API}/files/${docId}#page=${viewerPage}`}
          />
        </aside>
      )}
    </div>
  );
}