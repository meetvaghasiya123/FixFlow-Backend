import AppError from "../utils/AppError.js";
import { sendSuccess } from "../utils/apiResponse.js";

import {
  createCompany,
  getCompanyForMember,
} from "../services/companyService.js";

const saveSession = (session) =>
  new Promise((resolve, reject) => {
    session.save((error) => {
      if (error) {
        reject(error);
        return;
      }

      resolve();
    });
  });

//  Create the user's first company during onboarding.
//  Requires a valid temporary onboarding session.
export async function createOnboardingCompany(req, res, next) {
  try {
    const userId = req.onboardingUserId;

    if (!userId) {
      throw new AppError("Onboarding user could not be identified.", {
        statusCode: 401,
        code: "ONBOARDING_SESSION_INVALID",
      });
    }

    if (!req.validated?.body) {
      throw new AppError("Validated request body is missing.", {
        statusCode: 400,
        code: "VALIDATION_ERROR",
      });
    }

    // If a company was already created in this onboarding session,
    // return that company instead of creating another one.
    if (req.session.onboardingCompanyId) {
      const existingCompany = await getCompanyForMember({
        userId,
        companyId: req.session.onboardingCompanyId,
      });

      return sendSuccess(res, {
        message: "Your onboarding company already exists.",
        data: existingCompany,
      });
    }

    const result = await createCompany({
      userId,
      input: req.validated.body,
    });

    const companyId = result.company?.id
      ? String(result.company.id)
      : result.company?._id?.toString();

    if (!companyId) {
      throw new AppError(
        "Company was created, but its ID could not be resolved.",
        {
          statusCode: 500,
          code: "COMPANY_CREATION_FAILED",
        },
      );
    }

    // Bind the company to this onboarding session.
    // Also select it as the active workspace.
    req.session.onboardingCompanyId = companyId;
    req.session.activeCompanyId = companyId;

    await saveSession(req.session);

    return sendSuccess(res, {
      statusCode: 201,
      message: "Company created successfully.",
      data: result,
    });
  } catch (error) {
    return next(error);
  }
}

//  Retrieve the company created during onboarding.
export async function getOnboardingCompany(req, res, next) {
  try {
    const userId = req.onboardingUserId;

    const onboardingCompanyId = req.session.onboardingCompanyId;
    const activeCompanyId = req.session.activeCompanyId;

    if (!onboardingCompanyId || !activeCompanyId) {
      throw new AppError("Create your company before continuing onboarding.", {
        statusCode: 400,
        code: "ONBOARDING_COMPANY_REQUIRED",
      });
    }

    // Ensure the active workspace is the company created
    // in this particular onboarding session.
    if (String(activeCompanyId) !== String(onboardingCompanyId)) {
      throw new AppError(
        "The selected workspace does not match your onboarding company.",
        {
          statusCode: 403,
          code: "ONBOARDING_COMPANY_MISMATCH",
        },
      );
    }

    const result = await getCompanyForMember({
      userId,
      companyId: onboardingCompanyId,
    });

    return sendSuccess(res, {
      message: "Onboarding company retrieved successfully.",
      data: result,
    });
  } catch (error) {
    return next(error);
  }
}
