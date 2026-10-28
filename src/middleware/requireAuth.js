import mongoose from "mongoose";
import AppError from "../utils/AppError.js";

export function requireAuth(req, res, next) {
  const userId =
    req.session?.userId ??
    req.session?.user?.userId ??
    req.session?.user?._id ??
    req.session?.user?.id;

  if (!userId || !mongoose.isValidObjectId(userId)) {
    return next(
      new AppError("Authentication required.", {
        statusCode: 401,
        code: "UNAUTHENTICATED",
      }),
    );
  }

  return next();
}

// import AppError from "../utils/AppError.js";

// export function requireAuth(req, res, next) {
//   if (!req.session?.userId) {
//     return next(
//       new AppError("Authentication required.", {
//         statusCode: 401,
//         code: "UNAUTHENTICATED",
//       }),
//     );
//   }

//   next();
// }
