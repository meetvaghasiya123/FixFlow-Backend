import mongoose from "mongoose";
import User from "../models/User.js";
import { env } from "../config/env.js";

const email = process.env.PLATFORM_ADMIN_EMAIL?.trim().toLowerCase();

if (!email) {
  throw new Error("Set PLATFORM_ADMIN_EMAIL to the existing user's email.");
}

try {
  await mongoose.connect(env.MONGODB_URI);

  const user = await User.findOne({ email });

  if (!user) {
    throw new Error("No existing user was found for PLATFORM_ADMIN_EMAIL.");
  }

  user.platformRole = "PLATFORM_ADMIN";
  await user.save();

  console.log(`Platform administrator role granted to ${email}.`);
} catch (error) {
  console.error("Platform admin setup failed:", error.message);
  process.exitCode = 1;
} finally {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
