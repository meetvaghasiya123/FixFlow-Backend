import { sendSuccess } from "../utils/apiResponse.js";
import {
  listSupportFaqs,
  createSupportTicket,
  listMySupportTickets,
  getMySupportTicket as getMySupportTicketService,
  addUserSupportReply,
} from "../services/supportTicketService.js";

const getSessionUserId = (req) =>
  req.session?.user?.userId ||
  req.session?.user?._id ||
  req.session?.user?.id ||
  req.session?.userId;

export const getSupportFaqs = async (req, res, next) => {
  try {
    const data = await listSupportFaqs();

    return sendSuccess(res, {
      message: "Support FAQs retrieved successfully.",
      data,
    });
  } catch (error) {
    next(error);
  }
};

export const postSupportTicket = async (req, res, next) => {
  try {
    const data = await createSupportTicket({
      userId: getSessionUserId(req),
      input: req.validated.body,
    });

    return sendSuccess(res, {
      statusCode: 201,
      message: "Support request submitted successfully.",
      data,
    });
  } catch (error) {
    next(error);
  }
};

export const getMySupportTickets = async (req, res, next) => {
  try {
    const data = await listMySupportTickets({
      userId: getSessionUserId(req),
      query: req.validated.query,
    });

    return sendSuccess(res, {
      message: "Your support requests retrieved successfully.",
      data,
    });
  } catch (error) {
    next(error);
  }
};

export const getMySupportTicket = async (req, res, next) => {
  try {
    const data = await getMySupportTicketService({
      userId: getSessionUserId(req),
      ticketId: req.validated.params.ticketId,
    });

    return sendSuccess(res, {
      message: "Support request retrieved successfully.",
      data,
    });
  } catch (error) {
    next(error);
  }
};

export const postUserSupportReply = async (req, res, next) => {
  try {
    const data = await addUserSupportReply({
      userId: getSessionUserId(req),
      ticketId: req.validated.params.ticketId,
      message: req.validated.body.message,
    });

    return sendSuccess(res, {
      message: "Your reply was submitted successfully.",
      data,
    });
  } catch (error) {
    next(error);
  }
};
