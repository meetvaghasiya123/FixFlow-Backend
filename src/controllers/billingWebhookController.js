import { processRazorpayWebhook } from "../services/billingWebhookService.js";

export const handleRazorpayWebhook = async (req, res) => {
  try {
    const result = await processRazorpayWebhook({
      rawBody: req.body,
      signature: req.get("x-razorpay-signature"),
      eventId: req.get("x-razorpay-event-id"),
    });

    // Ask Razorpay to retry if this event still needs processing.
    if (result?.retryRequired === true) {
      return res.status(500).json({
        received: false,
        error: "WEBHOOK_PROCESSING_PENDING",
      });
    }

    return res.status(200).json({
      received: true,
      ...result,
    });
  } catch (error) {
    const statusCode =
      Number.isInteger(error?.statusCode) &&
      error.statusCode >= 400 &&
      error.statusCode < 500
        ? error.statusCode
        : 500;

    return res.status(statusCode).json({
      received: false,
      error:
        statusCode < 500
          ? (error?.code ?? "INVALID_WEBHOOK")
          : "WEBHOOK_PROCESSING_FAILED",
    });
  }
};

// import { processRazorpayWebhook } from "../services/billingWebhookService.js";

// export const handleRazorpayWebhook = async (req, res) => {
//   try {
//     const result = await processRazorpayWebhook({
//       rawBody: req.body,
//       signature: req.get("x-razorpay-signature"),
//       eventId: req.get("x-razorpay-event-id"),
//     });

//     return res.status(200).json({
//       received: true,
//       ...result,
//     });
//   } catch (error) {
//     const statusCode = error.statusCode === 400 ? 400 : 500;

//     // Avoid returning internal billing details to the payment provider.
//     return res.status(statusCode).json({
//       received: false,
//       error:
//         statusCode === 400
//           ? (error.code ?? "INVALID_WEBHOOK")
//           : "WEBHOOK_PROCESSING_FAILED",
//     });
//   }
// };
