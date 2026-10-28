import Asset from "../models/Asset.js";
import Company from "../models/Company.js";
import AppError from "../utils/AppError.js";

const fail = (message, statusCode, code) => {
  throw new AppError(message, { statusCode, code });
};

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const assertActiveCompany = async (companyId) => {
  const company = await Company.findOne({
    _id: companyId,
    status: "ACTIVE",
  })
    .select("_id")
    .lean();

  if (!company) {
    fail("Active company not found.", 404, "COMPANY_NOT_FOUND");
  }
};

const getAssetForCompany = async (companyId, assetId) => {
  const asset = await Asset.findOne({
    _id: assetId,
    company: companyId,
  });

  if (!asset) {
    fail("Asset not found.", 404, "ASSET_NOT_FOUND");
  }

  return asset;
};

const handleDuplicateKeyError = (error) => {
  if (error?.code !== 11000) {
    return false;
  }

  if (error.keyPattern?.assetCode) {
    fail(
      "An asset with this asset code already exists in your company.",
      409,
      "DUPLICATE_ASSET_CODE",
    );
  }

  if (error.keyPattern?.serialNumber) {
    fail(
      "An asset with this serial number already exists in your company.",
      409,
      "DUPLICATE_ASSET_SERIAL_NUMBER",
    );
  }

  fail(
    "An asset with the supplied unique value already exists.",
    409,
    "DUPLICATE_ASSET_VALUE",
  );
};

const assertValidDates = (purchaseDate, warrantyExpiryDate) => {
  if (
    purchaseDate &&
    warrantyExpiryDate &&
    new Date(warrantyExpiryDate) < new Date(purchaseDate)
  ) {
    fail(
      "Warranty expiry cannot be before the purchase date.",
      400,
      "INVALID_ASSET_DATES",
    );
  }
};

const escapeAndBuildSearch = (search) => {
  const safeSearch = escapeRegex(search);

  return [
    { assetCode: { $regex: safeSearch, $options: "i" } },
    { name: { $regex: safeSearch, $options: "i" } },
    { category: { $regex: safeSearch, $options: "i" } },
    { serialNumber: { $regex: safeSearch, $options: "i" } },
    { manufacturer: { $regex: safeSearch, $options: "i" } },
    { modelNumber: { $regex: safeSearch, $options: "i" } },
    { location: { $regex: safeSearch, $options: "i" } },
  ];
};

// 1. Create an asset.
export async function createAsset({ companyId, userId, input }) {
  await assertActiveCompany(companyId);

  assertValidDates(input.purchaseDate, input.warrantyExpiryDate);

  try {
    return await Asset.create({
      ...input,
      assetCode: input.assetCode.trim().toUpperCase(),
      company: companyId,
      createdBy: userId,
      status: input.status ?? "ACTIVE",
    });
  } catch (error) {
    handleDuplicateKeyError(error);
    throw error;
  }
}

// 2. List assets with filters and pagination.
export async function listAssets({
  companyId,
  page = 1,
  limit = 20,
  search,
  category,
  status,
  location,
}) {
  await assertActiveCompany(companyId);

  const filter = { company: companyId };

  if (category) {
    filter.category = category;
  }

  if (status) {
    filter.status = status;
  } else {
    // Exclude archived assets unless explicitly requested.
    filter.status = { $ne: "ARCHIVED" };
  }

  if (location) {
    filter.location = {
      $regex: `^${escapeRegex(location)}$`,
      $options: "i",
    };
  }

  if (search) {
    filter.$or = escapeAndBuildSearch(search);
  }

  const skip = (page - 1) * limit;

  const [assets, total] = await Promise.all([
    Asset.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),

    Asset.countDocuments(filter),
  ]);

  return {
    assets,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
      hasNextPage: page * limit < total,
      hasPreviousPage: page > 1,
    },
  };
}

// 3. Retrieve an asset.
export async function getAssetById({ companyId, assetId }) {
  await assertActiveCompany(companyId);

  return getAssetForCompany(companyId, assetId);
}

// 4. Update an asset.
export async function updateAsset({ companyId, assetId, input }) {
  await assertActiveCompany(companyId);

  const asset = await getAssetForCompany(companyId, assetId);

  if (asset.status === "ARCHIVED") {
    fail(
      "Archived assets must be restored before they can be edited.",
      409,
      "ASSET_ARCHIVED",
    );
  }

  const nextPurchaseDate =
    input.purchaseDate !== undefined ? input.purchaseDate : asset.purchaseDate;

  const nextWarrantyExpiryDate =
    input.warrantyExpiryDate !== undefined
      ? input.warrantyExpiryDate
      : asset.warrantyExpiryDate;

  assertValidDates(nextPurchaseDate, nextWarrantyExpiryDate);

  const setFields = {};
  const unsetFields = {};

  for (const [key, value] of Object.entries(input)) {
    // Null clears an optional field rather than storing null.
    if (value === null) {
      unsetFields[key] = 1;
      continue;
    }

    setFields[key] = value;
  }

  if (setFields.assetCode !== undefined) {
    setFields.assetCode = setFields.assetCode.trim().toUpperCase();
  }

  const update = {};

  if (Object.keys(setFields).length > 0) {
    update.$set = setFields;
  }

  if (Object.keys(unsetFields).length > 0) {
    update.$unset = unsetFields;
  }

  try {
    const updatedAsset = await Asset.findOneAndUpdate(
      {
        _id: assetId,
        company: companyId,
        status: { $ne: "ARCHIVED" },
      },
      update,
      {
        new: true,
        runValidators: true,
      },
    );

    if (!updatedAsset) {
      fail(
        "Asset changed or is no longer editable.",
        409,
        "ASSET_UPDATE_CONFLICT",
      );
    }

    return updatedAsset;
  } catch (error) {
    handleDuplicateKeyError(error);
    throw error;
  }
}

// 5. Archive an asset.
export async function archiveAsset({ companyId, assetId }) {
  await assertActiveCompany(companyId);

  const asset = await Asset.findOneAndUpdate(
    {
      _id: assetId,
      company: companyId,
      status: { $ne: "ARCHIVED" },
    },
    {
      $set: {
        status: "ARCHIVED",
        archivedAt: new Date(),
      },
    },
    {
      new: true,
      runValidators: true,
    },
  );

  if (!asset) {
    const existingAsset = await Asset.exists({
      _id: assetId,
      company: companyId,
    });

    if (!existingAsset) {
      fail("Asset not found.", 404, "ASSET_NOT_FOUND");
    }

    fail("Asset is already archived.", 409, "ASSET_ALREADY_ARCHIVED");
  }

  return asset;
}

// 6. Restore an archived asset.
export async function restoreAsset({ companyId, assetId }) {
  await assertActiveCompany(companyId);

  const asset = await Asset.findOneAndUpdate(
    {
      _id: assetId,
      company: companyId,
      status: "ARCHIVED",
    },
    {
      $set: { status: "ACTIVE" },
      $unset: { archivedAt: 1 },
    },
    {
      new: true,
      runValidators: true,
    },
  );

  if (!asset) {
    const existingAsset = await Asset.exists({
      _id: assetId,
      company: companyId,
    });

    if (!existingAsset) {
      fail("Asset not found.", 404, "ASSET_NOT_FOUND");
    }

    fail("Only archived assets can be restored.", 409, "ASSET_NOT_ARCHIVED");
  }

  return asset;
}
