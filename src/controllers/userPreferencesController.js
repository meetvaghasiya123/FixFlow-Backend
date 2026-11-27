import AppError from "../utils/AppError.js";
import { sendSuccess } from "../utils/apiResponse.js";

import {
  getUserPreferences,
  updateUserPreferences,
} from "../services/userPreferencesService.js";

export async function getUserPreferencesController(req, res, next) {
  try {
    const userId = req.session?.userId;

    if (!userId) {
      throw new AppError("Authentication required.", {
        statusCode: 401,
        code: "UNAUTHENTICATED",
      });
    }

    const preferences = await getUserPreferences({ userId });

    return sendSuccess(res, {
      message: "User preferences retrieved successfully.",
      data: { preferences },
    });
  } catch (error) {
    return next(error);
  }
}

export async function updateUserPreferencesController(req, res, next) {
  try {
    const userId = req.session?.userId;

    if (!userId) {
      throw new AppError("Authentication required.", {
        statusCode: 401,
        code: "UNAUTHENTICATED",
      });
    }

    const body = req.validated?.body;

    if (!body) {
      throw new AppError("Validated request body is missing.", {
        statusCode: 400,
        code: "INVALID_REQUEST_BODY",
      });
    }

    const preferences = await updateUserPreferences({
      userId,
      input: body,
    });

    return sendSuccess(res, {
      message: "User preferences updated successfully.",
      data: { preferences },
    });
  } catch (error) {
    return next(error);
  }
}
