// import mongoose from "mongoose";

// import { env } from "../config/env.js";
// import { processPendingEmails } from "../services/emailDeliveryService.js";
// // import logger from "../utils/logger.js";

// const run = async () => {
//   try {
//     await mongoose.connect(env.MONGODB_URI);

//     const result = await processPendingEmails({ maxEmails: 25 });
//     return result;
//     // logger.info("Email delivery job completed.", result);
//   } catch (error) {
//     logger.error("Email delivery job failed.", {
//       message: error.message,
//     });

//     process.exitCode = 1;
//   } finally {
//     await mongoose.disconnect();
//   }
// };

// run();
