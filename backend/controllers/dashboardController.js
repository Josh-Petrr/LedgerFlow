const ActivityLog = require('../models/ActivityLog');
const Match = require('../models/Match');
const Transaction = require('../models/Transaction');

function buildPeriod(query) {
  const period = { startDate: query.startDate || null, endDate: query.endDate || null };
  const filter = {};
  for (const field of ['startDate', 'endDate']) {
    const value = query[field];
    if (value === undefined || value === '') continue;
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      const error = new Error(`${field} must use YYYY-MM-DD format`);
      error.statusCode = 400;
      throw error;
    }
    const date = new Date(`${value}T00:00:00.000Z`);
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
      const error = new Error(`${field} must be a valid calendar date`);
      error.statusCode = 400;
      throw error;
    }
    if (field === 'startDate') filter.$gte = date;
    else {
      const exclusiveEnd = new Date(date);
      exclusiveEnd.setUTCDate(exclusiveEnd.getUTCDate() + 1);
      filter.$lt = exclusiveEnd;
    }
  }
  if (period.startDate && period.endDate && period.startDate > period.endDate) {
    const error = new Error('startDate must be before or equal to endDate');
    error.statusCode = 400;
    throw error;
  }
  return { period, filter };
}

async function getDashboardStats(req, res, next) {
  try {
    const companyId = req.user.company._id;
    const { period, filter: dateFilter } = buildPeriod(req.query);
    const [totalTransactions, transactionStatuses, autoMatches, openExceptions, [periodAggregate]] = await Promise.all([
      Transaction.countDocuments({ company: companyId }),
      Transaction.aggregate([
        { $match: { company: companyId } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      Match.countDocuments({ company: companyId, matchType: 'auto' }),
      Transaction.countDocuments({ company: companyId, status: 'unmatched' }),
      Transaction.aggregate([
        { $match: { company: companyId, ...(Object.keys(dateFilter).length ? { date: dateFilter } : {}) } },
        {
          $group: {
            _id: null,
            creditAmount: { $sum: { $cond: [{ $eq: ['$type', 'credit'] }, '$amount', 0] } },
            debitAmount: { $sum: { $cond: [{ $eq: ['$type', 'debit'] }, '$amount', 0] } },
            matchedAmount: {
              $sum: {
                $cond: [{ $in: ['$status', ['matched', 'manually_matched']] }, '$amount', 0],
              },
            },
            unmatchedAmount: { $sum: { $cond: [{ $eq: ['$status', 'unmatched'] }, '$amount', 0] } },
            matchedCount: {
              $sum: { $cond: [{ $in: ['$status', ['matched', 'manually_matched']] }, 1, 0] },
            },
            unmatchedCount: { $sum: { $cond: [{ $eq: ['$status', 'unmatched'] }, 1, 0] } },
          },
        },
      ]),
    ]);

    const statusBreakdown = Object.fromEntries(
      ['unmatched', 'matched', 'manually_matched', 'ignored'].map((status) => [
        status,
        transactionStatuses.find((entry) => entry._id === status)?.count || 0,
      ]),
    );

    return res.json({
      totalTransactions,
      autoMatchRate: totalTransactions ? (autoMatches / totalTransactions) * 100 : 0,
      openExceptions,
      statusBreakdown,
      period,
      periodTotals: {
        creditAmount: periodAggregate?.creditAmount || 0,
        debitAmount: periodAggregate?.debitAmount || 0,
        matchedAmount: periodAggregate?.matchedAmount || 0,
        unmatchedAmount: periodAggregate?.unmatchedAmount || 0,
        matchedCount: periodAggregate?.matchedCount || 0,
        unmatchedCount: periodAggregate?.unmatchedCount || 0,
      },
      reconciliationStatus: periodAggregate?.unmatchedCount
        ? 'open_items'
        : 'no_unmatched_transactions',
    });
  } catch (error) {
    return next(error);
  }
}

async function getDashboardActivity(req, res, next) {
  try {
    const limit = req.query.limit === undefined ? 10 : Number(req.query.limit);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      return res.status(400).json({ message: 'limit must be an integer from 1 to 100' });
    }

    const activity = await ActivityLog.find({ company: req.user.company._id })
      .populate('user', 'name email')
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit)
      .lean();
    return res.json({ count: activity.length, activity });
  } catch (error) {
    return next(error);
  }
}

module.exports = { buildPeriod, getDashboardActivity, getDashboardStats };
