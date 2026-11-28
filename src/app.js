import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import mongoose from "mongoose";

import { env } from "./config/env.js";
import { requestIdMiddleware } from "./middleware/requestId.js";
import { requestLogger } from "./middleware/requestLogger.js";
import { notFoundHandler, errorHandler } from "./middleware/errorHandler.js";
import swaggerUi from "swagger-ui-express";
import { openapiSpecification } from "./docs/openapi.js";
import { sessionMiddleware } from "./config/session.js";
import authRouter from "./routes/authRoutes.js";
import { csrfSynchronisedProtection } from "./config/csrf.js";
import companyRouter from "./routes/companyRoutes.js";
import customerRouter from "./routes/customerRoutes.js";
import ticketRouter from "./routes/ticketRoutes.js";
import workOrderRouter from "./routes/workOrderRoutes.js";
import assetRouter from "./routes/assetRoutes.js";
import workOrderActivityRouter from "./routes/workOrderActivityRoutes.js";
import maintenancePlanRouter from "./routes/maintenancePlanRoutes.js";
import inventoryRouter from "./routes/inventoryRoutes.js";
import PurchasingRouter from "./routes/purchasingRoutes.js";
import vendorInvoiceRouter from "./routes/vendorInvoiceRoutes.js";
import notificationRouter from "./routes/notificationRoutes.js";
import auditLogRouter from "./routes/auditLogRoutes.js";
import reportRouter from "./routes/reportRoutes.js";
import billingWebhookRouter from "./routes/billingWebhookRoutes.js";
import subscriptionRouter from "./routes/subscriptionRoutes.js";
import platformAdminRouter from "./routes/platformAdminRoutes.js";
import vendorPaymentRouter from "./routes/vendorPaymentRoutes.js";
import dashboardRouter from "./routes/dashboardRoutes.js";
import supportRouter from "./routes/supportTicketRoutes.js";
import profileRouter from "./routes/profileRoutes.js";
import onboardingRouter from "./routes/onboardingRouter.js";
import onboardingSubscriptionRouter from "./routes/onboardingSubscriptionRouter.js";
import { connectDatabase } from "./config/database.js";

// const app = express();

// app.set("json spaces", env.NODE_ENV === "development" ? 2 : 0);

const app = express();

// Trust Vercel's reverse proxy for HTTPS detection.
app.set("trust proxy", 1);

app.set("json spaces", env.NODE_ENV === "development" ? 2 : 0);

// Every request gets a server-generated correlation ID.
app.use(requestIdMiddleware);

// Log completed requests with their request IDs.
app.use(requestLogger);

// Security headers.
app.use(helmet());

// Allow the configured frontend to send credentialed requests.
app.use(
  cors({
    origin: env.FRONTEND_URL,
    credentials: true,
  }),
);

app.use(async (req, res, next) => {
  // Keep liveness and readiness checks independent of DB connection.
  if (req.path === "/api/v1/health" || req.path === "/api/v1/ready") {
    return next();
  }

  try {
    await connectDatabase();
    return next();
  } catch (error) {
    return next(error);
  }
});

app.use("/api/v1/billing-webhooks", billingWebhookRouter);

// Limit incoming request payload sizes.
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: false, limit: "1mb" }));

// Parse cookies. Session authentication will be added later.
app.use(cookieParser());
app.use(sessionMiddleware);
app.use(csrfSynchronisedProtection);

// Initial API rate limit.
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: "draft-8",
  legacyHeaders: false,
});

app.use("/api/v1", apiLimiter);

// Liveness: confirms that the application process responds.
app.get("/api/v1/health", (req, res) => {
  res.status(200).json({
    success: true,
    data: {
      status: "ok",
      service: "FixFlow API",
    },
    meta: {
      requestId: req.requestId,
    },
  });
});

// Readiness: confirms that the application can access MongoDB.
app.get("/api/v1/ready", (req, res) => {
  const databaseConnected = mongoose.connection.readyState === 1;

  if (!databaseConnected) {
    return res.status(503).json({
      success: false,
      error: {
        code: "SERVICE_NOT_READY",
        message: "The service is not ready to handle requests.",
      },
      meta: {
        requestId: req.requestId,
      },
    });
  }

  return res.status(200).json({
    success: true,
    data: {
      status: "ready",
      database: "connected",
    },
    meta: {
      requestId: req.requestId,
    },
  });
});

app.use("/api/docs", swaggerUi.serve, swaggerUi.setup(openapiSpecification));
app.use("/api/v1/auth", authRouter);
app.use("/api/v1/onboarding/subscriptions", onboardingSubscriptionRouter);
app.use("/api/v1/onboarding", onboardingRouter);
app.use("/api/v1/profile", profileRouter);
app.use("/api/v1/companies", companyRouter);
app.use("/api/v1/customers", customerRouter);
app.use("/api/v1/tickets", ticketRouter);
app.use("/api/v1/work-orders", workOrderRouter);
app.use("/api/v1/assets", assetRouter);
app.use("/api/v1/work-orders", workOrderActivityRouter);
app.use("/api/v1/maintenance-plans", maintenancePlanRouter);
app.use("/api/v1/inventory", inventoryRouter);
app.use("/api/v1/purchasing", PurchasingRouter);
app.use("/api/v1/supplier-invoices", vendorInvoiceRouter);
app.use("/api/v1/notifications", notificationRouter);
app.use("/api/v1/audit-logs", auditLogRouter);
app.use("/api/v1/reports", reportRouter);
app.use("/api/v1/subscriptions", subscriptionRouter);
app.use("/api/v1/vendor-payments", vendorPaymentRouter);

app.use("/api/v1/dashboard", dashboardRouter);
app.use("/api/v1/platform-admin", platformAdminRouter);
app.use("/api/v1/support", supportRouter);

// Keep the 404 handler after application routes.
app.use(notFoundHandler);

// Keep the error handler last.
app.use(errorHandler);

export default app;
