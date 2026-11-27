import AppError from "../utils/AppError.js";
import { sendSuccess } from "../utils/apiResponse.js";

import {
  createCompany,
  listMyCompanies,
  getCompanyForMember,
  selectCompanyForMember,
  listCompanyMembers,
  updateCompanySettings,
} from "../services/companyService.js";

import {
  acceptInvitation,
  acceptNewInvitation,
  createInvitation,
  listCompanyInvitations,
  resendCompanyInvitation,
  revokeCompanyInvitation,
} from "../services/invitationService.js";

import {
  removeCompanyMember,
  updateCompanyMemberRole,
} from "../services/membershipService.js";

export async function createCompanyController(req, res, next) {
  try {
    const body = req.validated?.body;

    if (!body) {
      throw new AppError("Validated request body is missing.", {
        statusCode: 400,
        code: "INVALID_REQUEST_BODY",
      });
    }

    if (!req.session?.userId) {
      throw new AppError("Authentication required.", {
        statusCode: 401,
        code: "UNAUTHENTICATED",
      });
    }

    const result = await createCompany({
      userId: req.session.userId,
      input: body,
    });

    return sendSuccess(res, {
      statusCode: 201,
      message: "Company created successfully.",
      data: result,
    });
  } catch (error) {
    return next(error);
  }
}

export async function listMyCompaniesController(req, res, next) {
  try {
    if (!req.session?.userId) {
      throw new AppError("Authentication required.", {
        statusCode: 401,
        code: "UNAUTHENTICATED",
      });
    }

    const companies = await listMyCompanies({
      userId: req.session.userId,
    });

    return sendSuccess(res, {
      message: "Companies retrieved successfully.",
      data: { companies },
    });
  } catch (error) {
    return next(error);
  }
}

export async function getCompanyDetailsController(req, res, next) {
  try {
    const userId = req.session?.userId;

    if (!userId) {
      throw new AppError("Authentication required.", {
        statusCode: 401,
        code: "UNAUTHENTICATED",
      });
    }

    const { companyId } = req.validated.params;

    const result = await getCompanyForMember({
      userId,
      companyId,
    });

    return sendSuccess(res, {
      message: "Company details retrieved successfully.",
      data: result,
    });
  } catch (error) {
    return next(error);
  }
}

export async function selectCompanyController(req, res, next) {
  try {
    const userId = req.session?.userId;

    if (!userId) {
      throw new AppError("Authentication required.", {
        statusCode: 401,
        code: "UNAUTHENTICATED",
      });
    }

    const { companyId } = req.validated.params;

    const result = await selectCompanyForMember({
      userId,
      companyId,
    });

    // Store the selected workspace in the server-side session.
    req.session.activeCompanyId = result.company.id;

    await new Promise((resolve, reject) => {
      req.session.save((error) => {
        if (error) {
          reject(error);
        } else {
          resolve();
        }
      });
    });

    return sendSuccess(res, {
      message: "Workspace selected successfully.",
      data: {
        activeCompanyId: req.session.activeCompanyId,
        company: result.company,
        membership: result.membership,
      },
    });
  } catch (error) {
    return next(error);
  }
}

export async function listCompanyMembersController(req, res, next) {
  try {
    const members = await listCompanyMembers({
      companyId: req.companyId,
    });

    return sendSuccess(res, {
      message: "Company members retrieved successfully.",
      data: {
        members,
        total: members.length,
      },
    });
  } catch (error) {
    return next(error);
  }
}

export async function createInvitationController(req, res, next) {
  try {
    const invitation = await createInvitation({
      companyId: req.companyId,
      inviterId: req.session.userId,
      inviterRole: req.membership.role,
      email: req.validated.body.email,
      role: req.validated.body.role,
    });

    return sendSuccess(res, {
      statusCode: 201,
      message: "Invitation sent successfully.",
      data: { invitation },
    });
  } catch (error) {
    return next(error);
  }
}

// Existing FixFlow account acceptance.
// The user must already be authenticated.
export async function acceptInvitationController(req, res, next) {
  try {
    if (!req.session?.userId) {
      throw new AppError("Authentication required.", {
        statusCode: 401,
        code: "UNAUTHENTICATED",
      });
    }

    const result = await acceptInvitation({
      userId: req.session.userId,
      token: req.validated.body.token,
    });

    return sendSuccess(res, {
      message: "Invitation accepted successfully.",
      data: result,
    });
  } catch (error) {
    return next(error);
  }
}

// New FixFlow account acceptance.
// This is a public endpoint protected by CSRF and rate limiting
// at the route level. The invitee supplies their full name.
export async function acceptNewInvitationController(req, res, next) {
  try {
    const { token, fullName } = req.validated.body;

    const result = await acceptNewInvitation({
      token,
      fullName,
    });

    return sendSuccess(res, {
      statusCode: 201,
      message:
        "Invitation accepted successfully. Sign in using your email and temporary password.",
      data: result,
    });
  } catch (error) {
    return next(error);
  }
}

export async function listCompanyInvitationsController(req, res, next) {
  try {
    const invitations = await listCompanyInvitations({
      companyId: req.companyId,
    });

    return sendSuccess(res, {
      message: "Company invitations retrieved successfully.",
      data: {
        invitations,
        total: invitations.length,
      },
    });
  } catch (error) {
    return next(error);
  }
}

export async function revokeCompanyInvitationController(req, res, next) {
  try {
    const invitation = await revokeCompanyInvitation({
      companyId: req.companyId,
      invitationId: req.validated.params.invitationId,
    });

    return sendSuccess(res, {
      message: "Invitation revoked successfully.",
      data: { invitation },
    });
  } catch (error) {
    return next(error);
  }
}

export async function resendCompanyInvitationController(req, res, next) {
  try {
    const invitation = await resendCompanyInvitation({
      companyId: req.companyId,
      invitationId: req.validated.params.invitationId,
    });

    return sendSuccess(res, {
      message: "Invitation resent successfully.",
      data: { invitation },
    });
  } catch (error) {
    return next(error);
  }
}

export async function updateCompanyMemberRoleController(req, res, next) {
  try {
    const result = await updateCompanyMemberRole({
      companyId: req.companyId,
      membershipId: req.validated.params.membershipId,
      actorId: req.session.userId,
      actorRole: req.membership.role,
      newRole: req.validated.body.role,
    });

    return sendSuccess(res, {
      message: "Member role updated successfully.",
      data: { membership: result },
    });
  } catch (error) {
    return next(error);
  }
}

export async function removeCompanyMemberController(req, res, next) {
  try {
    const result = await removeCompanyMember({
      companyId: req.companyId,
      membershipId: req.validated.params.membershipId,
      actorId: req.session.userId,
      actorRole: req.membership.role,
    });

    return sendSuccess(res, {
      message: "Company member removed successfully.",
      data: { membership: result },
    });
  } catch (error) {
    return next(error);
  }
}

export async function updateCompanySettingsController(req, res, next) {
  try {
    const body = req.validated?.body;

    if (!body) {
      throw new AppError("Validated request body is missing.", {
        statusCode: 400,
        code: "INVALID_REQUEST_BODY",
      });
    }

    const result = await updateCompanySettings({
      companyId: req.companyId,
      input: body,
    });

    return sendSuccess(res, {
      message: "Workspace settings updated successfully.",
      data: result,
    });
  } catch (error) {
    return next(error);
  }
}

export async function getCurrentCompanyController(req, res, next) {
  try {
    const userId = req.session?.userId;

    if (!userId) {
      throw new AppError("Authentication required.", {
        statusCode: 401,
        code: "UNAUTHENTICATED",
      });
    }

    const result = await getCompanyForMember({
      userId,
      companyId: req.companyId,
    });

    return sendSuccess(res, {
      message: "Current workspace retrieved successfully.",
      data: result,
    });
  } catch (error) {
    return next(error);
  }
}
