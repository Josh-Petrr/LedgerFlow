const mongoose = require('mongoose');

const activityLogSchema = new mongoose.Schema(
  {
    company: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    action: { type: String, required: true, trim: true },
    entityType: { type: String, required: true, trim: true },
    entityId: { type: mongoose.Schema.Types.ObjectId, required: true },
    details: { type: String, trim: true, default: '' },
  },
  { timestamps: true },
);

module.exports = mongoose.model('ActivityLog', activityLogSchema);
