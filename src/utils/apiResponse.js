export function sendSuccess(
  res,
  {
    statusCode = 200,
    message = "Request completed successfully.",
    data = null,
    meta = {},
  } = {},
) {
  return res.status(statusCode).json({
    success: true,
    message,
    data,
    meta: {
      ...meta,
      requestId: res.getHeader("X-Request-Id"),
    },
  });
}

export function sendPaginatedSuccess(
  res,
  { data, page, limit, totalItems, message = "Data retrieved successfully." },
) {
  const totalPages = Math.ceil(totalItems / limit);

  return sendSuccess(res, {
    message,
    data,
    meta: {
      pagination: {
        page,
        limit,
        totalItems,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1,
      },
    },
  });
}
