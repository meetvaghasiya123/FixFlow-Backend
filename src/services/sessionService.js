import { sessionStore } from "../config/session.js";

export async function revokeUserSessions(userId) {
  const collection = sessionStore.collection;

  if (!collection) {
    throw new Error("Session store is not initialized.");
  }

  await collection.deleteMany({
    "session.userId": userId.toString(),
  });
}
