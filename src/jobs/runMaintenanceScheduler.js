import mongoose from "mongoose";
import { env } from "../config/env.js";
import { runDueMaintenancePlans } from "../services/maintenanceSchedulerService.js";

async function main() {
  if (!env.MONGODB_URI) {
    throw new Error("MongoDB connection string is not configured.");
  }

  await mongoose.connect(env.MONGODB_URI);

  const result = await runDueMaintenancePlans({
    now: new Date(),
    batchSize: 100,
  });

  console.log(
    JSON.stringify(
      {
        job: "maintenance-scheduler",
        finishedAt: new Date().toISOString(),
        ...result,
      },
      null,
      2,
    ),
  );

  if (result.failed > 0) {
    process.exitCode = 1;
  }
}

main()
  .catch((error) => {
    console.error("Maintenance scheduler failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect().catch(() => {});
  });
