export function notFoundHandler(req, res, next) {
  return res.status(404).json({
    success: false,
    error: {
      code: "ROUTE_NOT_FOUND",
      message: "The requested API route does not exist.",
    },
    meta: {
      requestId: req.requestId,
    },
  });
}

export function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  let statusCode = err.statusCode ?? err.status;
  let code = err.code;
  let message = err.message;
  let details = err.details;

  // Mongoose document validation errors.
  if (err.name === "ValidationError") {
    statusCode = 400;
    code = "DATABASE_VALIDATION_ERROR";
    message = "The supplied data failed validation.";
    details = Object.values(err.errors ?? {}).map((item) => ({
      field: item.path,
      message: item.message,
    }));
  }

  // Invalid MongoDB ObjectId or other Mongoose cast failures.
  if (err.name === "CastError") {
    statusCode = 400;
    code = "INVALID_RESOURCE_IDENTIFIER";
    message = "One or more supplied identifiers are invalid.";
  }

  // Duplicate unique-index values.
  if (err.code === 11000) {
    statusCode = 409;
    code = "RESOURCE_CONFLICT";
    message = "A resource with the supplied unique value already exists.";
  }

  if (!Number.isInteger(statusCode) || statusCode < 400 || statusCode > 599) {
    statusCode = 500;
  }

  const isServerError = statusCode >= 500;

  if (isServerError) {
    console.error(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        level: "error",
        requestId: req.requestId,
        errorName: err.name,
        errorCode: typeof err.code === "string" ? err.code : undefined,
        message: err.message || "Unknown server error",
        stack: err.stack,
      }),
    );
  }

  const responseError = {
    code: isServerError
      ? "INTERNAL_SERVER_ERROR"
      : typeof code === "string"
        ? code
        : "REQUEST_ERROR",
    message: isServerError
      ? "An unexpected error occurred."
      : message || "The request could not be completed.",
  };

  if (!isServerError && Array.isArray(details)) {
    responseError.details = details;
  }

  return res.status(statusCode).json({
    success: false,
    error: responseError,
    meta: {
      requestId: req.requestId,
    },
  });
}

// export function notFoundHandler(req, res, next) {
//   res.status(404).json({
//     success: false,
//     error: {
//       code: "ROUTE_NOT_FOUND",
//       message: "The requested API route does not exist.",
//     },
//     meta: {
//       requestId: req.requestId,
//     },
//   });
// }

// export function errorHandler(err, req, res, next) {
//   if (res.headersSent) {
//     return next(err);
//   }

//   // Preserve valid HTTP status codes from application and Express errors.
//   const candidateStatus = err.statusCode ?? err.status;

//   const statusCode =
//     Number.isInteger(candidateStatus) &&
//     candidateStatus >= 400 &&
//     candidateStatus <= 599
//       ? candidateStatus
//       : 500;

//   const isServerError = statusCode >= 500;

//   // Log internal errors without exposing sensitive details to the client.
//   if (isServerError) {
//     console.error(
//       JSON.stringify({
//         timestamp: new Date().toISOString(),
//         level: "error",
//         requestId: req.requestId,
//         message: err.message || "Unknown server error",
//         stack: err.stack,
//       }),
//     );
//   }

//   const error = {
//     code: isServerError ? "INTERNAL_SERVER_ERROR" : err.code || "REQUEST_ERROR",
//     message: isServerError
//       ? "An unexpected error occurred."
//       : err.message || "The request could not be completed.",
//   };

//   if (!isServerError && Array.isArray(err.details)) {
//     error.details = err.details;
//   }

//   return res.status(statusCode).json({
//     success: false,
//     error,
//     meta: {
//       requestId: req.requestId,
//     },
//   });
// }
