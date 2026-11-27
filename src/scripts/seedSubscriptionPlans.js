import mongoose from "mongoose";

import { env } from "../config/env.js";
import SubscriptionPlan from "../models/SubscriptionPlan.js";

const plans = [
  {
    code: "NEWLY",
    name: "Newly",
    description:
      "A free plan for small teams getting started with maintenance management.",
    currency: "INR",
    pricePaise: 0,
    billingInterval: "MONTHLY",
    trialDays: 0,
    limits: {
      members: 2,
      assets: 5,
      workOrdersPerMonth: 25,
    },
    features: {
      preventiveMaintenance: true,
      inventoryManagement: true,
      advancedReports: true,
    },
    isActive: true,
    sortOrder: 0,
  },
  {
    code: "STARTER",
    name: "Starter",
    description: "Core maintenance and work-order management.",
    currency: "INR",
    pricePaise: 49900,
    billingInterval: "MONTHLY",
    trialDays: 7,
    limits: {
      members: 5,
      assets: 100,
      workOrdersPerMonth: 500,
    },
    features: {
      preventiveMaintenance: false,
      inventoryManagement: false,
      advancedReports: false,
    },
    isActive: true,
    sortOrder: 1,
  },
  {
    code: "BUSINESS",
    name: "Business",
    description: "Expanded maintenance and inventory capabilities.",
    currency: "INR",
    pricePaise: 99900,
    billingInterval: "MONTHLY",
    trialDays: 7,
    limits: {
      members: 20,
      assets: 1000,
      workOrdersPerMonth: 5000,
    },
    features: {
      preventiveMaintenance: true,
      inventoryManagement: true,
      advancedReports: false,
    },
    isActive: true,
    sortOrder: 2,
  },
  {
    code: "ENTERPRISE",
    name: "Enterprise",
    description: "Advanced reporting and higher usage limits.",
    currency: "INR",
    pricePaise: 249900,
    billingInterval: "MONTHLY",
    trialDays: 7,
    limits: {
      members: 100,
      assets: 10000,
      workOrdersPerMonth: 50000,
    },
    features: {
      preventiveMaintenance: true,
      inventoryManagement: true,
      advancedReports: true,
    },
    isActive: true,
    sortOrder: 3,
  },
];

const run = async () => {
  try {
    await mongoose.connect(env.MONGODB_URI);

    for (const plan of plans) {
      await SubscriptionPlan.updateOne(
        { code: plan.code },
        { $set: plan },
        { upsert: true, runValidators: true },
      );
    }

    console.info(`Seeded ${plans.length} subscription plans.`);
  } catch (error) {
    console.error("Subscription plan seeding failed:", error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
};

run();
