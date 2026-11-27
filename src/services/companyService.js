import mongoose from "mongoose";

import Company from "../models/Company.js";
import Membership from "../models/Membership.js";
import User from "../models/User.js";
import AppError from "../utils/AppError.js";

function createSlug(name) {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
}

export async function createCompany({ userId, input }) {
  const user = await User.findById(userId).select("_id status emailVerifiedAt");

  if (!user || user.status !== "ACTIVE" || !user.emailVerifiedAt) {
    throw new AppError(
      "An active, email-verified account is required to create a company.",
      {
        statusCode: 403,
        code: "EMAIL_VERIFICATION_REQUIRED",
      },
    );
  }

  const slug = input.slug || createSlug(input.name);

  if (!slug) {
    throw new AppError(
      "A valid company slug could not be generated. Provide a different company name.",
      {
        statusCode: 400,
        code: "INVALID_COMPANY_SLUG",
      },
    );
  }

  const mongoSession = await mongoose.startSession();

  let createdCompany;

  try {
    await mongoSession.withTransaction(async () => {
      const [company] = await Company.create(
        [
          {
            name: input.name,
            slug,
            createdBy: user._id,
            timezone: input.timezone || "UTC",
            settings: {
              defaultCurrency: input.defaultCurrency || "INR",
            },
          },
        ],
        { session: mongoSession },
      );

      await Membership.create(
        [
          {
            user: user._id,
            company: company._id,
            role: "OWNER",
            status: "ACTIVE",
            joinedAt: new Date(),
          },
        ],
        { session: mongoSession },
      );

      createdCompany = company;
    });

    return {
      company: {
        id: createdCompany._id.toString(),
        name: createdCompany.name,
        slug: createdCompany.slug,
        status: createdCompany.status,
        timezone: createdCompany.timezone,
        settings: createdCompany.settings,
        createdAt: createdCompany.createdAt,
      },
      membership: {
        role: "OWNER",
        status: "ACTIVE",
      },
    };
  } catch (error) {
    if (error.code === 11000 && error.keyPattern?.slug) {
      throw new AppError(
        "This company slug is already in use. Choose a different slug.",
        {
          statusCode: 409,
          code: "COMPANY_SLUG_ALREADY_EXISTS",
        },
      );
    }

    throw error;
  } finally {
    await mongoSession.endSession();
  }
}

export async function listMyCompanies({ userId }) {
  const user = await User.findById(userId).select("_id status emailVerifiedAt");

  if (!user || user.status !== "ACTIVE" || !user.emailVerifiedAt) {
    throw new AppError("Authentication required.", {
      statusCode: 401,
      code: "UNAUTHENTICATED",
    });
  }

  const memberships = await Membership.find({
    user: user._id,
    status: "ACTIVE",
  })
    .populate({
      path: "company",
      match: { status: "ACTIVE" },
      select: "name slug status timezone settings createdAt",
    })
    .sort({ createdAt: -1 })
    .lean();

  return memberships
    .filter((membership) => membership.company)
    .map((membership) => ({
      company: {
        id: membership.company._id.toString(),
        name: membership.company.name,
        slug: membership.company.slug,
        status: membership.company.status,
        timezone: membership.company.timezone,
        settings: membership.company.settings,
        createdAt: membership.company.createdAt,
      },
      membership: {
        role: membership.role,
        status: membership.status,
        joinedAt: membership.joinedAt,
      },
    }));
}

export async function getCompanyForMember({ userId, companyId }) {
  const membership = await Membership.findOne({
    user: userId,
    company: companyId,
    status: "ACTIVE",
  })
    .populate({
      path: "company",
      match: { status: "ACTIVE" },
      select: "name slug status timezone settings createdAt",
    })
    .lean();

  // Use 404 for both cases to avoid exposing companies
  // the current user is not allowed to access.
  if (!membership || !membership.company) {
    throw new AppError("Company not found.", {
      statusCode: 404,
      code: "COMPANY_NOT_FOUND",
    });
  }

  return {
    company: {
      id: membership.company._id.toString(),
      name: membership.company.name,
      slug: membership.company.slug,
      status: membership.company.status,
      timezone: membership.company.timezone,
      settings: membership.company.settings,
      createdAt: membership.company.createdAt,
    },
    membership: {
      role: membership.role,
      status: membership.status,
      joinedAt: membership.joinedAt,
    },
  };
}

export async function selectCompanyForMember({ userId, companyId }) {
  // Reuse the membership and company status checks.
  const result = await getCompanyForMember({ userId, companyId });

  return result;
}

export async function listCompanyMembers({ companyId }) {
  const memberships = await Membership.find({
    company: companyId,
    status: { $in: ["ACTIVE", "SUSPENDED"] },
  })
    .populate({
      path: "user",
      select: "fullName email status emailVerifiedAt createdAt",
    })
    .sort({ createdAt: 1 })
    .lean();

  return memberships
    .filter((membership) => membership.user)
    .map((membership) => ({
      membershipId: membership._id.toString(),

      user: {
        id: membership.user._id.toString(),
        fullName: membership.user.fullName,
        email: membership.user.email,
        status: membership.user.status,
        emailVerified: Boolean(membership.user.emailVerifiedAt),
      },

      role: membership.role,
      status: membership.status,
      joinedAt: membership.joinedAt,
      createdAt: membership.createdAt,
    }));
}

export async function updateCompanySettings({ companyId, input }) {
  const company = await Company.findOne({
    _id: companyId,
    status: "ACTIVE",
  });

  if (!company) {
    throw new AppError("Company not found.", {
      statusCode: 404,
      code: "COMPANY_NOT_FOUND",
    });
  }

  // Only update fields explicitly provided by the client.
  if (input.name !== undefined) {
    company.name = input.name;
  }

  if (input.slug !== undefined) {
    company.slug = input.slug;
  }

  if (input.timezone !== undefined) {
    company.timezone = input.timezone;
  }

  if (input.defaultCurrency !== undefined) {
    company.settings.defaultCurrency = input.defaultCurrency;
  }

  try {
    await company.save();
  } catch (error) {
    if (error.code === 11000 && error.keyPattern?.slug) {
      throw new AppError(
        "This workspace URL is already in use. Choose another slug.",
        {
          statusCode: 409,
          code: "COMPANY_SLUG_ALREADY_EXISTS",
        },
      );
    }

    throw error;
  }

  return {
    company: {
      id: company._id.toString(),
      name: company.name,
      slug: company.slug,
      status: company.status,
      timezone: company.timezone,
      settings: company.settings,
      createdAt: company.createdAt,
      updatedAt: company.updatedAt,
    },
  };
}
