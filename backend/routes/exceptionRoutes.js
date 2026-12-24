const express = require('express');
const {
  addExceptionNote,
  ignoreException,
  listExceptions,
  manualMatch,
} = require('../controllers/exceptionController');
const { protect } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(protect);
router.get('/', listExceptions);
router.put('/:id/ignore', ignoreException);
router.put('/:id/manual-match', manualMatch);
router.post('/:id/note', addExceptionNote);

module.exports = router;
