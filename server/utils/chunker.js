function chunkText(text, size = 1000, overlap = 200) {
  const clean = text.replace(/\s+/g, ' ').trim();
  const chunks = [];
  for (let i = 0; i < clean.length; i += size - overlap) {
    const piece = clean.slice(i, i + size);
    if (piece.length > 50) chunks.push(piece);
  }
  return chunks;
}

module.exports = { chunkText };

//splits text into small overlapping pieces