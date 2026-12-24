const mongoose = require('mongoose');

const importTemplateSchema = new mongoose.Schema(
  {
    company: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    kind: { type: String, enum: ['transaction', 'invoice'], required: true },
    mapping: { type: mongoose.Schema.Types.Mixed, required: true },
    dateFormat: { type: String, default: '' },
  },
  { timestamps: true },
);

importTemplateSchema.index({ company: 1, kind: 1, name: 1 }, { unique: true });

module.exports = mongoose.model('ImportTemplate', importTemplateSchema);
