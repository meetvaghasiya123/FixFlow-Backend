import {
  createAsset,
  listAssets,
  getAssetById,
  updateAsset,
  archiveAsset,
  restoreAsset,
} from "../services/assetService.js";

import { sendSuccess } from "../utils/apiResponse.js";

export async function createAssetController(req, res, next) {
  try {
    const asset = await createAsset({
      companyId: req.companyId,
      userId: req.session.userId,
      input: req.validated.body,
    });

    return sendSuccess(res, {
      statusCode: 201,
      message: "Asset created successfully.",
      data: { asset },
    });
  } catch (error) {
    return next(error);
  }
}

export async function listAssetsController(req, res, next) {
  try {
    const result = await listAssets({
      companyId: req.companyId,
      ...req.validated.query,
    });

    return sendSuccess(res, {
      message: "Assets retrieved successfully.",
      data: { assets: result.assets },
      meta: { pagination: result.pagination },
    });
  } catch (error) {
    return next(error);
  }
}

export async function getAssetController(req, res, next) {
  try {
    const asset = await getAssetById({
      companyId: req.companyId,
      assetId: req.validated.params.assetId,
    });

    return sendSuccess(res, {
      message: "Asset retrieved successfully.",
      data: { asset },
    });
  } catch (error) {
    return next(error);
  }
}

export async function updateAssetController(req, res, next) {
  try {
    const asset = await updateAsset({
      companyId: req.companyId,
      assetId: req.validated.params.assetId,
      input: req.validated.body,
    });

    return sendSuccess(res, {
      message: "Asset updated successfully.",
      data: { asset },
    });
  } catch (error) {
    return next(error);
  }
}

export async function archiveAssetController(req, res, next) {
  try {
    const asset = await archiveAsset({
      companyId: req.companyId,
      assetId: req.validated.params.assetId,
    });

    return sendSuccess(res, {
      message: "Asset archived successfully.",
      data: { asset },
    });
  } catch (error) {
    return next(error);
  }
}

export async function restoreAssetController(req, res, next) {
  try {
    const asset = await restoreAsset({
      companyId: req.companyId,
      assetId: req.validated.params.assetId,
    });

    return sendSuccess(res, {
      message: "Asset restored successfully.",
      data: { asset },
    });
  } catch (error) {
    return next(error);
  }
}
