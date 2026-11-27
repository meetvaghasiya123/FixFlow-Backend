import express from "express";

import { requireAuth } from "../middleware/requireAuth.js";
import { validateRequest } from "../middleware/validateRequest.js";

import {
  supportTicketParamsSchema,
  createSupportTicketSchema,
  supportReplySchema,
  userSupportListQuerySchema,
} from "../validators/supportTicketValidator.js";

import {
  getSupportFaqs,
  postSupportTicket,
  getMySupportTickets,
  getMySupportTicket,
  postUserSupportReply,
} from "../controllers/supportTicketController.js";

const supportRouter = express.Router();

// All user support endpoints require an authenticated session.
supportRouter.use(requireAuth);

// FAQs
supportRouter.get("/faqs", getSupportFaqs);

// User support requests
supportRouter.post(
  "/tickets",
  validateRequest({ body: createSupportTicketSchema }),
  postSupportTicket,
);

supportRouter.get(
  "/tickets",
  validateRequest({ query: userSupportListQuerySchema }),
  getMySupportTickets,
);

supportRouter.get(
  "/tickets/:ticketId",
  validateRequest({ params: supportTicketParamsSchema }),
  getMySupportTicket,
);

supportRouter.post(
  "/tickets/:ticketId/replies",
  validateRequest({
    params: supportTicketParamsSchema,
    body: supportReplySchema,
  }),
  postUserSupportReply,
);

export default supportRouter;
