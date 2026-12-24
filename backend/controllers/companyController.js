const ActivityLog = require('../models/ActivityLog');

async function getCompany(req, res) {
  return res.json({ company: req.user.company });
}

async function updateCompany(req, res, next) {
  try {
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    const currency = typeof req.body.currency === 'string' ? req.body.currency.trim().toUpperCase() : '';
    if (!name || name.length > 120) {
      return res.status(400).json({ message: 'Company name is required and must be 120 characters or fewer' });
    }
    if (!/^[A-Z]{3}$/.test(currency)) {
      return res.status(400).json({ message: 'Currency must be a three-letter code' });
    }

    req.user.company.name = name;
    req.user.company.currency = currency;
    await req.user.company.save();
    await ActivityLog.create({
      company: req.user.company._id,
      user: req.user._id,
      action: 'company_updated',
      entityType: 'Company',
      entityId: req.user.company._id,
      details: `Updated company profile to ${name} (${currency})`,
    });
    return res.json({ company: req.user.company });
  } catch (error) {
    return next(error);
  }
}

module.exports = { getCompany, updateCompany };
