import multer from "multer";
import AppError from "../utils/AppError.js";

const MAX_FILE_SIZE = 10 * 1024 * 1024;

const allowedMimeTypes = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

function validateFileSignature(buffer, mimeType) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return false;
  }

  switch (mimeType) {
    case "application/pdf":
      return buffer.subarray(0, 5).toString("ascii") === "%PDF-";

    case "image/jpeg":
      return (
        buffer.length >= 3 &&
        buffer[0] === 0xff &&
        buffer[1] === 0xd8 &&
        buffer[2] === 0xff
      );

    case "image/png":
      return (
        buffer.length >= 8 &&
        buffer
          .subarray(0, 8)
          .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
      );

    case "image/webp":
      return (
        buffer.length >= 12 &&
        buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
        buffer.subarray(8, 12).toString("ascii") === "WEBP"
      );

    default:
      return false;
  }
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE,
    files: 1,
    fields: 10,
    parts: 11,
  },
  fileFilter: (req, file, callback) => {
    if (!allowedMimeTypes.has(file.mimetype)) {
      return callback(
        new AppError("Only PDF, JPEG, PNG, and WebP files are allowed.", {
          statusCode: 400,
          code: "INVALID_ATTACHMENT_TYPE",
        }),
      );
    }

    return callback(null, true);
  },
});

export function uploadWorkOrderAttachment(req, res, next) {
  upload.single("file")(req, res, (error) => {
    if (error) {
      if (error instanceof multer.MulterError) {
        if (error.code === "LIMIT_FILE_SIZE") {
          return next(
            new AppError("Attachment exceeds the 10 MB limit.", {
              statusCode: 413,
              code: "ATTACHMENT_TOO_LARGE",
            }),
          );
        }

        return next(
          new AppError("Invalid attachment upload.", {
            statusCode: 400,
            code: "INVALID_ATTACHMENT_UPLOAD",
          }),
        );
      }

      return next(error);
    }

    if (!req.file) {
      return next(
        new AppError("Please select a file to upload.", {
          statusCode: 400,
          code: "ATTACHMENT_REQUIRED",
        }),
      );
    }

    if (!validateFileSignature(req.file.buffer, req.file.mimetype)) {
      return next(
        new AppError("The file contents do not match the declared file type.", {
          statusCode: 400,
          code: "INVALID_ATTACHMENT_CONTENT",
        }),
      );
    }

    return next();
  });
}

// import multer from "multer";
// import AppError from "../utils/AppError.js";

// const allowedMimeTypes = new Set([
//   "application/pdf",
//   "image/jpeg",
//   "image/png",
//   "image/webp",
// ]);

// const upload = multer({
//   storage: multer.memoryStorage(),
//   limits: {
//     fileSize: 10 * 1024 * 1024,
//     files: 1,
//   },
//   fileFilter: (req, file, callback) => {
//     if (!allowedMimeTypes.has(file.mimetype)) {
//       return callback(
//         new AppError("Only PDF, JPEG, PNG, and WebP files are allowed.", {
//           statusCode: 400,
//           code: "INVALID_ATTACHMENT_TYPE",
//         }),
//       );
//     }

//     callback(null, true);
//   },
// });

// export function uploadWorkOrderAttachment(req, res, next) {
//   upload.single("file")(req, res, (error) => {
//     if (!error) {
//       return next();
//     }

//     if (error instanceof multer.MulterError) {
//       if (error.code === "LIMIT_FILE_SIZE") {
//         return next(
//           new AppError("Attachment exceeds the 10 MB limit.", {
//             statusCode: 413,
//             code: "ATTACHMENT_TOO_LARGE",
//           }),
//         );
//       }

//       return next(
//         new AppError("Invalid attachment upload.", {
//           statusCode: 400,
//           code: "INVALID_ATTACHMENT_UPLOAD",
//         }),
//       );
//     }

//     return next(error);
//   });
// }
