import { z } from "zod";

const objectIdSchema = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, "Invalid ID format.");

const assetStatusSchema = z.enum([
  "ACTIVE",
  "UNDER_MAINTENANCE",
  "RETIRED",
  "ARCHIVED",
]);

const assetCodeSchema = z
  .string()
  .trim()
  .min(2)
  .max(50)
  .regex(
    /^[a-zA-Z0-9_-]+$/,
    "Asset code may contain only letters, numbers, hyphens, and underscores.",
  );

const nameSchema = z.string().trim().min(2).max(160);

const descriptionSchema = z.string().trim().max(5000);

const categorySchema = z.string().trim().min(1).max(80);

const serialNumberSchema = z.string().trim().min(1).max(120);

const manufacturerSchema = z.string().trim().min(1).max(120);

const modelNumberSchema = z.string().trim().min(1).max(120);

const locationSchema = z.string().trim().min(1).max(200);

const notesSchema = z.string().trim().max(5000);

const dateSchema = z
  .string()
  .date()
  .transform((value) => new Date(`${value}T00:00:00.000Z`));

const optionalDateSchema = dateSchema.optional();

const validateAssetDates = (asset, context) => {
  if (
    asset.purchaseDate &&
    asset.warrantyExpiryDate &&
    asset.warrantyExpiryDate < asset.purchaseDate
  ) {
    context.addIssue({
      code: "custom",
      path: ["warrantyExpiryDate"],
      message: "Warranty expiry cannot be before the purchase date.",
    });
  }
};

// Create an asset.
export const createAssetSchema = {
  body: z
    .object({
      assetCode: assetCodeSchema,
      name: nameSchema,
      description: descriptionSchema.optional(),
      category: categorySchema,
      serialNumber: serialNumberSchema.optional(),
      manufacturer: manufacturerSchema.optional(),
      modelNumber: modelNumberSchema.optional(),
      location: locationSchema.optional(),
      purchaseDate: optionalDateSchema,
      warrantyExpiryDate: optionalDateSchema,
      status: z.enum(["ACTIVE", "UNDER_MAINTENANCE", "RETIRED"]).optional(),
      notes: notesSchema.optional(),
    })
    .strict()
    .superRefine(validateAssetDates),
};

// List assets with pagination and filters.
export const listAssetsSchema = {
  query: z
    .object({
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(20),
      search: z.string().trim().max(100).optional(),
      category: categorySchema.optional(),
      status: assetStatusSchema.optional(),
      location: locationSchema.optional(),
    })
    .strict(),
};

// Validate an asset route parameter.
export const assetIdSchema = {
  params: z
    .object({
      assetId: objectIdSchema,
    })
    .strict(),
};

// Update editable asset fields.
export const updateAssetSchema = {
  params: z
    .object({
      assetId: objectIdSchema,
    })
    .strict(),

  body: z
    .object({
      assetCode: assetCodeSchema.optional(),
      name: nameSchema.optional(),
      description: descriptionSchema.optional(),
      category: categorySchema.optional(),
      serialNumber: serialNumberSchema.nullable().optional(),
      manufacturer: manufacturerSchema.nullable().optional(),
      modelNumber: modelNumberSchema.nullable().optional(),
      location: locationSchema.nullable().optional(),
      purchaseDate: optionalDateSchema.nullable(),
      warrantyExpiryDate: optionalDateSchema.nullable(),
      status: z.enum(["ACTIVE", "UNDER_MAINTENANCE", "RETIRED"]).optional(),
      notes: notesSchema.nullable().optional(),
    })
    .strict()
    .refine(
      (body) => Object.keys(body).length > 0,
      "Provide at least one field to update.",
    )
    .superRefine(validateAssetDates),
};
