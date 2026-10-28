import mongoose from "mongoose";

import Notification from "../models/Notification.js";
import EmailOutbox from "../models/EmailOutbox.js";
import AppError from "../utils/AppError.js";

const escapeHtml = (value) =>
  String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const normalizeId = (value) => String(value?._id ?? value);

const validateObjectId = (value, fieldName) => {
  if (!mongoose.isValidObjectId(value)) {
    throw new AppError(`Invalid ${fieldName}.`, {
      statusCode: 400,
      code: "INVALID_ID",
    });
  }
};

const notificationScope = ({ companyId, userId }) => ({
  company: companyId,
  recipient: userId,
  dismissedAt: { $exists: false },
});

export const createNotification = async ({
  companyId,
  recipientUserId,
  type,
  title,
  message,
  link,
  metadata,
  email,
}) => {
  validateObjectId(companyId, "company ID");
  validateObjectId(recipientUserId, "recipient user ID");

  const session = await mongoose.startSession();

  try {
    let createdNotification;

    await session.withTransaction(async () => {
      const [notification] = await Notification.create(
        [
          {
            company: companyId,
            recipient: recipientUserId,
            type,
            title,
            message,
            link,
            metadata,
          },
        ],
        { session },
      );

      createdNotification = notification;

      if (email?.to && email?.subject) {
        const recipientEmail = String(email.to).trim().toLowerCase();

        if (
          recipientEmail.length > 254 ||
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)
        ) {
          throw new AppError("Invalid notification email address.", {
            statusCode: 400,
            code: "INVALID_EMAIL_ADDRESS",
          });
        }

        await EmailOutbox.create(
          [
            {
              company: companyId,
              recipientUser: recipientUserId,
              recipientEmail,
              subject: String(email.subject).slice(0, 200),
              text: String(email.text ?? message).slice(0, 10000),
              status: "PENDING",
              nextAttemptAt: new Date(),
            },
          ],
          { session },
        );
      }
    });

    return createdNotification;
  } finally {
    await session.endSession();
  }
};

export const listNotifications = async ({ companyId, userId, query }) => {
  const filter = notificationScope({ companyId, userId });

  if (query.unreadOnly === "true") {
    filter.readAt = { $exists: false };
  }

  if (query.type) {
    filter.type = query.type;
  }

  const page = query.page;
  const limit = query.limit;
  const skip = (page - 1) * limit;

  const [items, total, unreadCount] = await Promise.all([
    Notification.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),

    Notification.countDocuments(filter),

    Notification.countDocuments({
      ...notificationScope({ companyId, userId }),
      readAt: { $exists: false },
    }),
  ]);

  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
    unreadCount,
  };
};

export const markNotificationAsRead = async ({
  companyId,
  userId,
  notificationId,
}) => {
  validateObjectId(notificationId, "notification ID");

  const notification = await Notification.findOneAndUpdate(
    {
      _id: notificationId,
      ...notificationScope({ companyId, userId }),
    },
    {
      $set: { readAt: new Date() },
    },
    {
      new: true,
      runValidators: true,
    },
  );

  if (!notification) {
    throw new AppError("Notification not found.", {
      statusCode: 404,
      code: "NOTIFICATION_NOT_FOUND",
    });
  }

  return notification;
};

export const markAllNotificationsAsRead = async ({ companyId, userId }) => {
  const result = await Notification.updateMany(
    {
      ...notificationScope({ companyId, userId }),
      readAt: { $exists: false },
    },
    {
      $set: { readAt: new Date() },
    },
  );

  return {
    modifiedCount: result.modifiedCount,
  };
};

export const dismissNotification = async ({
  companyId,
  userId,
  notificationId,
}) => {
  validateObjectId(notificationId, "notification ID");

  const notification = await Notification.findOneAndUpdate(
    {
      _id: notificationId,
      ...notificationScope({ companyId, userId }),
    },
    {
      $set: { dismissedAt: new Date() },
    },
    {
      new: true,
      runValidators: true,
    },
  );

  if (!notification) {
    throw new AppError("Notification not found.", {
      statusCode: 404,
      code: "NOTIFICATION_NOT_FOUND",
    });
  }

  return notification;
};
