import {
  createCustomer,
  listCustomers,
  getCustomerById,
  updateCustomer,
  archiveCustomer,
  restoreCustomer,
} from "../services/customerService.js";

import { sendSuccess } from "../utils/apiResponse.js";

export async function createCustomerController(req, res, next) {
  try {
    const customer = await createCustomer({
      companyId: req.companyId,
      userId: req.session.userId,
      input: req.validated.body,
    });

    return sendSuccess(res, {
      statusCode: 201,
      message: "Customer created successfully.",
      data: { customer },
    });
  } catch (error) {
    return next(error);
  }
}

export async function listCustomersController(req, res, next) {
  try {
    const result = await listCustomers({
      companyId: req.companyId,
      ...req.validated.query,
    });

    return sendSuccess(res, {
      message: "Customers retrieved successfully.",
      data: { customers: result.customers },
      meta: { pagination: result.pagination },
    });
  } catch (error) {
    return next(error);
  }
}

export async function getCustomerController(req, res, next) {
  try {
    const customer = await getCustomerById({
      companyId: req.companyId,
      customerId: req.validated.params.customerId,
    });

    return sendSuccess(res, {
      message: "Customer retrieved successfully.",
      data: { customer },
    });
  } catch (error) {
    return next(error);
  }
}

export async function updateCustomerController(req, res, next) {
  try {
    const customer = await updateCustomer({
      companyId: req.companyId,
      customerId: req.validated.params.customerId,
      input: req.validated.body,
    });

    return sendSuccess(res, {
      message: "Customer updated successfully.",
      data: { customer },
    });
  } catch (error) {
    return next(error);
  }
}

export async function archiveCustomerController(req, res, next) {
  try {
    const customer = await archiveCustomer({
      companyId: req.companyId,
      customerId: req.validated.params.customerId,
    });

    return sendSuccess(res, {
      message: "Customer archived successfully.",
      data: { customer },
    });
  } catch (error) {
    return next(error);
  }
}

export async function restoreCustomerController(req, res, next) {
  try {
    const customer = await restoreCustomer({
      companyId: req.companyId,
      customerId: req.validated.params.customerId,
    });

    return sendSuccess(res, {
      message: "Customer restored successfully.",
      data: { customer },
    });
  } catch (error) {
    return next(error);
  }
}
