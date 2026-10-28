import { COMPANY_PERMISSIONS } from "../config/companyPermissions.js";
import AppError from "../utils/AppError.js";

export function requireCompanyPermission(permission) {
  const validPermission = Object.values(COMPANY_PERMISSIONS).some(
    (permissions) => permissions.includes(permission),
  );

  if (!validPermission) {
    throw new Error(`Invalid company permission: ${permission}`);
  }

  return function companyPermissionAuthorization(req, res, next) {
    const role = req.membership?.role;

    if (!role) {
      return next(
        new AppError("Workspace authorization is required.", {
          statusCode: 500,
          code: "AUTHORIZATION_MIDDLEWARE_MISSING",
        }),
      );
    }

    const permissions = COMPANY_PERMISSIONS[role] ?? [];

    if (!permissions.includes(permission)) {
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
