import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),

  PORT: z.coerce.number().int().min(1).max(65535).default(4000),

  MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),

  FRONTEND_URL: z.string().url(),

  SESSION_SECRET: z
    .string()
    .min(32, "SESSION_SECRET must be at least 32 characters"),

  RAZORPAY_KEY_ID: z.string().min(1).optional(),
  RAZORPAY_KEY_SECRET: z.string().min(1).optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().min(1).optional(),
});

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
  console.error("Invalid environment configuration:");
  console.error(parsedEnv.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsedEnv.data;

// import "dotenv/config";
// import { z } from "zod";

// const envSchema = z.object({
//   NODE_ENV: z
//     .enum(["development", "test", "production"])
//     .default("development"),

//   PORT: z.coerce.number().int().min(1).max(65535).default(4000),

//   MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),

//   FRONTEND_URL: z.string().url(),

//   SESSION_SECRET: z
//     .string()
//     .min(32, "SESSION_SECRET must be at least 32 characters"),
// });

// const parsedEnv = envSchema.safeParse(process.env);

// if (!parsedEnv.success) {
//   console.error("Invalid environment configuration:");
//   console.error(parsedEnv.error.flatten().fieldErrors);
//   process.exit(1);
// }

// export const env = parsedEnv.data;
