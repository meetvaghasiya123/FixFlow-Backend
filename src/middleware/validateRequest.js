import AppError from "../utils/AppError.js";

export function validateRequest(schemas) {
  return (req, res, next) => {
    const validated = {};

    for (const key of ["body", "params", "query"]) {
      const schema = schemas[key];

      if (!schema) {
        continue;
      }

      const result = schema.safeParse(req[key]);

      if (!result.success) {
        const errors = result.error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
          code: issue.code,
        }));

        return next(
          new AppError("Request validation failed.", {
            statusCode: 400,
            code: "VALIDATION_ERROR",
            details: errors,
          }),
        );
      }

      validated[key] = result.data;
    }

    req.validated = validated;
    next();
  };
}
