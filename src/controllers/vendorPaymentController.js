import {
  recordVendorPayment as recordVendorPaymentService,
  listInvoicePayments as listInvoicePaymentsService,
  listVendorPayments as listVendorPaymentsService,
  getVendorPayment as getVendorPaymentService,
  voidVendorPayment as voidVendorPaymentService,
} from "../services/vendorPaymentService.js";
import AppError from "../utils/AppError.js";

import { sendSuccess } from "../utils/apiResponse.js";

const getCompanyId = (req) => req.companyId || req.company?._id;

const getUserId = (req) =>
  req.membership?.userId || req.user?.userId || req.user?._id || req.user?.id;

// const requireCompanyId = (req) => {
//   const companyId = getCompanyId(req);

//   if (!companyId) {
//     const error = new Error("Company context is missing.");
//     error.statusCode = 403;
//     error.code = "COMPANY_CONTEXT_REQUIRED";
//     throw error;
//   }

//   return companyId;
// };

const requireCompanyId = (req) => {
  const companyId = req.companyId || req.company?._id;

  if (!companyId) {
    throw new AppError("Company context is missing.", {
      statusCode: 403,
      code: "COMPANY_CONTEXT_REQUIRED",
    });
  }

  return companyId;
};

const requireUserId = (req) => {
  const userId =
    req.membership?.userId || req.user?.userId || req.user?._id || req.user?.id;

  if (!userId) {
    throw new AppError("Authenticated user context is missing.", {
      statusCode: 401,
      code: "AUTHENTICATED_USER_REQUIRED",
    });
  }

  return userId;
};

// const requireUserId = (req) => {
//   const userId = getUserId(req);

//   if (!userId) {
//     const error = new Error("Authenticated user context is missing.");
//     error.statusCode = 401;
//     error.code = "AUTHENTICATED_USER_REQUIRED";
//     throw error;
//   }

//   return userId;
// };

export const recordVendorPayment = async (req, res) => {
  const result = await recordVendorPaymentService({
    companyId: requireCompanyId(req),
    userId: requireUserId(req),
    data: req.validated.body,
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: "Vendor payment recorded successfully.",
    data: result,
  });
};

export const listVendorPayments = async (req, res) => {
  const result = await listVendorPaymentsService({
    companyId: requireCompanyId(req),
    query: req.validated.query,
  });

  return sendSuccess(res, {
    message: "Vendor payments retrieved successfully.",
    data: result,
  });
};

export const getVendorPayment = async (req, res) => {
  const result = await getVendorPaymentService({
    companyId: requireCompanyId(req),
    paymentId: req.validated.params.paymentId,
  });

  return sendSuccess(res, {
    message: "Vendor payment retrieved successfully.",
    data: result,
  });
};

export const listInvoicePayments = async (req, res) => {
  const result = await listInvoicePaymentsService({
    companyId: requireCompanyId(req),
    invoiceId: req.validated.params.invoiceId,
    query: req.validated.query,
  });

  return sendSuccess(res, {
    message: "Invoice payment history retrieved successfully.",
    data: result,
  });
};

export const voidVendorPayment = async (req, res) => {
  const payment = await voidVendorPaymentService({
    companyId: requireCompanyId(req),
    userId: requireUserId(req),
    paymentId: req.validated.params.paymentId,
    reason: req.validated.body.reason,
  });

  return sendSuccess(res, {
    message: "Vendor payment voided successfully.",
    data: payment,
  });
};
