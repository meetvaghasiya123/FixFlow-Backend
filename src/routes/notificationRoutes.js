import express from "express";

import { requireAuth } from "../middleware/requireAuth.js";
import { requireCompanyMembership } from "../middleware/requireCompanyMembership.js";
import { validateRequest } from "../middleware/validateRequest.js";

import {
  notificationListQuerySchema,
  notificationParamsSchema,
  emptyNotificationBodySchema,
} from "../validators/notificationValidator.js";

import {
  getNotifications,
  readNotification,
  readAllNotifications,
  dismissNotificationById,
} from "../controllers/notificationController.js";

const notificationRouter = express.Router();

notificationRouter.use(requireAuth);
notificationRouter.use(requireCompanyMembership);

notificationRouter.get(
  "/",
  validateRequest({ query: notificationListQuerySchema }),
  getNotifications,
);

notificationRouter.patch(
  "/read-all",
  validateRequest({ body: emptyNotificationBodySchema }),
  readAllNotifications,
);

notificationRouter.patch(
  "/:notificationId/read",
  validateRequest({
    params: notificationParamsSchema,
    body: emptyNotificationBodySchema,
  }),
  readNotification,
);

notificationRouter.delete(
  "/:notificationId",
  validateRequest({
    params: notificationParamsSchema,
  }),
  dismissNotificationById,
);

export default notificationRouter;
