import session from "express-session";
import MongoStore from "connect-mongo";

import { env } from "./env.js";

const isProduction = env.NODE_ENV === "production";

export const sessionStore = MongoStore.create({
  mongoUrl: env.MONGODB_URI,
  collectionName: "sessions",
  ttl: 60 * 60 * 24 * 7,
  autoRemove: "native",
});

export const sessionMiddleware = session({
  name: isProduction ? "__Host-fixflow.sid" : "fixflow.sid",

  secret: env.SESSION_SECRET,

  store: sessionStore,

  resave: false,
  saveUninitialized: false,
  rolling: false,

  cookie: {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? "none" : "lax",
    path: "/",
    maxAge: 1000 * 60 * 60 * 24 * 7,
  },
});

// cookie: {
//   httpOnly: true,
//   secure: isProduction,
//   // sameSite: "lax",
//   sameSite: "none",
//   path: "/",
//   maxAge: 1000 * 60 * 60 * 24 * 7,
// },
