import User from "../models/User.js";
import AppError from "../utils/AppError.js";

const DEFAULT_PREFERENCES = {
  language: "en",
  timezone: "Asia/Kolkata",
  dateFormat: "DD/MM/YYYY",
  timeFormat: "12h",
  theme: "system",
  dashboardLandingPage: "dashboard",
};

const toPublicPreferences = (preferences = {}) => ({
  language: preferences.language ?? DEFAULT_PREFERENCES.language,
  timezone: preferences.timezone ?? DEFAULT_PREFERENCES.timezone,
  dateFormat: preferences.dateFormat ?? DEFAULT_PREFERENCES.dateFormat,
  timeFormat: preferences.timeFormat ?? DEFAULT_PREFERENCES.timeFormat,
  theme: preferences.theme ?? DEFAULT_PREFERENCES.theme,
  dashboardLandingPage:
    preferences.dashboardLandingPage ??
    DEFAULT_PREFERENCES.dashboardLandingPage,
});

const validateTimezone = (timezone) => {
  try {
    new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
    }).format();

    return true;
  } catch {
    return false;
  }
};

export async function getUserPreferences({ userId }) {
  const user = await User.findOne({
    _id: userId,
    status: "ACTIVE",
  }).select("preferences");

  if (!user) {
    throw new AppError("User account was not found.", {
      statusCode: 404,
      code: "USER_NOT_FOUND",
    });
  }

  return toPublicPreferences(
    user.preferences?.toObject?.() ?? user.preferences,
  );
}

export async function updateUserPreferences({ userId, input }) {
  if (input.timezone !== undefined && !validateTimezone(input.timezone)) {
    throw new AppError("Please provide a valid time zone.", {
      statusCode: 400,
      code: "INVALID_TIMEZONE",
    });
  }

  const updateFields = {};

  for (const [key, value] of Object.entries(input)) {
    updateFields[`preferences.${key}`] = value;
  }

  const user = await User.findOneAndUpdate(
    {
      _id: userId,
      status: "ACTIVE",
    },
    {
      $set: updateFields,
    },
    {
      new: true,
      runValidators: true,
    },
  ).select("preferences");

  if (!user) {
    throw new AppError("User account was not found.", {
      statusCode: 404,
      code: "USER_NOT_FOUND",
    });
  }

  return toPublicPreferences(
    user.preferences?.toObject?.() ?? user.preferences,
  );
}
