const express = require('express');
const multer = require('multer');
const {
  confirmImport,
  createImportTemplate,
  listImportTemplates,
  previewImport,
  uploadBankStatement,
  uploadInvoices,
  validateImport,
} = require('../controllers/uploadController');
const { protect } = require('../middleware/authMiddleware');

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter(req, file, callback) {
    if (!/\.(csv|xlsx)$/i.test(file.originalname)) {
      const error = new Error('Only CSV and XLSX files are supported');
      error.statusCode = 400;
      return callback(error);
    }
    return callback(null, true);
  },
});

router.use(protect);
router.get('/templates', listImportTemplates);
router.post('/templates', createImportTemplate);
router.post('/preview/:kind', upload.single('file'), previewImport);
router.post('/validate/:kind', upload.single('file'), validateImport);
router.post('/confirm/:kind', upload.single('file'), confirmImport);
router.post('/bank-statement', upload.single('file'), uploadBankStatement);
router.post('/invoices', upload.single('file'), uploadInvoices);

module.exports = router;
