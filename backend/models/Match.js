const mongoose = require('mongoose');

const matchSchema = new mongoose.Schema(
  {
    company: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true },
    transaction: { type: mongoose.Schema.Types.ObjectId, ref: 'Transaction', required: true },
    invoice: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice', required: true },
    confidence: { type: String, enum: ['High', 'Medium', 'Low'], required: true },
    matchType: { type: String, enum: ['auto', 'manual'], required: true },
    matchedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    notes: { type: String, trim: true, default: '' },
    reasons: { type: [String], default: [] },
  },
  { timestamps: true },
);

module.exports = mongoose.model('Match', matchSchema);
