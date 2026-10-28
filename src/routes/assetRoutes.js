import express from "express";

import { requireAuth } from "../middleware/requireAuth.js";
import { requireCompanyMembership } from "../middleware/requireCompanyMembership.js";
import { requireCompanyPermission } from "../middleware/requireCompanyPermission.js";
import { validateRequest } from "../middleware/validateRequest.js";

import {
  createAssetSchema,
  listAssetsSchema,
  assetIdSchema,
  updateAssetSchema,
} from "../validators/assetValidator.js";

import {
  createAssetController,
  listAssetsController,
  getAssetController,
  updateAssetController,
  archiveAssetController,
  restoreAssetController,
} from "../controllers/assetController.js";

const assetRouter = express.Router();

assetRouter.use(requireAuth, requireCompanyMembership);

// Create an asset.
assetRouter.post(
  "/",
  requireCompanyPermission("assets:write"),
  validateRequest(createAssetSchema),
  createAssetController,
);

// List assets.
assetRouter.get(
  "/",
  requireCompanyPermission("assets:read"),
  validateRequest(listAssetsSchema),
  listAssetsController,
);

// Archive an asset.
assetRouter.patch(
  "/:assetId/archive",
  requireCompanyPermission("assets:write"),
  validateRequest(assetIdSchema),
  archiveAssetController,
);

// Restore an archived asset.
assetRouter.post(
  "/:assetId/restore",
  requireCompanyPermission("assets:write"),
  validateRequest(assetIdSchema),
  restoreAssetController,
);

// Retrieve one asset.
assetRouter.get(
  "/:assetId",
  requireCompanyPermission("assets:read"),
  validateRequest(assetIdSchema),
  getAssetController,
);

// Update asset details.
assetRouter.patch(
  "/:assetId",
  requireCompanyPermission("assets:write"),
  validateRequest(updateAssetSchema),
  updateAssetController,
);

export default assetRouter;
