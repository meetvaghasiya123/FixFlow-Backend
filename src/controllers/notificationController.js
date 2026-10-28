import {
  listNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  dismissNotification,
} from "../services/notificationService.js";

import { sendSuccess } from "../utils/apiResponse.js";

const getUserId = (req) =>
  req.user?.userId ??
  req.user?._id ??
  req.user?.id ??
  req.session?.userId ??
  req.session?.user?.id ??
  req.session?.user?._id;

const getCompanyId = (req) =>
  req.companyId ?? req.company?._id ?? req.company?.id;

export const getNotifications = async (req, res, next) => {
  try {
    const result = await listNotifications({
      companyId: getCompanyId(req),
      userId: getUserId(req),
      query: req.validated?.query ?? req.query,
    });

    return sendSuccess(res, {
      message: "Notifications retrieved successfully.",
      data: result,
    });
  } catch (error) {
    return next(error);
  }
};

export const readNotification = async (req, res, next) => {
  try {
    const notification = await markNotificationAsRead({
      companyId: getCompanyId(req),
      userId: getUserId(req),
      notificationId:
        req.validated?.params?.notificationId ?? req.params.notificationId,
    });

    return sendSuccess(res, {
      message: "Notification marked as read.",
      data: notification,
    });
  } catch (error) {
    return next(error);
  }
};

export const readAllNotifications = async (req, res, next) => {
  try {
    const result = await markAllNotificationsAsRead({
      companyId: getCompanyId(req),
      userId: getUserId(req),
    });

    return sendSuccess(res, {
      message: "Notifications marked as read.",
      data: result,
    });
  } catch (error) {
    return next(error);
  }
};

export const dismissNotificationById = async (req, res, next) => {
  try {
    const notification = await dismissNotification({
      companyId: getCompanyId(req),
      userId: getUserId(req),
      notificationId:
        req.validated?.params?.notificationId ?? req.params.notificationId,
    });

    return sendSuccess(res, {
      message: "Notification dismissed successfully.",
      data: notification,
    });
  } catch (error) {
    return next(error);
  }
};
