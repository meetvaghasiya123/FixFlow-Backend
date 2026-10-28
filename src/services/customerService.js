import mongoose from "mongoose";

import Customer from "../models/Customer.js";
import Company from "../models/Company.js";
import AppError from "../utils/AppError.js";

function notFound() {
  return new AppError("Customer not found.", {
    statusCode: 404,
    code: "CUSTOMER_NOT_FOUND",
  });
}

async function assertActiveCompany(companyId) {
  const company = await Company.findOne({
    _id: companyId,
    status: "ACTIVE",
  })
    .select("_id")
    .lean();

  if (!company) {
    throw new AppError("Company not found.", {
      statusCode: 404,
      code: "COMPANY_NOT_FOUND",
    });
  }
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function createCustomer({ companyId, userId, input }) {
  await assertActiveCompany(companyId);

  const customer = await Customer.create({
    ...input,
    company: companyId,
    createdBy: userId,
    status: "ACTIVE",
  });

  return customer.toObject();
}

export async function listCustomers({
  companyId,
  page,
  limit,
  search,
  status,
}) {
  await assertActiveCompany(companyId);

  const filter = {
    company: companyId,
    status,
  };

  if (search) {
    const safeSearch = new RegExp(escapeRegex(search), "i");

    filter.$or = [
      { name: safeSearch },
      { email: safeSearch },
      { phone: safeSearch },
      { organization: safeSearch },
    ];
  }

  const skip = (page - 1) * limit;

  const [customers, totalItems] = await Promise.all([
    Customer.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),

    Customer.countDocuments(filter),
  ]);

  return {
    customers,
    pagination: {
      page,
      limit,
      totalItems,
      totalPages: Math.ceil(totalItems / limit),
      hasNextPage: page * limit < totalItems,
      hasPreviousPage: page > 1,
    },
  };
}

export async function getCustomerById({ companyId, customerId }) {
  await assertActiveCompany(companyId);

  const customer = await Customer.findOne({
    _id: customerId,
    company: companyId,
  }).lean();

  if (!customer) {
    throw notFound();
  }

  return customer;
}

export async function updateCustomer({ companyId, customerId, input }) {
  await assertActiveCompany(companyId);

  const customer = await Customer.findOneAndUpdate(
    {
      _id: customerId,
      company: companyId,
      status: "ACTIVE",
    },
    {
      $set: input,
    },
    {
      new: true,
      runValidators: true,
    },
  ).lean();

  if (!customer) {
    throw notFound();
  }

  return customer;
}

export async function archiveCustomer({ companyId, customerId }) {
  await assertActiveCompany(companyId);

  const customer = await Customer.findOneAndUpdate(
    {
      _id: customerId,
      company: companyId,
      status: "ACTIVE",
    },
    {
      $set: {
        status: "ARCHIVED",
        archivedAt: new Date(),
      },
    },
    {
      new: true,
      runValidators: true,
    },
  ).lean();

  if (!customer) {
    throw notFound();
  }

  return customer;
}

export async function restoreCustomer({ companyId, customerId }) {
  await assertActiveCompany(companyId);

  const customer = await Customer.findOneAndUpdate(
    {
      _id: customerId,
      company: companyId,
      status: "ARCHIVED",
    },
    {
      $set: {
        status: "ACTIVE",
      },
      $unset: {
        archivedAt: 1,
      },
    },
    {
      new: true,
      runValidators: true,
    },
  ).lean();

  if (!customer) {
    throw notFound();
  }

  return customer;
}
