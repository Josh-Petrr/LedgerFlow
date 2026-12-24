function notFound(req, res, next) {
  const error = new Error(`Route not found: ${req.method} ${req.originalUrl}`);
  error.statusCode = 404;
  next(error);
}

function errorHandler(error, req, res, next) {
  const uploadStatusCode =
    error.name === 'MulterError'
      ? error.code === 'LIMIT_FILE_SIZE'
        ? 413
        : 400
      : undefined;
  const statusCode =
    error.statusCode ||
    uploadStatusCode ||
    (res.statusCode >= 400 ? res.statusCode : 500);
  const message = statusCode === 500 ? 'Internal server error' : error.message;

  if (statusCode === 500) {
    req.log?.error?.(error);
  }

  res.status(statusCode).json({ message });
}

module.exports = { notFound, errorHandler };
