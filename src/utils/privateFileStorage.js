import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import AppError from "./AppError.js";

const MAX_FILE_SIZE = 10 * 1024 * 1024;

const ALLOWED_TYPES = {
  "application/pdf": {
    extension: "pdf",
    matches: (buffer) => buffer.subarray(0, 5).toString() === "%PDF-",
  },
  "image/jpeg": {
    extension: "jpg",
    matches: (buffer) =>
      buffer.length >= 3 &&
      buffer[0] === 0xff &&
      buffer[1] === 0xd8 &&
      buffer[2] === 0xff,
  },
  "image/png": {
    extension: "png",
    matches: (buffer) =>
      buffer.length >= 8 &&
      buffer
        .subarray(0, 8)
        .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
  },
  "image/webp": {
    extension: "webp",
    matches: (buffer) =>
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString() === "RIFF" &&
      buffer.subarray(8, 12).toString() === "WEBP",
  },
};

const getStorageRoot = () =>
  path.resolve(
    process.env.PRIVATE_UPLOAD_DIR ||
      path.join(process.cwd(), "private-uploads", "work-orders"),
  );

const getSafePath = (storageKey) => {
  if (!/^[0-9a-f-]{36}\.(pdf|jpg|png|webp)$/i.test(storageKey)) {
    throw new AppError("Invalid private file key.", {
      statusCode: 400,
      code: "INVALID_STORAGE_KEY",
    });
  }

  return path.join(getStorageRoot(), storageKey);
};

export async function savePrivateFile(file) {
  if (!file?.buffer || file.buffer.length === 0) {
    throw new AppError("An attachment file is required.", {
      statusCode: 400,
      code: "ATTACHMENT_REQUIRED",
    });
  }

  if (file.buffer.length > MAX_FILE_SIZE) {
    throw new AppError("Attachment exceeds the 10 MB limit.", {
      statusCode: 413,
      code: "ATTACHMENT_TOO_LARGE",
    });
  }

  const type = ALLOWED_TYPES[file.mimetype];

  if (!type || !type.matches(file.buffer)) {
    throw new AppError(
      "Unsupported or invalid file content. Upload a valid PDF, JPEG, PNG, or WebP file.",
      {
        statusCode: 400,
        code: "INVALID_ATTACHMENT_TYPE",
      },
    );
  }

  const storageKey = `${randomUUID()}.${type.extension}`;
  const root = getStorageRoot();
  const filePath = getSafePath(storageKey);

  await mkdir(root, { recursive: true, mode: 0o700 });

  await writeFile(filePath, file.buffer, {
    flag: "wx",
    mode: 0o600,
  });

  return {
    storageKey,
    mimeType: file.mimetype,
    sizeBytes: file.buffer.length,
  };
}

export async function readPrivateFile(storageKey) {
  return readFile(getSafePath(storageKey));
}

export async function deletePrivateFile(storageKey) {
  try {
    await unlink(getSafePath(storageKey));
  } catch (error) {
    if (error.code !== "ENOENT") {
      throw error;
    }
  }
}

export function sanitizeOriginalFilename(originalName) {
  const basename = String(originalName || "")
    .split(/[\\/]/)
    .pop()
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, 255);

  return basename || "attachment";
}
