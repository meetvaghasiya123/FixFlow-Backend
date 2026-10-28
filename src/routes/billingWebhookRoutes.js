import express from "express";

import { handleRazorpayWebhook } from "../controllers/billingWebhookController.js";

const billingWebhookRouter = express.Router();

billingWebhookRouter.post(
  "/razorpay",
  express.raw({ type: "application/json", limit: "256kb" }),
  handleRazorpayWebhook,
);

export default billingWebhookRouter;
