export function requestLogger(req, res, next) {
  const startedAt = Date.now();

  res.on("finish", () => {
    const logEntry = {
      timestamp: new Date().toISOString(),
      level: "info",
      requestId: req.requestId,
      method: req.method,
      path: req.originalUrl,
      statusCode: res.statusCode,
      durationMs: Date.now() - startedAt,
    };

    console.log(JSON.stringify(logEntry));
  });

  next();
}
