import { sendSuccess } from "../utils/apiResponse.js";

import {
  createSupplierInvoice,
  getSupplierInvoice,
  listInvoicePayments,
  listSupplierInvoices,
  postSupplierInvoice,
  recordVendorPayment,
  voidSupplierInvoice,
} from "../services/vendorInvoiceService.js";

const getUserId = (req) =>
  req.session?.userId ||
  req.session?.user?._id ||
  req.session?.user?.id ||
  req.user?._id ||
  req.user?.id;

export const createSupplierInvoiceController = async (req, res, next) => {
  try {
    const invoice = await createSupplierInvoice({
      companyId: req.companyId,
      userId: getUserId(req),
      data: req.validated.body,
    });

    return sendSuccess(res, {
      statusCode: 201,
      message: "Supplier invoice created successfully.",
      data: { invoice },
    });
  } catch (error) {
    next(error);
  }
};

export const listSupplierInvoicesController = async (req, res, next) => {
  try {
    const result = await listSupplierInvoices({
      companyId: req.companyId,
      query: req.validated.query,
    });

    return sendSuccess(res, {
      message: "Supplier invoices retrieved successfully.",
      data: { invoices: result.invoices },
      meta: { pagination: result.pagination },
    });
  } catch (error) {
    next(error);
  }
};

export const getSupplierInvoiceController = async (req, res, next) => {
  try {
    const invoice = await getSupplierInvoice({
      companyId: req.companyId,
      invoiceId: req.validated.params.invoiceId,
    });

    return sendSuccess(res, {
      message: "Supplier invoice retrieved successfully.",
      data: { invoice },
    });
  } catch (error) {
    next(error);
  }
};

export const postSupplierInvoiceController = async (req, res, next) => {
  try {
    const invoice = await postSupplierInvoice({
      companyId: req.companyId,
      userId: getUserId(req),
      invoiceId: req.validated.params.invoiceId,
    });

    return sendSuccess(res, {
      message: "Supplier invoice posted successfully.",
      data: { invoice },
    });
  } catch (error) {
    next(error);
  }
};

export const voidSupplierInvoiceController = async (req, res, next) => {
  try {
    const invoice = await voidSupplierInvoice({
      companyId: req.companyId,
      userId: getUserId(req),
      invoiceId: req.validated.params.invoiceId,
      reason: req.validated.body.reason,
    });

    return sendSuccess(res, {
      message: "Supplier invoice voided successfully.",
      data: { invoice },
    });
  } catch (error) {
    next(error);
  }
};

export const recordVendorPaymentController = async (req, res, next) => {
  try {
    const result = await recordVendorPayment({
      companyId: req.companyId,
      userId: getUserId(req),
      invoiceId: req.validated.params.invoiceId,
      data: req.validated.body,
    });

    return sendSuccess(res, {
      statusCode: 201,
      message: "Vendor payment recorded successfully.",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const listInvoicePaymentsController = async (req, res, next) => {
  try {
    const result = await listInvoicePayments({
      companyId: req.companyId,
      invoiceId: req.validated.params.invoiceId,
      query: req.validated.query,
    });

    return sendSuccess(res, {
      message: "Vendor payment history retrieved successfully.",
      data: {
        invoice: result.invoice,
        payments: result.payments,
      },
      meta: { pagination: result.pagination },
    });
  } catch (error) {
    next(error);
  }
};
