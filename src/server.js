import app from "./app.js";
import { env } from "./config/env.js";
import { connectDatabase, disconnectDatabase } from "./config/database.js";

let server;

async function startServer() {
  try {
    await connectDatabase();

    server = app.listen(env.PORT, () => {
      console.log(`FixFlow API running on port ${env.PORT}`);
      console.log(`Environment: ${env.NODE_ENV}`);
    });
  } catch (error) {
    console.error("Failed to start FixFlow:", error.message);
    process.exitCode = 1;
  }
}

async function shutdown(signal) {
  console.log(`${signal} received. Shutting down FixFlow...`);

  if (server) {
    server.close(async (error) => {
      try {
        await disconnectDatabase();

        if (error) {
          console.error("Server shutdown error:", error);
          process.exitCode = 1;
        }
      } catch (dbError) {
        console.error("Database shutdown error:", dbError);
        process.exitCode = 1;
      }
    });
  } else {
    await disconnectDatabase();
  }
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

await startServer();

// import "dotenv/config";

// import app from "./app.js";
// import connectDB from "./config/database.js";

// const PORT = process.env.PORT || 4000;

// const startServer = async () => {
//   try {
//     await connectDB();

//     app.listen(PORT, () => {
//       console.log(`FixFlow backend running on port ${PORT}`);
//     });
//   } catch (error) {
//     console.error("Failed to start FixFlow:", error.message);
//     process.exit(1);
//   }
// };

// startServer();
