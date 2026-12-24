const express = require('express');
const { getCompany, updateCompany } = require('../controllers/companyController');
const { protect } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(protect);
router.get('/', getCompany);
router.put('/', updateCompany);

module.exports = router;
