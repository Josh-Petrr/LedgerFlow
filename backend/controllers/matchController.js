const ActivityLog = require('../models/ActivityLog');
const Invoice = require('../models/Invoice');
const Match = require('../models/Match');
const Transaction = require('../models/Transaction');
const { matchesToCsv } = require('../utils/csvExport');
const { runMatching } = require('../utils/matchingEngine');

async function runMatch(req, res, next) {
  try {
    const companyId = req.user.company._id;
    const [transactions, invoices] = await Promise.all([
      Transaction.find({ company: companyId, status: 'unmatched' }).sort({ date: 1, _id: 1 }).lean(),
      Invoice.find({ company: companyId, status: 'unmatched' }).sort({ date: 1, _id: 1 }).lean(),
    ]);
    const result = runMatching(transactions, invoices);
    const createdMatches = [];

    for (const match of result.matches) {
      const created = await Match.create({
        company: companyId,
        transaction: match.transaction._id,
        invoice: match.invoice._id,
        confidence: match.confidence,
        matchType: 'auto',
        matchedBy: req.user._id,
        notes: match.reason,
        reasons: match.reasons,
      });

      const [transactionUpdate, invoiceUpdate] = await Promise.all([
        Transaction.updateOne(
          { _id: match.transaction._id, company: companyId, status: 'unmatched' },
          { $set: { status: 'matched', matchId: created._id } },
        ),
        Invoice.updateOne(
          { _id: match.invoice._id, company: companyId, status: 'unmatched' },
          { $set: { status: 'matched', matchId: created._id } },
        ),
      ]);

      if (transactionUpdate.modifiedCount !== 1 || invoiceUpdate.modifiedCount !== 1) {
        await Promise.all([
          Match.deleteOne({ _id: created._id }),
          Transaction.updateOne(
            { _id: match.transaction._id, matchId: created._id },
            { $set: { status: 'unmatched', matchId: null } },
          ),
          Invoice.updateOne(
            { _id: match.invoice._id, matchId: created._id },
            { $set: { status: 'unmatched', matchId: null } },
          ),
        ]);
        throw new Error('A transaction or invoice changed while matching; run matching again');
      }

      createdMatches.push(created);
    }

    await ActivityLog.create({
      company: companyId,
      user: req.user._id,
      action: 'matching_run',
      entityType: 'Match',
      entityId: createdMatches[0]?._id || req.user._id,
      details: `Matching run created ${createdMatches.length} matches from ${transactions.length} transactions and ${invoices.length} invoices`,
    });

    return res.json({
      matchedCount: createdMatches.length,
      unmatchedTransactionCount: transactions.length - createdMatches.length,
      unmatchedInvoiceCount: invoices.length - createdMatches.length,
      matches: createdMatches,
      suggestions: result.suggestions.map(({ transaction, candidates }) => ({
        transactionId: transaction._id,
        candidates: candidates.map(({ invoice, confidence, reasons, amountDifference }) => ({
          invoiceId: invoice._id,
          confidence,
          reasons,
          amountDifference,
        })),
      })),
    });
  } catch (error) {
    return next(error);
  }
}

async function getMatchResults(req, res, next) {
  try {
    const matches = await Match.find({ company: req.user.company._id })
      .populate('transaction')
      .populate('invoice')
      .sort({ createdAt: -1, _id: -1 })
      .exec();
    return res.json({ count: matches.length, matches });
  } catch (error) {
    return next(error);
  }
}

async function exportMatches(req, res, next) {
  try {
    const matches = await Match.find({
      company: req.user.company._id,
      matchType: { $in: ['auto', 'manual'] },
    })
      .populate('transaction')
      .populate('invoice')
      .sort({ createdAt: 1, _id: 1 })
      .lean();
    const csv = matchesToCsv(matches);
    res.set({
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="ledgerflow-reconciled.csv"',
      'Cache-Control': 'no-store',
    });
    return res.send(csv);
  } catch (error) {
    return next(error);
  }
}

module.exports = { exportMatches, getMatchResults, runMatch };
