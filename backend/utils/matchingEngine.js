function normalizeText(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function textSimilarity(left, right) {
  const leftText = normalizeText(left);
  const rightText = normalizeText(right);
  if (!leftText || !rightText) return 0;
  if (leftText === rightText) return 1;
  if (leftText.length < 2 || rightText.length < 2) return 0;

  const bigrams = (text) =>
    Array.from({ length: text.length - 1 }, (_, index) => text.slice(index, index + 2));
  const leftGrams = bigrams(leftText);
  const rightGrams = bigrams(rightText);
  const counts = new Map();
  for (const gram of leftGrams) counts.set(gram, (counts.get(gram) || 0) + 1);

  let overlap = 0;
  for (const gram of rightGrams) {
    const remaining = counts.get(gram) || 0;
    if (remaining > 0) {
      overlap += 1;
      counts.set(gram, remaining - 1);
    }
  }
  return (2 * overlap) / (leftGrams.length + rightGrams.length);
}

function daysBetween(left, right) {
  return Math.abs(new Date(left).getTime() - new Date(right).getTime()) / 86400000;
}

function compareId(left, right) {
  return String(left._id).localeCompare(String(right._id));
}

function referenceMatches(transaction, invoice) {
  const transactionReference = normalizeText(transaction.reference);
  const bankText = normalizeText(`${transaction.reference ?? ''} ${transaction.description ?? ''}`);
  const invoiceReferences = [invoice.reference, invoice.invoiceNumber].map(normalizeText).filter(Boolean);
  return invoiceReferences.some(
    (invoiceReference) =>
      transactionReference === invoiceReference || ` ${bankText} `.includes(` ${invoiceReference} `),
  );
}

function directionCompatible(transaction, invoice) {
  if (!invoice.direction) return false;
  return (
    (invoice.direction === 'receivable' && transaction.type === 'credit') ||
    (invoice.direction === 'payable' && transaction.type === 'debit')
  );
}

function candidateFor(transaction, invoice) {
  const dayDifference = daysBetween(transaction.date, invoice.date);
  if (!Number.isFinite(dayDifference) || dayDifference > 3) return null;

  const exactAmount = Number(transaction.amount) === Number(invoice.amount);
  const exactReference = referenceMatches(transaction, invoice);
  const compatibleDirection = directionCompatible(transaction, invoice);
  const descriptionSimilarity = textSimilarity(transaction.description, invoice.description);
  const counterpartySimilarity = textSimilarity(transaction.counterparty, invoice.counterparty);
  const supportingSimilarity = Math.max(descriptionSimilarity, counterpartySimilarity);
  const reasons = [];

  reasons.push(exactAmount ? 'Exact amount' : 'Amount differs; no tolerance applied, so manual review is required');
  reasons.push(`Date is within ${Number(dayDifference.toFixed(1))} day(s)`);
  if (exactReference) reasons.push('Exact shared reference');
  else reasons.push('No exact shared reference');
  if (compatibleDirection) {
    reasons.push(`Bank ${transaction.type} is compatible with invoice ${invoice.direction}`);
  } else if (invoice.direction) {
    reasons.push(`Bank ${transaction.type} conflicts with invoice ${invoice.direction}`);
  } else {
    reasons.push('Invoice direction is missing; manual review is required');
  }
  if (descriptionSimilarity > 0) reasons.push(`Description similarity: ${Math.round(descriptionSimilarity * 100)}%`);
  if (counterpartySimilarity > 0) reasons.push(`Counterparty similarity: ${Math.round(counterpartySimilarity * 100)}%`);

  const highConfidence = exactAmount && compatibleDirection && (exactReference || supportingSimilarity >= 0.65);
  const confidence = highConfidence ? 'High' : exactAmount && compatibleDirection ? 'Medium' : 'Low';
  return {
    transaction,
    invoice,
    confidence,
    reasons,
    reason: reasons.join('. '),
    exactAmount,
    exactReference,
    compatibleDirection,
    dayDifference,
    descriptionSimilarity,
    counterpartySimilarity,
    amountDifference: Math.abs(Number(transaction.amount) - Number(invoice.amount)),
    autoMatch: highConfidence,
  };
}

function compareCandidates(left, right) {
  return (
    Number(right.exactReference) - Number(left.exactReference) ||
    Number(right.exactAmount) - Number(left.exactAmount) ||
    Number(right.compatibleDirection) - Number(left.compatibleDirection) ||
    Number(right.autoMatch) - Number(left.autoMatch) ||
    Math.max(right.descriptionSimilarity, right.counterpartySimilarity) -
      Math.max(left.descriptionSimilarity, left.counterpartySimilarity) ||
    left.dayDifference - right.dayDifference ||
    compareId(left.invoice, right.invoice) ||
    compareId(left.transaction, right.transaction)
  );
}

function runMatching(transactions, invoices) {
  const sortedTransactions = [...transactions].sort(
    (left, right) =>
      new Date(left.date).getTime() - new Date(right.date).getTime() || compareId(left, right),
  );
  const candidatesByTransaction = new Map(
    sortedTransactions.map((transaction) => [
      String(transaction._id),
      invoices
        .map((invoice) => candidateFor(transaction, invoice))
        .filter(Boolean)
        .sort(compareCandidates),
    ]),
  );
  const suggestions = new Map(
    [...candidatesByTransaction].map(([transactionId, candidates]) => [transactionId, candidates.slice(0, 3)]),
  );
  const matchOrder = [...sortedTransactions].sort((left, right) => {
    const leftCandidates = candidatesByTransaction.get(String(left._id)).filter((candidate) => candidate.autoMatch);
    const rightCandidates = candidatesByTransaction.get(String(right._id)).filter((candidate) => candidate.autoMatch);
    return leftCandidates.length - rightCandidates.length ||
      (leftCandidates[0] && rightCandidates[0] ? compareCandidates(leftCandidates[0], rightCandidates[0]) : 0) ||
      new Date(left.date).getTime() - new Date(right.date).getTime() || compareId(left, right);
  });
  const matchedInvoiceOwners = new Map();
  const matchedCandidates = new Map();

  function assign(transactionId, visitedInvoices) {
    const options = candidatesByTransaction.get(transactionId).filter((candidate) => candidate.autoMatch);
    for (const candidate of options) {
      const invoiceId = String(candidate.invoice._id);
      if (visitedInvoices.has(invoiceId)) continue;
      visitedInvoices.add(invoiceId);
      const currentOwner = matchedInvoiceOwners.get(invoiceId);
      if (currentOwner === undefined || assign(currentOwner, visitedInvoices)) {
        matchedInvoiceOwners.set(invoiceId, transactionId);
        matchedCandidates.set(transactionId, candidate);
        return true;
      }
    }
    return false;
  }

  for (const transaction of matchOrder) assign(String(transaction._id), new Set());
  const matches = sortedTransactions
    .map((transaction) => matchedCandidates.get(String(transaction._id)))
    .filter(Boolean)
    .map((candidate) => ({ ...candidate, matchType: 'auto' }));
  const matchedTransactions = new Set(matchedCandidates.keys());
  const matchedInvoices = new Set(matchedInvoiceOwners.keys());

  return {
    matches,
    suggestions: sortedTransactions.map((transaction) => ({
      transaction,
      candidates: suggestions.get(String(transaction._id)) || [],
    })),
    unmatchedTransactionIds: sortedTransactions
      .filter((transaction) => !matchedTransactions.has(String(transaction._id)))
      .map((transaction) => transaction._id),
    unmatchedInvoiceIds: invoices
      .filter((invoice) => !matchedInvoices.has(String(invoice._id)))
      .map((invoice) => invoice._id),
  };
}

module.exports = { runMatching, textSimilarity };
