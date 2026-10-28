import {
  createTicket,
  listTickets,
  getTicketById,
  updateTicket,
  assignTicket,
  updateTicketStatus,
} from "../services/ticketService.js";

import { sendSuccess } from "../utils/apiResponse.js";

// export async function createTicketController(req, res, next) {
//   try {
//     const ticket = await createTicket({
//       companyId: req.companyId,
//       userId: req.session.userId,
//       role: req.membership.role,
//       input: req.validated.body,
//     });

//     return sendSuccess(res, {
//       statusCode: 201,
//       message: "Ticket created successfully.",
//       data: { ticket },
//     });
//   } catch (error) {
//     return next(error);
//   }
// }

export async function createTicketController(req, res, next) {
  try {
    const ticket = await createTicket({
      companyId: req.companyId,
      userId: req.membership.userId,
      role: req.membership.role,
      input: req.validated.body,
    });

    return sendSuccess(res, {
      statusCode: 201,
      message: "Ticket created successfully.",
      data: { ticket },
    });
  } catch (error) {
    return next(error);
  }
}

export async function listTicketsController(req, res, next) {
  try {
    const result = await listTickets({
      companyId: req.companyId,
      userId: req.membership.userId,
      role: req.membership.role,
      ...req.validated.query,
    });

    return sendSuccess(res, {
      message: "Tickets retrieved successfully.",
      data: { tickets: result.tickets },
      meta: { pagination: result.pagination },
    });
  } catch (error) {
    return next(error);
  }
}

export async function getTicketController(req, res, next) {
  try {
    const ticket = await getTicketById({
      companyId: req.companyId,
      ticketId: req.validated.params.ticketId,
      membership: req.membership,
    });

    return sendSuccess(res, {
      message: "Ticket retrieved successfully.",
      data: { ticket },
    });
  } catch (error) {
    return next(error);
  }
}

export async function updateTicketController(req, res, next) {
  try {
    const ticket = await updateTicket({
      companyId: req.companyId,
      ticketId: req.validated.params.ticketId,
      membership: req.membership,
      input: req.validated.body,
    });

    return sendSuccess(res, {
      message: "Ticket updated successfully.",
      data: { ticket },
    });
  } catch (error) {
    return next(error);
  }
}

export async function assignTicketController(req, res, next) {
  try {
    const ticket = await assignTicket({
      companyId: req.companyId,
      ticketId: req.validated.params.ticketId,
      membership: req.membership,
      assignedTo: req.validated.body.assignedTo,
    });

    return sendSuccess(res, {
      message: "Ticket assignment updated successfully.",
      data: { ticket },
    });
  } catch (error) {
    return next(error);
  }
}

export async function updateTicketStatusController(req, res, next) {
  try {
    const ticket = await updateTicketStatus({
      companyId: req.companyId,
      ticketId: req.validated.params.ticketId,
      membership: req.membership,
      ...req.validated.body,
    });

    return sendSuccess(res, {
      message: "Ticket status updated successfully.",
      data: { ticket },
    });
  } catch (error) {
    return next(error);
  }
}
