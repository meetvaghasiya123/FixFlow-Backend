import AppError from "../utils/AppError.js";

const COMPANY_ROLES = ["OWNER", "ADMIN", "MANAGER", "TECHNICIAN", "CUSTOMER"];

export function requireCompanyRole(...allowedRoles) {
  if (
    allowedRoles.length === 0 ||
    allowedRoles.some((role) => !COMPANY_ROLES.includes(role))
  ) {
    throw new Error("Invalid company role configuration.");
  }

  return function companyRoleAuthorization(req, res, next) {
    if (!req.membership) {
      return next(
        new AppError("Workspace authorization is required.", {
          statusCode: 500,
          code: "AUTHORIZATION_MIDDLEWARE_MISSING",
        }),
      );
    }

    if (!allowedRoles.includes(req.membership.role)) {
      return next(
        new AppError("You do not have permission to perform this action.", {
          statusCode: 403,
          code: "INSUFFICIENT_COMPANY_PERMISSIONS",
        }),
      );
    }

    return next();
  };
}
