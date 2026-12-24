const { parse } = require('csv-parse/sync');
const ExcelJS = require('exceljs');

const DATE_FORMATS = ['YYYY-MM-DD', 'DD-MM-YYYY', 'MM-DD-YYYY', 'DD/MM/YYYY', 'MM/DD/YYYY'];

function normalizeHeader(header) {
  return String(header ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
}

function validationError(errors, extra = {}, message = 'Import validation failed') {
  const error = new Error(message);
  error.statusCode = 400;
  error.details = errors;
  Object.assign(error, extra);
  return error;
}

function cellValue(value) {
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    if ('result' in value) return value.result;
    if (Array.isArray(value.richText)) return value.richText.map((part) => part.text).join('');
    if ('text' in value) return value.text;
  }
  return value;
}

function csvRows(buffer) {
  try {
    return parse(buffer, {
      bom: true,
      skip_empty_lines: true,
      trim: true,
      relax_column_count: false,
    });
  } catch (error) {
    throw validationError(
      [{ row: 0, field: 'file', message: `Invalid CSV format: ${error.message}` }],
      {},
      `Invalid CSV format: ${error.message}`,
    );
  }
}

async function tabularRows(buffer, filename) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw validationError([{ row: 0, field: 'file', message: 'The uploaded file is empty' }]);
  }

  const extension = String(filename ?? '').toLowerCase().split('.').pop();
  if (extension === 'csv') return csvRows(buffer);
  if (extension !== 'xlsx') {
    throw validationError([{ row: 0, field: 'file', message: 'Only CSV and XLSX files are supported' }]);
  }

  try {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);
    const worksheet = workbook.worksheets[0];
    if (!worksheet) throw new Error('The workbook contains no worksheets');

    const rows = [];
    worksheet.eachRow({ includeEmpty: false }, (row) => {
      rows.push(row.values.slice(1).map(cellValue));
    });
    return rows;
  } catch (error) {
    throw validationError([{ row: 0, field: 'file', message: `Invalid XLSX workbook: ${error.message}` }]);
  }
}

function recordsFromRows(rows) {
  if (!rows.length) {
    throw validationError([{ row: 0, field: 'file', message: 'The uploaded file contains no data' }]);
  }
  const headers = rows[0].map((header) => String(header ?? '').trim());
  if (!headers.length || headers.some((header) => !header)) {
    throw validationError([{ row: 1, field: 'headers', message: 'Column headers must not be empty' }]);
  }
  const normalizedHeaders = headers.map(normalizeHeader);
  if (new Set(normalizedHeaders).size !== normalizedHeaders.length) {
    throw validationError([{ row: 1, field: 'headers', message: 'Column headers must be unique' }]);
  }
  const records = rows.slice(1).map((cells, index) => {
    const record = {};
    headers.forEach((header, columnIndex) => {
      record[header] = cellValue(cells[columnIndex]) ?? '';
    });
    return { rowNumber: index + 2, record };
  });
  return { headers, records };
}

async function inspectFile(buffer, filename) {
  const { headers, records } = recordsFromRows(await tabularRows(buffer, filename));
  return {
    headers,
    rowCount: records.length,
    sampleRows: records.slice(0, 5).map(({ record }) => record),
  };
}

function parseDate(value, dateFormat) {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : new Date(Date.UTC(value.getFullYear(), value.getMonth(), value.getDate()));
  }
  const text = String(value ?? '').trim();
  if (!text) return null;

  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/.exec(text);
  if (iso) return makeDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));

  const match = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(text);
  if (!match) return null;
  const first = Number(match[1]);
  const second = Number(match[2]);
  const year = Number(match[3]);
  if (!dateFormat && first <= 12 && second <= 12 && first !== second) return 'ambiguous';

  const format = dateFormat || (first > 12 ? 'DD-MM-YYYY' : 'MM-DD-YYYY');
  if (!DATE_FORMATS.includes(format)) return null;
  let day;
  let month;
  if (format.startsWith('YYYY')) return null;
  if (format.startsWith('DD')) {
    day = first;
    month = second;
  } else {
    month = first;
    day = second;
  }
  return makeDate(year, month, day);
}

function makeDate(year, month, day) {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? date
    : null;
}

function amountValue(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const text = String(value ?? '').trim();
  if (!text) return null;
  const negativeParentheses = /^\(.*\)$/.test(text);
  const numericText = negativeParentheses ? text.slice(1, -1) : text;
  if (!/^\$?[+-]?(?:(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?|\.\d+)$/.test(numericText)) return null;
  const amount = Number(numericText.replace(/[$,]/g, ''));
  if (!Number.isFinite(amount)) return null;
  return negativeParentheses ? -Math.abs(amount) : amount;
}

function columnFor(mapping, field) {
  return typeof mapping?.[field] === 'string' ? mapping[field] : '';
}

function validateMapping(headers, mapping, kind) {
  const errors = [];
  const fields = ['date', 'description'];
  if (kind === 'transaction') {
    if (columnFor(mapping, 'amount')) fields.push('amount');
    else fields.push('debit', 'credit');
  } else {
    fields.push('amount');
  }

  for (const field of fields) {
    const column = columnFor(mapping, field);
    if (!column) {
      errors.push({ row: 0, field, message: `${field} must be mapped` });
    } else if (!headers.includes(column)) {
      errors.push({ row: 0, field, message: `Mapped ${field} column was not found in the file` });
    }
  }
  for (const field of ['reference', 'counterparty', 'invoiceNumber', 'transactionDirection']) {
    const column = columnFor(mapping, field);
    if (column && !headers.includes(column)) {
      errors.push({ row: 0, field, message: `Mapped ${field} column was not found in the file` });
    }
  }
  const directionColumn = columnFor(mapping, 'direction');
  if (kind === 'invoice' && directionColumn && !headers.includes(directionColumn)) {
    errors.push({ row: 0, field: 'direction', message: 'Mapped direction column was not found in the file' });
  }
  if (kind === 'transaction' && columnFor(mapping, 'transactionDirection') && !columnFor(mapping, 'amount')) {
    errors.push({
      row: 0,
      field: 'amount',
      message: 'A transaction direction column can only be used with a signed amount column',
    });
  }
  if (mapping?.dateFormat && !DATE_FORMATS.includes(mapping.dateFormat)) {
    errors.push({ row: 0, field: 'dateFormat', message: 'Choose a supported date format' });
  }
  return errors;
}

function mapAndValidateRecords(headers, records, mapping, kind) {
  const errors = validateMapping(headers, mapping, kind);
  if (!records.length) {
    errors.push({ row: 0, field: 'file', message: 'The uploaded file contains no data rows' });
  }
  if (errors.length) return { rows: [], errors, dateFormatRequired: false };

  const rows = [];
  let dateFormatRequired = false;
  for (const { rowNumber, record } of records) {
    const date = parseDate(record[columnFor(mapping, 'date')], mapping.dateFormat);
    const description = String(record[columnFor(mapping, 'description')] ?? '').trim();
    let amount;
    let type;

    if (kind === 'transaction' && !columnFor(mapping, 'amount')) {
      const debitColumn = columnFor(mapping, 'debit');
      const creditColumn = columnFor(mapping, 'credit');
      const debitValue = record[debitColumn];
      const creditValue = record[creditColumn];
      const debit = amountValue(debitValue);
      const credit = amountValue(creditValue);
      const invalidDebit = String(debitValue ?? '').trim() !== '' && debit === null;
      const invalidCredit = String(creditValue ?? '').trim() !== '' && credit === null;
      const debitPresent = debit !== null && debit !== 0;
      const creditPresent = credit !== null && credit !== 0;
      if (invalidDebit || invalidCredit) {
        if (invalidDebit) errors.push({ row: rowNumber, field: 'debit', message: 'Debit must be a valid number' });
        if (invalidCredit) errors.push({ row: rowNumber, field: 'credit', message: 'Credit must be a valid number' });
      } else if (debitPresent && creditPresent) {
        errors.push({ row: rowNumber, field: 'amount', message: 'A row cannot contain both a debit and a credit amount' });
      } else if (!debitPresent && !creditPresent) {
        errors.push({ row: rowNumber, field: 'amount', message: 'A non-zero debit or credit amount is required' });
      } else {
        amount = Math.abs(debitPresent ? debit : credit);
        type = debitPresent ? 'debit' : 'credit';
      }
    } else {
      const signedAmount = amountValue(record[columnFor(mapping, 'amount')]);
      if (signedAmount === null || signedAmount === 0) {
        errors.push({ row: rowNumber, field: 'amount', message: 'Amount must be a non-zero valid number' });
      } else {
        amount = Math.abs(signedAmount);
        if (kind === 'transaction') {
          const directionColumn = columnFor(mapping, 'transactionDirection');
          if (directionColumn) {
            const directionCode = String(record[directionColumn] ?? '').trim().toUpperCase();
            if (['DR', 'DEBIT'].includes(directionCode)) type = 'debit';
            else if (['CR', 'CREDIT'].includes(directionCode)) type = 'credit';
            else errors.push({
              row: rowNumber,
              field: 'transactionDirection',
              message: 'Direction must be DR or CR',
            });
          } else {
            type = signedAmount < 0 ? 'debit' : 'credit';
          }
        }
      }
    }

    if (date === 'ambiguous') {
      dateFormatRequired = true;
      errors.push({ row: rowNumber, field: 'date', message: 'Date is ambiguous; choose a date format' });
    } else if (!date) {
      errors.push({ row: rowNumber, field: 'date', message: 'Date must use a supported, valid date format' });
    }
    if (!description) errors.push({ row: rowNumber, field: 'description', message: 'Description is required' });

    const result = {
      date,
      description,
      amount,
      reference: String(record[columnFor(mapping, 'reference')] ?? '').trim(),
      counterparty: String(record[columnFor(mapping, 'counterparty')] ?? '').trim(),
      rawData: record,
    };

    if (kind === 'transaction') {
      result.type = type;
    } else {
      result.invoiceNumber = String(record[columnFor(mapping, 'invoiceNumber')] ?? '').trim();
      const directionColumn = columnFor(mapping, 'direction');
      const direction = String(record[directionColumn] ?? '').trim().toLowerCase();
      if (directionColumn && !['receivable', 'payable'].includes(direction)) {
        errors.push({ row: rowNumber, field: 'direction', message: 'Direction must be receivable or payable' });
      } else if (directionColumn) {
        result.direction = direction;
      }
    }
    rows.push(result);
  }

  return { rows: errors.length ? [] : rows, errors, dateFormatRequired };
}

async function parseMappedFile(buffer, filename, kind, mapping = {}) {
  if (!['transaction', 'invoice'].includes(kind)) {
    throw validationError([{ row: 0, field: 'kind', message: 'Import kind must be transaction or invoice' }]);
  }
  const { headers, records } = recordsFromRows(await tabularRows(buffer, filename));
  const result = mapAndValidateRecords(headers, records, mapping, kind);
  if (result.errors.length) {
    throw validationError(result.errors, { dateFormatRequired: result.dateFormatRequired });
  }
  return result.rows;
}

async function parseDefaultFile(buffer, filename, kind) {
  if (!['transaction', 'invoice'].includes(kind)) {
    throw validationError([{ row: 0, field: 'kind', message: 'Import kind must be transaction or invoice' }]);
  }
  const { headers, records } = recordsFromRows(await tabularRows(buffer, filename));
  const result = mapAndValidateRecords(headers, records, defaultMapping(headers, kind), kind);
  if (result.errors.length) {
    throw validationError(
      result.errors.map((error) => `Row ${error.row}: ${error.message}`),
      { dateFormatRequired: result.dateFormatRequired },
    );
  }
  return result.rows;
}

function defaultMapping(headers, kind) {
  const normalized = new Map(headers.map((header) => [normalizeHeader(header), header]));
  const get = (...names) => names.map((name) => normalized.get(name)).find(Boolean) || '';
  const mapping = {
    date: get('date', 'transaction_date', 'invoice_date'),
    description: get('description', 'details', 'narration', 'remarks'),
    amount: get('amount', 'transaction_amount'),
    reference: get('reference', 'ref', 'reference_number'),
    counterparty: get('counterparty', 'party', 'vendor', 'customer', 'name'),
  };
  if (kind === 'transaction') {
    mapping.debit = get('debit');
    mapping.credit = get('credit');
    mapping.transactionDirection = get('dr_cr', 'transaction_type', 'debit_credit');
  } else {
    mapping.invoiceNumber = get('invoice_number', 'invoice_no');
    mapping.direction = get('direction', 'invoice_direction');
  }
  return mapping;
}

function parseCsv(buffer, kind) {
  const fileKind = kind === 'transaction' ? 'transaction' : 'invoice';
  const { headers, records } = recordsFromRows(csvRows(buffer));
  const normalizedHeaders = headers.map(normalizeHeader);
  const missing = ['date', 'description', 'amount'].filter((column) => !normalizedHeaders.includes(column));
  if (missing.length) {
    throw validationError(
      [`Missing required CSV columns: ${missing.join(', ')}`],
      {},
      `Missing required CSV columns: ${missing.join(', ')}`,
    );
  }
  const mapping = defaultMapping(headers, fileKind);
  const result = mapAndValidateRecords(headers, records, mapping, fileKind);
  if (result.errors.length) {
    const priority = { date: 0, description: 1, amount: 2 };
    const legacyMessages = {
      date: 'date must be a valid date',
      description: 'description is required',
      amount: 'amount must be a valid number',
    };
    throw validationError(
      result.errors
        .sort((left, right) => (priority[left.field] ?? 3) - (priority[right.field] ?? 3))
        .map((error) => `Row ${error.row}: ${legacyMessages[error.field] || error.message}`),
      { dateFormatRequired: result.dateFormatRequired },
      'CSV validation failed',
    );
  }
  return result.rows;
}

module.exports = {
  DATE_FORMATS,
  inspectFile,
  normalizeHeader,
  parseCsv,
  parseDefaultFile,
  parseDate,
  parseMappedFile,
};
