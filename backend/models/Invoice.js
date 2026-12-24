const mongoose = require('mongoose');

const invoiceSchema = new mongoose.Schema(
  {
    company: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true },
    date: { type: Date, required: true },
    description: { type: String, required: true, trim: true },
    amount: { type: Number, required: true },
    reference: { type: String, trim: true, default: '' },
    invoiceNumber: { type: String, trim: true, default: '' },
    counterparty: { type: String, trim: true, default: '' },
    direction: { type: String, enum: ['receivable', 'payable'], default: null },
    status: {
      type: String,
      enum: ['unmatched', 'matched', 'manually_matched', 'ignored'],
      default: 'unmatched',
    },
    matchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Match', default: null },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    rawData: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true },
);

module.exports = mongoose.model('Invoice', invoiceSchema);
