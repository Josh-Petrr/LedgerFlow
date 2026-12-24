const { isValidObjectId } = require('mongoose');
const ActivityLog = require('../models/ActivityLog');
const Invoice = require('../models/Invoice');
const Match = require('../models/Match');
const Transaction = require('../models/Transaction');
const { runMatching } = require('../utils/matchingEngine');

function buildExceptionFilter(query, companyId) {
  const filter = { company: companyId, status: query.status || 'unmatched' };
  if (
    query.status &&
    !['unmatched', 'matched', 'manually_matched', 'ignored'].includes(query.status)
  ) {
    const error = new Error('status is not a supported transaction status');
    error.statusCode = 400;
    throw error;
  }

  if (query.startDate || query.endDate) {
    filter.date = {};
    if (query.startDate) {
      const startDate = new Date(query.startDate);
      if (Number.isNaN(startDate.getTime())) {
        const error = new Error('startDate must be a valid date');
        error.statusCode = 400;
        throw error;
      }
      filter.date.$gte = startDate;
    }
    if (query.endDate) {
      const endDate = new Date(query.endDate);
      if (Number.isNaN(endDate.getTime())) {
        const error = new Error('endDate must be a valid date');
        error.statusCode = 400;
        throw error;
      }
      filter.date.$lte = endDate;
    }
    if (filter.date.$gte && filter.date.$lte && filter.date.$gte > filter.date.$lte) {
      const error = new Error('startDate must be before or equal to endDate');
      error.statusCode = 400;
      throw error;
    }
  }

  if (query.minAmount !== undefined || query.maxAmount !== undefined) {
    filter.amount = {};
    if (query.minAmount !== undefined) {
      const minAmount = Number(query.minAmount);
      if (!Number.isFinite(minAmount) || minAmount < 0) {
        const error = new Error('minAmount must be a non-negative number');
        error.statusCode = 400;
        throw error;
      }
      filter.amount.$gte = minAmount;
    }
    if (query.maxAmount !== undefined) {
      const maxAmount = Number(query.maxAmount);
      if (!Number.isFinite(maxAmount) || maxAmount < 0) {
        const error = new Error('maxAmount must be a non-negative number');
        error.statusCode = 400;
        throw error;
      }
      filter.amount.$lte = maxAmount;
    }
    if (
      filter.amount.$gte !== undefined &&
      filter.amount.$lte !== undefined &&
      filter.amount.$gte > filter.amount.$lte
    ) {
      const error = new Error('minAmount must be less than or equal to maxAmount');
      error.statusCode = 400;
      throw error;
    }
  }

  return filter;
}

async function listExceptions(req, res, next) {
  try {
    const filter = buildExceptionFilter(req.query, req.user.company._id);
    const exceptions = await Transaction.find(filter).sort({ date: -1, _id: -1 }).lean();
    const candidates = await Invoice.find({
      company: req.user.company._id,
      status: 'unmatched',
    })
      .sort({ date: 1, _id: 1 })
      .lean();
    const suggestions = runMatching(exceptions, candidates).suggestions;
    const suggestionsByTransaction = new Map(
      suggestions.map(({ transaction, candidates: rankedCandidates }) => [
        String(transaction._id),
        rankedCandidates.map(({ invoice, confidence, reasons, amountDifference }) => ({
          invoiceId: invoice._id,
          confidence,
          reasons,
          amountDifference,
        })),
      ]),
    );
    const exceptionsWithSuggestions = exceptions.map((transaction) => ({
      ...transaction,
      suggestedCandidates: suggestionsByTransaction.get(String(transaction._id)) || [],
    }));
    return res.json({
      count: exceptions.length,
      exceptions: exceptionsWithSuggestions,
      candidateInvoices: candidates,
    });
  } catch (error) {
    return next(error);
  }
}

async function ignoreException(req, res, next) {
  try {
    const transaction = await getUnmatchedTransaction(req, res);
    if (!transaction) return;
    const result = await Transaction.updateOne(
      { _id: transaction._id, company: req.user.company._id, status: 'unmatched' },
      { $set: { status: 'ignored' } },
    );
    if (result.modifiedCount !== 1) {
      return res.status(409).json({ message: 'Exception changed; refresh and retry' });
    }
    transaction.status = 'ignored';
    await logAction(req, transaction, 'exception_ignored', 'Ignored transaction');
    return res.json({ transaction });
  } catch (error) {
    return next(error);
  }
}

async function manualMatch(req, res, next) {
  try {
    const transaction = await getUnmatchedTransaction(req, res);
    if (!transaction) return;
    const invoiceId = req.body.invoiceId;
    if (!isValidObjectId(invoiceId)) {
      return res.status(400).json({ message: 'A valid invoiceId is required' });
    }

    const invoice = await Invoice.findOne({
      _id: invoiceId,
      company: req.user.company._id,
      status: 'unmatched',
    });
    if (!invoice) return res.status(404).json({ message: 'Unmatched invoice not found' });
    const match = await Match.create({
      company: req.user.company._id,
      transaction: transaction._id,
      invoice: invoice._id,
      confidence: 'High',
      matchType: 'manual',
      matchedBy: req.user._id,
      notes: String(req.body.notes ?? '').trim(),
    });
    const [transactionUpdate, invoiceUpdate] = await Promise.all([
      Transaction.updateOne(
        { _id: transaction._id, company: req.user.company._id, status: 'unmatched' },
        { $set: { status: 'manually_matched', matchId: match._id } },
      ),
      Invoice.updateOne(
        { _id: invoice._id, company: req.user.company._id, status: 'unmatched' },
        { $set: { status: 'manually_matched', matchId: match._id } },
      ),
    ]);

    if (transactionUpdate.modifiedCount !== 1 || invoiceUpdate.modifiedCount !== 1) {
      await Promise.all([
        Match.deleteOne({ _id: match._id }),
        Transaction.updateOne(
          { _id: transaction._id, matchId: match._id },
          { $set: { status: 'unmatched', matchId: null } },
        ),
        Invoice.updateOne(
          { _id: invoice._id, matchId: match._id },
          { $set: { status: 'unmatched', matchId: null } },
        ),
      ]);
      return res.status(409).json({ message: 'Transaction or invoice changed; refresh and retry' });
    }

    await logAction(req, transaction, 'exception_manually_matched', `Manually matched invoice ${invoice.invoiceNumber || invoice._id}`);
    return res.status(201).json({ match });
  } catch (error) {
    return next(error);
  }
}

async function addExceptionNote(req, res, next) {
  try {
    const transaction = await getUnmatchedTransaction(req, res, true);
    if (!transaction) return;
    const note = typeof req.body.note === 'string' ? req.body.note.trim() : '';
    if (!note || note.length > 2000) {
      return res.status(400).json({ message: 'note is required and must be 2000 characters or fewer' });
    }
    await logAction(req, transaction, 'exception_note_added', note);
    return res.status(201).json({ message: 'Note added' });
  } catch (error) {
    return next(error);
  }
}

async function getUnmatchedTransaction(req, res, allowClosed = false) {
  if (!isValidObjectId(req.params.id)) {
    res.status(400).json({ message: 'A valid exception id is required' });
    return null;
  }
  const eligibleStatuses = allowClosed
    ? ['unmatched', 'matched', 'manually_matched', 'ignored']
    : ['unmatched'];
  const transaction = await Transaction.findOne({
    _id: req.params.id,
    company: req.user.company._id,
    status: { $in: eligibleStatuses },
  });
  if (!transaction) {
    res.status(404).json({ message: 'Open exception not found' });
    return null;
  }
  return transaction;
}

async function logAction(req, transaction, action, details) {
  await ActivityLog.create({
    company: req.user.company._id,
    user: req.user._id,
    action,
    entityType: 'Transaction',
    entityId: transaction._id,
    details,
  });
}

module.exports = {
  addExceptionNote,
  buildExceptionFilter,
  ignoreException,
  listExceptions,
  manualMatch,
};
