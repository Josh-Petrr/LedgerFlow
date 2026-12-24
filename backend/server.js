require('dotenv').config();
const cors = require('cors');
const express = require('express');
const morgan = require('morgan');
const connectDB = require('./config/db');
const authRoutes = require('./routes/authRoutes');
const uploadRoutes = require('./routes/uploadRoutes');
const matchRoutes = require('./routes/matchRoutes');
const exceptionRoutes = require('./routes/exceptionRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const companyRoutes = require('./routes/companyRoutes');
const { errorHandler, notFound } = require('./middleware/errorMiddleware');

const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));
app.use(morgan('dev'));
app.use('/api/auth', authRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/match', matchRoutes);
app.use('/api/exceptions', exceptionRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/company', companyRoutes);
app.use(notFound);
app.use(errorHandler);

async function startServer() {
  await connectDB();
  const port = Number(process.env.PORT) || 5000;
  return app.listen(port, () => {
    process.stdout.write(`LedgerFlow API listening on port ${port}\n`);
  });
}

if (require.main === module) {
  startServer().catch((error) => {
    process.stderr.write(`Server startup failed: ${error.message}\n`);
    process.exitCode = 1;
  });
}

module.exports = { app, startServer };
