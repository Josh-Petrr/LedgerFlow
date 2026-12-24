const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { validationResult } = require('express-validator');
const Company = require('../models/Company');
const User = require('../models/User');

function signToken(userId) {
  return jwt.sign({ sub: userId.toString() }, process.env.JWT_SECRET, { expiresIn: '1d' });
}

function requireJwtSecret() {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.startsWith('replace_with_')) {
    throw new Error('JWT_SECRET must be configured with a secure random value');
  }
}

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    company: user.company,
  };
}

function validateRequest(req, res) {
  const errors = validationResult(req);
  if (errors.isEmpty()) return true;
  res.status(400).json({ message: 'Validation failed', errors: errors.array() });
  return false;
}

async function register(req, res, next) {
  try {
    if (!validateRequest(req, res)) return;
    requireJwtSecret();

    const { name, email, password, companyName } = req.body;
    const normalizedEmail = email.toLowerCase();
    if (await User.exists({ email: normalizedEmail })) {
      return res.status(409).json({ message: 'An account with this email already exists' });
    }

    const company = await Company.findOneAndUpdate(
      {},
      { $setOnInsert: { name: companyName.trim(), currency: 'USD' } },
      { new: true, upsert: true, setDefaultsOnInsert: true },
    );
    const userCount = await User.countDocuments({ company: company._id });
    const user = await User.create({
      name,
      email: normalizedEmail,
      password,
      role: userCount === 0 ? 'admin' : 'accountant',
      company: company._id,
    });

    if (userCount === 0) {
      company.createdBy = user._id;
      await company.save();
    }

    return res.status(201).json({ token: signToken(user._id), user: publicUser(user) });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: 'An account with this email already exists' });
    }
    return next(error);
  }
}

async function login(req, res, next) {
  try {
    if (!validateRequest(req, res)) return;
    requireJwtSecret();

    const user = await User.findOne({ email: req.body.email.toLowerCase() })
      .select('+password')
      .populate('company')
      .exec();
    if (!user || !(await bcrypt.compare(req.body.password, user.password))) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    return res.json({ token: signToken(user._id), user: publicUser(user) });
  } catch (error) {
    return next(error);
  }
}

async function getMe(req, res) {
  return res.json({ user: publicUser(req.user) });
}

module.exports = { register, login, getMe };
