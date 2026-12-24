const ActivityLog = require('../models/ActivityLog');
const crypto = require('node:crypto');
const ImportTemplate = require('../models/ImportTemplate');
const Invoice = require('../models/Invoice');
const Transaction = require('../models/Transaction');
const {
  DATE_FORMATS,
  inspectFile,
  parseDefaultFile,
  parseMappedFile,
} = require('../utils/csvParser');

const KIND_BY_ROUTE = {
  'bank-statement': 'transaction',
  invoices: 'invoice',
};

function getKind(value) {
  return KIND_BY_ROUTE[value] || null;
}

function parseMapping(value, dateFormat) {
  let mapping = value;
  if (typeof mapping === 'string') {
    try {
      mapping = JSON.parse(mapping);
    } catch {
      const error = new Error('mapping must be valid JSON');
      error.statusCode = 400;
      throw error;
    }
  }
  if (!mapping || typeof mapping !== 'object' || Array.isArray(mapping)) {
    const error = new Error('A column mapping is required');
    error.statusCode = 400;
    throw error;
  }
  const result = { ...mapping };
  if (dateFormat !== undefined) result.dateFormat = dateFormat;
  return result;
}

function sendImportError(res, error) {
  return res.status(error.statusCode || 400).json({
    message: error.message,
    errors: error.details || [],
    dateFormatRequired: Boolean(error.dateFormatRequired),
  });
}

async function saveRows(req, res, next, kind, rows, message) {
  const Model = kind === 'transaction' ? Transaction : Invoice;
  const duplicateWarnings = await findDuplicateRows(Model, req.user.company._id, rows, kind);
  let inserted;
  try {
    inserted = await Model.insertMany(
      rows.map((row) => ({
        ...row,
        company: req.user.company._id,
        uploadedBy: req.user._id,
      })),
      { ordered: true },
    );
    await ActivityLog.create({
      company: req.user.company._id,
      user: req.user._id,
      action: `uploaded_${kind === 'transaction' ? 'bank_statement' : 'invoices'}`,
      entityType: kind === 'transaction' ? 'Transaction' : 'Invoice',
      entityId: inserted[0]._id,
      details: `${inserted.length} ${kind === 'transaction' ? 'bank transactions' : 'invoices'} uploaded from ${req.file.originalname}`,
    });
  } catch (error) {
    if (inserted?.length) {
      await Model.deleteMany({
        _id: { $in: inserted.map((document) => document._id) },
        company: req.user.company._id,
      });
    }
    return next(error);
  }
  return res.status(201).json({
    message,
    count: inserted.length,
    data: inserted,
    duplicateWarnings,
  });
}

function normalizedValue(value) {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'number') return Number(value.toFixed(2));
  return String(value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function rowFingerprint(row, kind) {
  const values = [
    normalizedValue(row.date),
    normalizedValue(row.amount),
    normalizedValue(kind === 'transaction' ? row.type : row.direction),
    normalizedValue(row.description),
    normalizedValue(row.reference),
    normalizedValue(row.counterparty),
  ];
  if (kind === 'invoice') values.push(normalizedValue(row.invoiceNumber));
  return crypto.createHash('sha256').update(JSON.stringify(values)).digest('hex');
}

async function findDuplicateRows(Model, companyId, rows, kind) {
  if (!rows.length) return [];
  const fingerprints = new Map();
  rows.forEach((row, index) => {
    const fingerprint = rowFingerprint(row, kind);
    if (!fingerprints.has(fingerprint)) fingerprints.set(fingerprint, []);
    fingerprints.get(fingerprint).push(index + 2);
  });

  const storedRows = await Model.find({ company: companyId })
    .select(
      kind === 'transaction'
        ? 'date amount type description reference counterparty'
        : 'date amount direction description reference counterparty invoiceNumber',
    )
    .lean();
  const existingFingerprints = new Set(storedRows.map((row) => rowFingerprint(row, kind)));
  const warnings = [];

  for (const [fingerprint, rowNumbers] of fingerprints) {
    if (existingFingerprints.has(fingerprint)) {
      for (const rowNumber of rowNumbers) {
        warnings.push({
          row: rowNumber,
          reason: 'Matches an existing record in this company',
          occurrence: 'existing',
        });
      }
    } else if (rowNumbers.length > 1) {
      for (const rowNumber of rowNumbers.slice(1)) {
        warnings.push({
          row: rowNumber,
          reason: `Repeats row ${rowNumbers[0]} in this file`,
          occurrence: 'within_file',
        });
      }
    }
  }
  return warnings.sort((left, right) => left.row - right.row);
}

function uploadHandler(kind) {
  return async (req, res, next) => {
    try {
      if (!req.file) return res.status(400).json({ message: 'A CSV or XLSX file is required' });
      const rows = await parseDefaultFile(req.file.buffer, req.file.originalname, kind);
      return saveRows(req, res, next, kind, rows, 'File uploaded successfully');
    } catch (error) {
      if (error.statusCode === 400) return sendImportError(res, error);
      return next(error);
    }
  };
}

async function previewImport(req, res, next) {
  try {
    if (!req.file) return res.status(400).json({ message: 'A CSV or XLSX file is required' });
    const kind = getKind(req.params.kind);
    if (!kind) return res.status(400).json({ message: 'Import kind must be bank-statement or invoices' });
    return res.json(await inspectFile(req.file.buffer, req.file.originalname));
  } catch (error) {
    if (error.statusCode === 400) return sendImportError(res, error);
    return next(error);
  }
}

async function validateImport(req, res, next) {
  try {
    if (!req.file) return res.status(400).json({ message: 'A CSV or XLSX file is required' });
    const kind = getKind(req.params.kind);
    if (!kind) return res.status(400).json({ message: 'Import kind must be bank-statement or invoices' });
    const mapping = parseMapping(req.body.mapping, req.body.dateFormat);
    const rows = await parseMappedFile(req.file.buffer, req.file.originalname, kind, mapping);
    const Model = kind === 'transaction' ? Transaction : Invoice;
    const duplicateWarnings = await findDuplicateRows(Model, req.user.company._id, rows, kind);
    return res.json({
      valid: true,
      rowCount: rows.length,
      errors: [],
      dateFormatRequired: false,
      duplicateWarnings,
    });
  } catch (error) {
    if (error.statusCode === 400) {
      return res.status(400).json({
        message: error.message,
        errors: error.details || [],
        dateFormatRequired: Boolean(error.dateFormatRequired),
      });
    }
    return next(error);
  }
}

async function confirmImport(req, res, next) {
  try {
    if (!req.file) return res.status(400).json({ message: 'A CSV or XLSX file is required' });
    const kind = getKind(req.params.kind);
    if (!kind) return res.status(400).json({ message: 'Import kind must be bank-statement or invoices' });
    const mapping = parseMapping(req.body.mapping, req.body.dateFormat);
    const rows = await parseMappedFile(req.file.buffer, req.file.originalname, kind, mapping);
    return saveRows(req, res, next, kind, rows, 'File imported successfully');
  } catch (error) {
    if (error.statusCode === 400) return sendImportError(res, error);
    return next(error);
  }
}

async function listImportTemplates(req, res, next) {
  try {
    const kind = req.query.kind;
    if (kind && !['transaction', 'invoice'].includes(kind)) {
      return res.status(400).json({ message: 'kind must be transaction or invoice' });
    }
    const templates = await ImportTemplate.find({
      company: req.user.company._id,
      ...(kind ? { kind } : {}),
    })
      .sort({ kind: 1, name: 1 })
      .lean();
    return res.json({ count: templates.length, templates });
  } catch (error) {
    return next(error);
  }
}

async function createImportTemplate(req, res, next) {
  try {
    const { name, kind, mapping, dateFormat = '' } = req.body;
    if (typeof name !== 'string' || !name.trim() || name.trim().length > 100) {
      return res.status(400).json({ message: 'name is required and must be 100 characters or fewer' });
    }
    if (!['transaction', 'invoice'].includes(kind)) {
      return res.status(400).json({ message: 'kind must be transaction or invoice' });
    }
    if (!mapping || typeof mapping !== 'object' || Array.isArray(mapping)) {
      return res.status(400).json({ message: 'mapping must be an object' });
    }
    if (dateFormat && !DATE_FORMATS.includes(dateFormat)) {
      return res.status(400).json({ message: 'dateFormat is not supported' });
    }
    const template = await ImportTemplate.create({
      company: req.user.company._id,
      createdBy: req.user._id,
      name: name.trim(),
      kind,
      mapping,
      dateFormat,
    });
    return res.status(201).json({ template });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'A template with that name already exists for this import type' });
    return next(error);
  }
}

module.exports = {
  confirmImport,
  createImportTemplate,
  listImportTemplates,
  previewImport,
  uploadBankStatement: uploadHandler('transaction'),
  uploadInvoices: uploadHandler('invoice'),
  validateImport,
};
