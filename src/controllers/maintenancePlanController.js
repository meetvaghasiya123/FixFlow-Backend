import {
  createMaintenancePlan,
  listMaintenancePlans,
  getMaintenancePlan,
  updateMaintenancePlan,
  updateMaintenancePlanStatus,
} from "../services/maintenancePlanService.js";

import { sendSuccess } from "../utils/apiResponse.js";
import AppError from "../utils/AppError.js";

function getRequestContext(req) {
  if (!req.companyId || !req.membership?.userId) {
    throw new AppError("Authenticated company membership is required.", {
      statusCode: 401,
      code: "COMPANY_MEMBERSHIP_REQUIRED",
    });
  }

  return {
    companyId: req.companyId,
    userId: req.membership.userId,
    membership: req.membership,
  };
}

export async function createMaintenancePlanController(req, res, next) {
  try {
    const { companyId, userId } = getRequestContext(req);

    const plan = await createMaintenancePlan({
      companyId,
      userId,
      input: req.validated.body,
    });

    return sendSuccess(res, {
      statusCode: 201,
      message: "Preventive maintenance plan created successfully.",
      data: { plan },
    });
  } catch (error) {
    return next(error);
  }
}

export async function listMaintenancePlansController(req, res, next) {
  try {
    const { companyId } = getRequestContext(req);

    const result = await listMaintenancePlans({
      companyId,
      ...req.validated.query,
    });

    return sendSuccess(res, {
      message: "Maintenance plans retrieved successfully.",
      data: { plans: result.plans },
      meta: { pagination: result.pagination },
    });
  } catch (error) {
    return next(error);
  }
}

export async function getMaintenancePlanController(req, res, next) {
  try {
    const { companyId } = getRequestContext(req);

    const plan = await getMaintenancePlan({
      companyId,
      planId: req.validated.params.planId,
    });

    return sendSuccess(res, {
      message: "Maintenance plan retrieved successfully.",
      data: { plan },
    });
  } catch (error) {
    return next(error);
  }
}

export async function updateMaintenancePlanController(req, res, next) {
  try {
    const { companyId } = getRequestContext(req);

    const plan = await updateMaintenancePlan({
      companyId,
      planId: req.validated.params.planId,
      input: req.validated.body,
    });

    return sendSuccess(res, {
      message: "Maintenance plan updated successfully.",
      data: { plan },
    });
  } catch (error) {
    return next(error);
  }
}

export async function updateMaintenancePlanStatusController(req, res, next) {
  try {
    const { companyId, membership } = getRequestContext(req);

    const plan = await updateMaintenancePlanStatus({
      companyId,
      planId: req.validated.params.planId,
      status: req.validated.body.status,
      membership,
    });

    return sendSuccess(res, {
      message: "Maintenance plan status updated successfully.",
      data: { plan },
    });
  } catch (error) {
    return next(error);
  }
}

// import {
//   createMaintenancePlan,
//   listMaintenancePlans,
//   getMaintenancePlan,
//   updateMaintenancePlan,
//   updateMaintenancePlanStatus,
// } from "../services/maintenancePlanService.js";

// import { sendSuccess } from "../utils/apiResponse.js";

// export async function createMaintenancePlanController(req, res, next) {
//   try {
//     const plan = await createMaintenancePlan({
//       companyId: req.companyId,
//       userId: req.session.userId,
//       input: req.validated.body,
//     });

//     return sendSuccess(res, {
//       statusCode: 201,
//       message: "Preventive maintenance plan created successfully.",
//       data: { plan },
//     });
//   } catch (error) {
//     return next(error);
//   }
// }

// export async function listMaintenancePlansController(req, res, next) {
//   try {
//     const result = await listMaintenancePlans({
//       companyId: req.companyId,
//       ...req.validated.query,
//     });

//     return sendSuccess(res, {
//       message: "Maintenance plans retrieved successfully.",
//       data: { plans: result.plans },
//       meta: { pagination: result.pagination },
//     });
//   } catch (error) {
//     return next(error);
//   }
// }

// export async function getMaintenancePlanController(req, res, next) {
//   try {
//     const plan = await getMaintenancePlan({
//       companyId: req.companyId,
//       planId: req.validated.params.planId,
//     });

//     return sendSuccess(res, {
//       message: "Maintenance plan retrieved successfully.",
//       data: { plan },
//     });
//   } catch (error) {
//     return next(error);
//   }
// }

// export async function updateMaintenancePlanController(req, res, next) {
//   try {
//     const plan = await updateMaintenancePlan({
//       companyId: req.companyId,
//       planId: req.validated.params.planId,
//       input: req.validated.body,
//     });

//     return sendSuccess(res, {
//       message: "Maintenance plan updated successfully.",
//       data: { plan },
//     });
//   } catch (error) {
//     return next(error);
//   }
// }

// export async function updateMaintenancePlanStatusController(req, res, next) {
//   try {
//     const plan = await updateMaintenancePlanStatus({
//       companyId: req.companyId,
//       planId: req.validated.params.planId,
//       status: req.validated.body.status,
//       membership: req.membership,
//     });

//     return sendSuccess(res, {
//       message: "Maintenance plan status updated successfully.",
//       data: { plan },
//     });
//   } catch (error) {
//     return next(error);
//   }
// }
