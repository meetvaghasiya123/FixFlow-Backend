import mongoose from "mongoose";
import { env } from "./env.js";

let connectionPromise = null;

export async function connectDatabase() {
  // Reuse an already established connection.
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  // Reuse an ongoing connection attempt.
  if (!connectionPromise) {
    connectionPromise = mongoose
      .connect(env.MONGODB_URI, {
        serverSelectionTimeoutMS: 10000,
      })
      .then(() => {
        console.log("MongoDB connected successfully");
        return mongoose.connection;
      })
      .catch((error) => {
        // Allow a future request to retry the connection.
        connectionPromise = null;
        throw error;
      });
  }

  return connectionPromise;
}

export async function disconnectDatabase() {
  connectionPromise = null;
  await mongoose.disconnect();
}

// import mongoose from "mongoose";
// import { env } from "./env.js";

// export async function connectDatabase() {
//   await mongoose.connect(env.MONGODB_URI, {
//     serverSelectionTimeoutMS: 10000,
//   });

//   console.log("MongoDB connected successfully");
// }

// export async function disconnectDatabase() {
//   await mongoose.disconnect();
// }
