const mongoose = require('mongoose');

async function connectDB() {
  const { MONGO_URI } = process.env;

  if (!MONGO_URI || MONGO_URI.startsWith('replace_with_')) {
    throw new Error('MONGO_URI must be configured with a valid MongoDB connection string');
  }

  await mongoose.connect(MONGO_URI);
  return mongoose.connection;
}

module.exports = connectDB;
