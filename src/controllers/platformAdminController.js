import { sendSuccess } from "../utils/apiResponse.js";

import {
  listCompanies,
  getCompanyDetails,
  listCompanyMembers,
  setCompanyStatus,
  listPlans,
  createPlan,
  updatePlan,
  setPlanStatus,
  listPlatformSubscriptions,
} from "../services/platformAdminService.js";

import {
  getSupportOverview,
  listAllSupportTickets,
  getSupportTicketForAdmin,
  addAdminSupportReply,
  updateSupportTicketStatus,
  updateSupportTicketPriority,
  assignSupportTicket,
} from "../services/supportTicketService.js";

export const getCompanies = async (req, res, next) => {
  try {
    const data = await listCompanies(req.validated.query);

    return sendSuccess(res, {
      message: "Companies retrieved successfully.",
      data,
    });
  } catch (error) {
    next(error);
  }
};

export const getCompany = async (req, res, next) => {
  try {
    const data = await getCompanyDetails(req.validated.params.companyId);

    return sendSuccess(res, {
      message: "Company details retrieved successfully.",
      data,
    });
  } catch (error) {
    next(error);
  }
};

export const getCompanyMembers = async (req, res, next) => {
  try {
    const data = await listCompanyMembers(
      req.validated.params.companyId,
      req.validated.query,
    );

    return sendSuccess(res, {
      message: "Company members retrieved successfully.",
      data,
    });
  } catch (error) {
    next(error);
  }
};

export const suspendCompany = async (req, res, next) => {
  try {
    const data = await setCompanyStatus({
      companyId: req.validated.params.companyId,
      suspended: true,
      reason: req.validated.body.reason,
      req,
    });

    return sendSuccess(res, {
      message: "Company suspended successfully.",
      data,
    });
  } catch (error) {
    next(error);
  }
};

export const reactivateCompany = async (req, res, next) => {
  try {
    const data = await setCompanyStatus({
      companyId: req.validated.params.companyId,
      suspended: false,
      req,
    });

    return sendSuccess(res, {
      message: "Company reactivated successfully.",
      data,
    });
  } catch (error) {
    next(error);
  }
};

export const getPlans = async (req, res, next) => {
  try {
    const data = await listPlans({ includeInactive: true });

    return sendSuccess(res, {
      message: "Subscription plans retrieved successfully.",
      data,
    });
  } catch (error) {
    next(error);
  }
};

export const postPlan = async (req, res, next) => {
  try {
    const data = await createPlan({
      payload: req.validated.body,
      req,
    });

    return sendSuccess(res, {
      statusCode: 201,
      message: "Subscription plan created successfully.",
      data,
    });
  } catch (error) {
    next(error);
  }
};

export const patchPlan = async (req, res, next) => {
  try {
    const data = await updatePlan({
      planId: req.validated.params.planId,
      payload: req.validated.body,
      req,
    });

    return sendSuccess(res, {
      message: "Subscription plan updated successfully.",
      data,
    });
  } catch (error) {
    next(error);
  }
};

export const patchPlanStatus = async (req, res, next) => {
  try {
    const data = await setPlanStatus({
      planId: req.validated.params.planId,
      isActive: req.validated.body.isActive,
      req,
    });

    return sendSuccess(res, {
      message: "Subscription plan status updated successfully.",
      data,
    });
  } catch (error) {
    next(error);
  }
};

export const getSubscriptions = async (req, res, next) => {
  try {
    const data = await listPlatformSubscriptions(req.validated.query);

    return sendSuccess(res, {
      message: "Platform subscriptions retrieved successfully.",
      data,
    });
  } catch (error) {
    next(error);
  }
};

// Platform support management
export const getSupportDashboard = async (req, res, next) => {
  try {
    const data = await getSupportOverview();

    return sendSuccess(res, {
      message: "Support overview retrieved successfully.",
      data,
    });
  } catch (error) {
    next(error);
  }
};

export const getSupportTickets = async (req, res, next) => {
  try {
    const data = await listAllSupportTickets(req.validated.query);

    return sendSuccess(res, {
      message: "Support requests retrieved successfully.",
      data,
    });
  } catch (error) {
    next(error);
  }
};

export const getSupportTicket = async (req, res, next) => {
  try {
    const data = await getSupportTicketForAdmin(req.validated.params.ticketId);

    return sendSuccess(res, {
      message: "Support request retrieved successfully.",
      data,
    });
  } catch (error) {
    next(error);
  }
};

export const postSupportTicketReply = async (req, res, next) => {
  try {
    const data = await addAdminSupportReply({
      adminId: req.platformAdmin.userId,
      ticketId: req.validated.params.ticketId,
      message: req.validated.body.message,
    });

    return sendSuccess(res, {
      message: "Support reply submitted successfully.",
      data,
    });
  } catch (error) {
    next(error);
  }
};

export const patchSupportTicketStatus = async (req, res, next) => {
  try {
    const data = await updateSupportTicketStatus({
      ticketId: req.validated.params.ticketId,
      status: req.validated.body.status,
    });

    return sendSuccess(res, {
      message: "Support request status updated successfully.",
      data,
    });
  } catch (error) {
    next(error);
  }
};

export const patchSupportTicketPriority = async (req, res, next) => {
  try {
    const data = await updateSupportTicketPriority({
      ticketId: req.validated.params.ticketId,
      priority: req.validated.body.priority,
    });

    return sendSuccess(res, {
      message: "Support request priority updated successfully.",
      data,
    });
  } catch (error) {
    next(error);
  }
};

export const patchSupportTicketAssignment = async (req, res, next) => {
  try {
    const data = await assignSupportTicket({
      ticketId: req.validated.params.ticketId,
      assignedTo: req.validated.body.assignedTo,
    });

    return sendSuccess(res, {
      message: "Support request assignment updated successfully.",
      data,
    });
  } catch (error) {
    next(error);
  }
};
