const express = require('express');
const { exportMatches, getMatchResults, runMatch } = require('../controllers/matchController');
const { protect } = require('../middleware/authMiddleware');

const router = express.Router();

router.post('/run', protect, runMatch);
router.get('/results', protect, getMatchResults);
router.get('/export', protect, exportMatches);

module.exports = router;
