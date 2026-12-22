const mongoose = require('mongoose');

const chunkSchema = new mongoose.Schema({
  docId: { type: String, required: true, index: true },
  ownerId: { type: String, index: true },
  docName: String,
  page: Number,
  text: String,
  embedding: [Number],
}, { timestamps: true });

module.exports = mongoose.model('Chunk', chunkSchema);

//each saved piece of the PDF