import swaggerJsdoc from "swagger-jsdoc";

const options = {
  definition: {
    openapi: "3.1.0",
    info: {
      title: "FixFlow API",
      version: "1.0.0",
      description: "API documentation for the FixFlow service management SaaS.",
    },
    servers: [
      {
        url: "http://localhost:4000",
        description: "Local development server",
      },
    ],
    tags: [
      {
        name: "System",
        description: "Health and readiness endpoints.",
      },
    ],
    paths: {
      "/api/v1/health": {
        get: {
          tags: ["System"],
          summary: "Check application liveness",
          operationId: "getHealth",
          responses: {
            200: {
              description: "Application is responding.",
              content: {
                "application/json": {
                  schema: {
                    $ref: "#/components/schemas/HealthResponse",
                  },
                },
              },
            },
          },
        },
      },
      "/api/v1/ready": {
        get: {
          tags: ["System"],
          summary: "Check application readiness",
          operationId: "getReadiness",
          responses: {
            200: {
              description: "Application and database are ready.",
            },
            503: {
              description: "Application is not ready.",
            },
          },
        },
      },

      "/api/v1/work-orders": {
        get: {
          tags: ["Work Orders"],
          summary: "List work orders",
          description:
            "Returns work orders visible to the authenticated user in the active company.",
          security: [{ cookieAuth: [] }],
          parameters: [
            {
              in: "query",
              name: "page",
              schema: { type: "integer", minimum: 1, default: 1 },
            },
            {
              in: "query",
              name: "limit",
              schema: {
                type: "integer",
                minimum: 1,
                maximum: 100,
                default: 20,
              },
            },
            {
              in: "query",
              name: "status",
              schema: {
                type: "string",
                enum: [
                  "OPEN",
                  "ASSIGNED",
                  "IN_PROGRESS",
                  "ON_HOLD",
                  "COMPLETED",
                  "CANCELLED",
                ],
              },
            },
            {
              in: "query",
              name: "priority",
              schema: {
                type: "string",
                enum: ["LOW", "MEDIUM", "HIGH", "URGENT"],
              },
            },
          ],
          responses: {
            200: { description: "Work orders retrieved successfully." },
            401: { description: "Authentication required." },
            403: { description: "Insufficient permissions." },
          },
        },

        post: {
          tags: ["Work Orders"],
          summary: "Create a work order",
          description:
            "Creates a work order for a ticket belonging to the active company.",
          security: [{ cookieAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  additionalProperties: false,
                  required: ["ticketId", "title", "description"],
                  properties: {
                    ticketId: { type: "string", pattern: "^[0-9a-fA-F]{24}$" },
                    title: { type: "string", minLength: 5, maxLength: 160 },
                    description: {
                      type: "string",
                      minLength: 10,
                      maxLength: 10000,
                    },
                    priority: {
                      type: "string",
                      enum: ["LOW", "MEDIUM", "HIGH", "URGENT"],
                    },
                    assignedTo: {
                      type: "string",
                      pattern: "^[0-9a-fA-F]{24}$",
                    },
                    scheduledStartAt: {
                      type: "string",
                      format: "date-time",
                    },
                    scheduledEndAt: {
                      type: "string",
                      format: "date-time",
                    },
                  },
                },
              },
            },
          },
          responses: {
            201: { description: "Work order created successfully." },
            400: { description: "Invalid request data." },
            403: { description: "Insufficient permissions." },
            404: { description: "Ticket or company not found." },
            409: { description: "Ticket is not eligible for a work order." },
          },
        },
      },

      "/api/v1/work-orders/{workOrderId}": {
        parameters: [
          {
            in: "path",
            name: "workOrderId",
            required: true,
            schema: {
              type: "string",
              pattern: "^[0-9a-fA-F]{24}$",
            },
          },
        ],

        get: {
          tags: ["Work Orders"],
          summary: "Get a work order",
          security: [{ cookieAuth: [] }],
          responses: {
            200: { description: "Work order retrieved successfully." },
            401: { description: "Authentication required." },
            403: { description: "Insufficient permissions." },
            404: { description: "Work order not found." },
          },
        },

        patch: {
          tags: ["Work Orders"],
          summary: "Update work-order details",
          security: [{ cookieAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  additionalProperties: false,
                  properties: {
                    title: { type: "string", minLength: 5, maxLength: 160 },
                    description: {
                      type: "string",
                      minLength: 10,
                      maxLength: 10000,
                    },
                    priority: {
                      type: "string",
                      enum: ["LOW", "MEDIUM", "HIGH", "URGENT"],
                    },
                    scheduledStartAt: {
                      type: "string",
                      format: "date-time",
                    },
                    scheduledEndAt: {
                      type: "string",
                      format: "date-time",
                    },
                    workPerformed: { type: "string", maxLength: 10000 },
                    recommendations: { type: "string", maxLength: 5000 },
                    laborMinutes: {
                      type: "number",
                      minimum: 0,
                      maximum: 100000,
                    },
                  },
                  minProperties: 1,
                },
              },
            },
          },
          responses: {
            200: { description: "Work order updated successfully." },
            400: { description: "Invalid request data." },
            403: { description: "Insufficient permissions." },
            404: { description: "Work order not found." },
            409: { description: "Work order is no longer editable." },
          },
        },
      },

      "/api/v1/work-orders/{workOrderId}/assignment": {
        parameters: [
          {
            in: "path",
            name: "workOrderId",
            required: true,
            schema: { type: "string", pattern: "^[0-9a-fA-F]{24}$" },
          },
        ],
        patch: {
          tags: ["Work Orders"],
          summary: "Assign or unassign a technician",
          security: [{ cookieAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  additionalProperties: false,
                  required: ["assignedTo"],
                  properties: {
                    assignedTo: {
                      oneOf: [
                        { type: "string", pattern: "^[0-9a-fA-F]{24}$" },
                        { type: "null" },
                      ],
                    },
                  },
                },
              },
            },
          },
          responses: {
            200: { description: "Work order assignment updated successfully." },
            400: { description: "Invalid technician." },
            403: { description: "Insufficient permissions." },
            404: { description: "Work order not found." },
            409: { description: "Work order cannot be reassigned." },
          },
        },
      },

      "/api/v1/work-orders/{workOrderId}/status": {
        parameters: [
          {
            in: "path",
            name: "workOrderId",
            required: true,
            schema: { type: "string", pattern: "^[0-9a-fA-F]{24}$" },
          },
        ],
        patch: {
          tags: ["Work Orders"],
          summary: "Update work-order status",
          security: [{ cookieAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  additionalProperties: false,
                  required: ["status"],
                  properties: {
                    status: {
                      type: "string",
                      enum: [
                        "OPEN",
                        "ASSIGNED",
                        "IN_PROGRESS",
                        "ON_HOLD",
                        "COMPLETED",
                        "CANCELLED",
                      ],
                    },
                    workPerformed: {
                      type: "string",
                      minLength: 1,
                      maxLength: 10000,
                    },
                    recommendations: {
                      type: "string",
                      minLength: 1,
                      maxLength: 5000,
                    },
                    laborMinutes: {
                      type: "number",
                      minimum: 0,
                      maximum: 100000,
                    },
                  },
                },
              },
            },
          },
          responses: {
            200: { description: "Work order status updated successfully." },
            400: { description: "Invalid request data." },
            403: { description: "Insufficient permissions." },
            404: { description: "Work order not found." },
            409: { description: "Invalid status transition." },
          },
        },
      },

      "/api/v1/assets": {
        get: {
          tags: ["Assets"],
          summary: "List assets",
          security: [{ cookieAuth: [] }],
          parameters: [
            {
              in: "query",
              name: "page",
              schema: { type: "integer", minimum: 1, default: 1 },
            },
            {
              in: "query",
              name: "limit",
              schema: {
                type: "integer",
                minimum: 1,
                maximum: 100,
                default: 20,
              },
            },
            {
              in: "query",
              name: "search",
              schema: { type: "string", maxLength: 100 },
            },
            {
              in: "query",
              name: "category",
              schema: { type: "string", maxLength: 80 },
            },
            {
              in: "query",
              name: "status",
              schema: {
                type: "string",
                enum: ["ACTIVE", "UNDER_MAINTENANCE", "RETIRED", "ARCHIVED"],
              },
            },
            {
              in: "query",
              name: "location",
              schema: { type: "string", maxLength: 200 },
            },
          ],
          responses: {
            200: { description: "Assets retrieved successfully." },
            401: { description: "Authentication required." },
            403: { description: "Insufficient permissions." },
          },
        },

        post: {
          tags: ["Assets"],
          summary: "Create an asset",
          security: [{ cookieAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  additionalProperties: false,
                  required: ["assetCode", "name", "category"],
                  properties: {
                    assetCode: { type: "string", minLength: 2, maxLength: 50 },
                    name: { type: "string", minLength: 2, maxLength: 160 },
                    description: { type: "string", maxLength: 5000 },
                    category: { type: "string", minLength: 1, maxLength: 80 },
                    serialNumber: {
                      type: "string",
                      minLength: 1,
                      maxLength: 120,
                    },
                    manufacturer: { type: "string", maxLength: 120 },
                    modelNumber: { type: "string", maxLength: 120 },
                    location: { type: "string", maxLength: 200 },
                    purchaseDate: { type: "string", format: "date" },
                    warrantyExpiryDate: { type: "string", format: "date" },
                    status: {
                      type: "string",
                      enum: ["ACTIVE", "UNDER_MAINTENANCE", "RETIRED"],
                    },
                    notes: { type: "string", maxLength: 5000 },
                  },
                },
              },
            },
          },
          responses: {
            201: { description: "Asset created successfully." },
            400: { description: "Invalid request data." },
            403: { description: "Insufficient permissions." },
            409: { description: "Duplicate asset code or serial number." },
          },
        },
      },

      "/api/v1/assets/{assetId}": {
        parameters: [
          {
            in: "path",
            name: "assetId",
            required: true,
            schema: { type: "string", pattern: "^[0-9a-fA-F]{24}$" },
          },
        ],

        get: {
          tags: ["Assets"],
          summary: "Get an asset",
          security: [{ cookieAuth: [] }],
          responses: {
            200: { description: "Asset retrieved successfully." },
            401: { description: "Authentication required." },
            403: { description: "Insufficient permissions." },
            404: { description: "Asset not found." },
          },
        },

        patch: {
          tags: ["Assets"],
          summary: "Update an asset",
          security: [{ cookieAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  minProperties: 1,
                  additionalProperties: false,
                  properties: {
                    assetCode: { type: "string", minLength: 2, maxLength: 50 },
                    name: { type: "string", minLength: 2, maxLength: 160 },
                    description: { type: "string", maxLength: 5000 },
                    category: { type: "string", minLength: 1, maxLength: 80 },
                    serialNumber: {
                      oneOf: [
                        { type: "string", maxLength: 120 },
                        { type: "null" },
                      ],
                    },
                    manufacturer: {
                      oneOf: [
                        { type: "string", maxLength: 120 },
                        { type: "null" },
                      ],
                    },
                    modelNumber: {
                      oneOf: [
                        { type: "string", maxLength: 120 },
                        { type: "null" },
                      ],
                    },
                    location: {
                      oneOf: [
                        { type: "string", maxLength: 200 },
                        { type: "null" },
                      ],
                    },
                    purchaseDate: {
                      oneOf: [
                        { type: "string", format: "date" },
                        { type: "null" },
                      ],
                    },
                    warrantyExpiryDate: {
                      oneOf: [
                        { type: "string", format: "date" },
                        { type: "null" },
                      ],
                    },
                    status: {
                      type: "string",
                      enum: ["ACTIVE", "UNDER_MAINTENANCE", "RETIRED"],
                    },
                    notes: {
                      oneOf: [
                        { type: "string", maxLength: 5000 },
                        { type: "null" },
                      ],
                    },
                  },
                },
              },
            },
          },
          responses: {
            200: { description: "Asset updated successfully." },
            400: { description: "Invalid request data." },
            403: { description: "Insufficient permissions." },
            404: { description: "Asset not found." },
            409: { description: "Duplicate value or asset not editable." },
          },
        },
      },

      "/api/v1/assets/{assetId}/archive": {
        parameters: [
          {
            in: "path",
            name: "assetId",
            required: true,
            schema: { type: "string", pattern: "^[0-9a-fA-F]{24}$" },
          },
        ],
        patch: {
          tags: ["Assets"],
          summary: "Archive an asset",
          security: [{ cookieAuth: [] }],
          responses: {
            200: { description: "Asset archived successfully." },
            403: { description: "Insufficient permissions." },
            404: { description: "Asset not found." },
            409: { description: "Asset is already archived." },
          },
        },
      },

      "/api/v1/assets/{assetId}/restore": {
        parameters: [
          {
            in: "path",
            name: "assetId",
            required: true,
            schema: { type: "string", pattern: "^[0-9a-fA-F]{24}$" },
          },
        ],
        post: {
          tags: ["Assets"],
          summary: "Restore an archived asset",
          security: [{ cookieAuth: [] }],
          responses: {
            200: { description: "Asset restored successfully." },
            403: { description: "Insufficient permissions." },
            404: { description: "Asset not found." },
            409: { description: "Asset is not archived." },
          },
        },
      },

      "/api/v1/work-orders/{workOrderId}/activities": {
        parameters: [
          {
            in: "path",
            name: "workOrderId",
            required: true,
            schema: { type: "string", pattern: "^[0-9a-fA-F]{24}$" },
          },
        ],
        get: {
          tags: ["Work Order Activity"],
          summary: "List work order activity",
          security: [{ cookieAuth: [] }],
          parameters: [
            {
              in: "query",
              name: "page",
              schema: { type: "integer", minimum: 1, default: 1 },
            },
            {
              in: "query",
              name: "limit",
              schema: {
                type: "integer",
                minimum: 1,
                maximum: 100,
                default: 20,
              },
            },
          ],
          responses: {
            200: { description: "Activity timeline retrieved." },
            401: { description: "Authentication required." },
            403: { description: "Work order access denied." },
            404: { description: "Work order not found." },
          },
        },
        post: {
          tags: ["Work Order Activity"],
          summary: "Add a comment or work log",
          security: [{ cookieAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  additionalProperties: false,
                  required: ["type", "content"],
                  properties: {
                    type: {
                      type: "string",
                      enum: ["COMMENT", "WORK_LOG"],
                    },
                    content: { type: "string", minLength: 1, maxLength: 5000 },
                    visibility: {
                      type: "string",
                      enum: ["INTERNAL", "PUBLIC"],
                    },
                    laborMinutes: {
                      type: "integer",
                      minimum: 1,
                      maximum: 1440,
                    },
                  },
                },
              },
            },
          },
          responses: {
            201: { description: "Activity created." },
            400: { description: "Invalid activity data." },
            403: { description: "Activity creation not permitted." },
            409: {
              description: "Work order status does not permit this work log.",
            },
          },
        },
      },

      "/api/v1/work-orders/{workOrderId}/attachments": {
        parameters: [
          {
            in: "path",
            name: "workOrderId",
            required: true,
            schema: { type: "string", pattern: "^[0-9a-fA-F]{24}$" },
          },
        ],
        get: {
          tags: ["Work Order Activity"],
          summary: "List work order attachments",
          security: [{ cookieAuth: [] }],
          responses: {
            200: { description: "Attachments retrieved." },
            403: { description: "Attachment access denied." },
            404: { description: "Work order not found." },
          },
        },
        post: {
          tags: ["Work Order Activity"],
          summary: "Upload a private work order attachment",
          security: [{ cookieAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "multipart/form-data": {
                schema: {
                  type: "object",
                  required: ["file"],
                  properties: {
                    file: { type: "string", format: "binary" },
                  },
                },
              },
            },
          },
          responses: {
            201: { description: "Attachment uploaded." },
            400: { description: "Unsupported or invalid file." },
            403: { description: "Upload not permitted." },
            413: { description: "Attachment exceeds 10 MB." },
          },
        },
      },

      "/api/v1/work-orders/{workOrderId}/attachments/{attachmentId}/download": {
        parameters: [
          {
            in: "path",
            name: "workOrderId",
            required: true,
            schema: { type: "string", pattern: "^[0-9a-fA-F]{24}$" },
          },
          {
            in: "path",
            name: "attachmentId",
            required: true,
            schema: { type: "string", pattern: "^[0-9a-fA-F]{24}$" },
          },
        ],
        get: {
          tags: ["Work Order Activity"],
          summary: "Download a private attachment",
          security: [{ cookieAuth: [] }],
          responses: {
            200: {
              description: "Attachment file.",
              content: {
                "application/octet-stream": {
                  schema: { type: "string", format: "binary" },
                },
              },
            },
            403: { description: "Attachment access denied." },
            404: { description: "Attachment not found." },
            410: { description: "Stored attachment file is missing." },
          },
        },
      },

      "/api/v1/work-orders/{workOrderId}/attachments/{attachmentId}": {
        parameters: [
          {
            in: "path",
            name: "workOrderId",
            required: true,
            schema: { type: "string", pattern: "^[0-9a-fA-F]{24}$" },
          },
          {
            in: "path",
            name: "attachmentId",
            required: true,
            schema: { type: "string", pattern: "^[0-9a-fA-F]{24}$" },
          },
        ],
        delete: {
          tags: ["Work Order Activity"],
          summary: "Delete a work order attachment",
          security: [{ cookieAuth: [] }],
          responses: {
            200: { description: "Attachment deleted." },
            403: { description: "Deletion not permitted." },
            404: { description: "Attachment not found." },
          },
        },
      },

      "/api/v1/work-orders/{workOrderId}/activities": {
        parameters: [
          {
            in: "path",
            name: "workOrderId",
            required: true,
            schema: { type: "string", pattern: "^[0-9a-fA-F]{24}$" },
          },
        ],
        get: {
          tags: ["Work Order Activity"],
          summary: "List work order activity",
          security: [{ cookieAuth: [] }],
          parameters: [
            {
              in: "query",
              name: "page",
              schema: { type: "integer", minimum: 1, default: 1 },
            },
            {
              in: "query",
              name: "limit",
              schema: {
                type: "integer",
                minimum: 1,
                maximum: 100,
                default: 20,
              },
            },
          ],
          responses: {
            200: { description: "Activity timeline retrieved." },
            401: { description: "Authentication required." },
            403: { description: "Work order access denied." },
            404: { description: "Work order not found." },
          },
        },
        post: {
          tags: ["Work Order Activity"],
          summary: "Add a comment or work log",
          security: [{ cookieAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  additionalProperties: false,
                  required: ["type", "content"],
                  properties: {
                    type: {
                      type: "string",
                      enum: ["COMMENT", "WORK_LOG"],
                    },
                    content: { type: "string", minLength: 1, maxLength: 5000 },
                    visibility: {
                      type: "string",
                      enum: ["INTERNAL", "PUBLIC"],
                    },
                    laborMinutes: {
                      type: "integer",
                      minimum: 1,
                      maximum: 1440,
                    },
                  },
                },
              },
            },
          },
          responses: {
            201: { description: "Activity created." },
            400: { description: "Invalid activity data." },
            403: { description: "Activity creation not permitted." },
            409: {
              description: "Work order status does not permit this work log.",
            },
          },
        },
      },

      "/api/v1/work-orders/{workOrderId}/attachments": {
        parameters: [
          {
            in: "path",
            name: "workOrderId",
            required: true,
            schema: { type: "string", pattern: "^[0-9a-fA-F]{24}$" },
          },
        ],
        get: {
          tags: ["Work Order Activity"],
          summary: "List work order attachments",
          security: [{ cookieAuth: [] }],
          responses: {
            200: { description: "Attachments retrieved." },
            403: { description: "Attachment access denied." },
            404: { description: "Work order not found." },
          },
        },
        post: {
          tags: ["Work Order Activity"],
          summary: "Upload a private work order attachment",
          security: [{ cookieAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "multipart/form-data": {
                schema: {
                  type: "object",
                  required: ["file"],
                  properties: {
                    file: { type: "string", format: "binary" },
                  },
                },
              },
            },
          },
          responses: {
            201: { description: "Attachment uploaded." },
            400: { description: "Unsupported or invalid file." },
            403: { description: "Upload not permitted." },
            413: { description: "Attachment exceeds 10 MB." },
          },
        },
      },

      "/api/v1/work-orders/{workOrderId}/attachments/{attachmentId}/download": {
        parameters: [
          {
            in: "path",
            name: "workOrderId",
            required: true,
            schema: { type: "string", pattern: "^[0-9a-fA-F]{24}$" },
          },
          {
            in: "path",
            name: "attachmentId",
            required: true,
            schema: { type: "string", pattern: "^[0-9a-fA-F]{24}$" },
          },
        ],
        get: {
          tags: ["Work Order Activity"],
          summary: "Download a private attachment",
          security: [{ cookieAuth: [] }],
          responses: {
            200: {
              description: "Attachment file.",
              content: {
                "application/octet-stream": {
                  schema: { type: "string", format: "binary" },
                },
              },
            },
            403: { description: "Attachment access denied." },
            404: { description: "Attachment not found." },
            410: { description: "Stored attachment file is missing." },
          },
        },
      },

      "/api/v1/work-orders/{workOrderId}/attachments/{attachmentId}": {
        parameters: [
          {
            in: "path",
            name: "workOrderId",
            required: true,
            schema: { type: "string", pattern: "^[0-9a-fA-F]{24}$" },
          },
          {
            in: "path",
            name: "attachmentId",
            required: true,
            schema: { type: "string", pattern: "^[0-9a-fA-F]{24}$" },
          },
        ],
        delete: {
          tags: ["Work Order Activity"],
          summary: "Delete a work order attachment",
          security: [{ cookieAuth: [] }],
          responses: {
            200: { description: "Attachment deleted." },
            403: { description: "Deletion not permitted." },
            404: { description: "Attachment not found." },
          },
        },
      },

      "/api/v1/maintenance-plans": {
        get: {
          tags: ["Preventive Maintenance"],
          summary: "List maintenance plans",
          security: [{ cookieAuth: [] }],
          parameters: [
            {
              in: "query",
              name: "page",
              schema: { type: "integer", minimum: 1, default: 1 },
            },
            {
              in: "query",
              name: "limit",
              schema: {
                type: "integer",
                minimum: 1,
                maximum: 100,
                default: 20,
              },
            },
            {
              in: "query",
              name: "status",
              schema: {
                type: "string",
                enum: ["ACTIVE", "PAUSED", "COMPLETED", "ARCHIVED"],
              },
            },
            {
              in: "query",
              name: "assetId",
              schema: { type: "string" },
            },
            {
              in: "query",
              name: "search",
              schema: { type: "string", maxLength: 100 },
            },
          ],
          responses: {
            200: { description: "Maintenance plans retrieved." },
            401: { description: "Authentication required." },
            403: { description: "Access denied." },
          },
        },

        post: {
          tags: ["Preventive Maintenance"],
          summary: "Create a maintenance plan",
          security: [{ cookieAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  additionalProperties: false,
                  required: ["assetId", "name", "frequency", "startAt"],
                  properties: {
                    assetId: { type: "string" },
                    name: { type: "string", minLength: 2, maxLength: 160 },
                    description: { type: "string", maxLength: 5000 },
                    instructions: { type: "string", maxLength: 5000 },
                    frequency: {
                      type: "string",
                      enum: ["DAILY", "WEEKLY", "MONTHLY"],
                    },
                    interval: {
                      type: "integer",
                      minimum: 1,
                      maximum: 365,
                      default: 1,
                    },
                    startAt: { type: "string", format: "date-time" },
                    endAt: { type: "string", format: "date-time" },
                    priority: {
                      type: "string",
                      enum: ["LOW", "MEDIUM", "HIGH", "URGENT"],
                      default: "MEDIUM",
                    },
                    assignedTo: { type: "string" },
                  },
                },
              },
            },
          },
          responses: {
            201: { description: "Maintenance plan created." },
            400: { description: "Invalid plan data." },
            403: { description: "Management permission required." },
          },
        },
      },

      "/api/v1/maintenance-plans/{planId}": {
        parameters: [
          {
            in: "path",
            name: "planId",
            required: true,
            schema: { type: "string", pattern: "^[0-9a-fA-F]{24}$" },
          },
        ],

        get: {
          tags: ["Preventive Maintenance"],
          summary: "Get a maintenance plan",
          security: [{ cookieAuth: [] }],
          responses: {
            200: { description: "Maintenance plan retrieved." },
            403: { description: "Access denied." },
            404: { description: "Plan not found." },
          },
        },

        patch: {
          tags: ["Preventive Maintenance"],
          summary: "Update a maintenance plan",
          security: [{ cookieAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  minProperties: 1,
                  additionalProperties: false,
                  properties: {
                    name: { type: "string", minLength: 2, maxLength: 160 },
                    description: {
                      oneOf: [
                        { type: "string", maxLength: 5000 },
                        { type: "null" },
                      ],
                    },
                    instructions: {
                      oneOf: [
                        { type: "string", maxLength: 5000 },
                        { type: "null" },
                      ],
                    },
                    frequency: {
                      type: "string",
                      enum: ["DAILY", "WEEKLY", "MONTHLY"],
                    },
                    interval: { type: "integer", minimum: 1, maximum: 365 },
                    startAt: { type: "string", format: "date-time" },
                    endAt: {
                      oneOf: [
                        { type: "string", format: "date-time" },
                        { type: "null" },
                      ],
                    },
                    priority: {
                      type: "string",
                      enum: ["LOW", "MEDIUM", "HIGH", "URGENT"],
                    },
                    assignedTo: {
                      oneOf: [{ type: "string" }, { type: "null" }],
                    },
                  },
                },
              },
            },
          },
          responses: {
            200: { description: "Maintenance plan updated." },
            400: { description: "Invalid plan data." },
            403: { description: "Management permission required." },
            404: { description: "Plan not found." },
            409: { description: "Plan is not editable." },
          },
        },
      },

      "/api/v1/maintenance-plans/{planId}/status": {
        parameters: [
          {
            in: "path",
            name: "planId",
            required: true,
            schema: { type: "string", pattern: "^[0-9a-fA-F]{24}$" },
          },
        ],
        patch: {
          tags: ["Preventive Maintenance"],
          summary: "Pause, reactivate, or archive a maintenance plan",
          security: [{ cookieAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  additionalProperties: false,
                  required: ["status"],
                  properties: {
                    status: {
                      type: "string",
                      enum: ["ACTIVE", "PAUSED", "ARCHIVED"],
                    },
                  },
                },
              },
            },
          },
          responses: {
            200: { description: "Plan status updated." },
            403: { description: "Management permission required." },
            404: { description: "Plan not found." },
            409: { description: "Invalid plan status transition." },
          },
        },
      },

      "/api/v1/inventory/items": {
        get: {
          tags: ["Inventory"],
          summary: "List inventory items",
          description:
            "Returns company-scoped inventory with pagination, search, category, status, and low-stock filters.",
          security: [{ cookieAuth: [] }],
          parameters: [
            {
              in: "query",
              name: "page",
              schema: { type: "integer", minimum: 1, default: 1 },
            },
            {
              in: "query",
              name: "limit",
              schema: {
                type: "integer",
                minimum: 1,
                maximum: 100,
                default: 20,
              },
            },
            {
              in: "query",
              name: "search",
              schema: { type: "string", maxLength: 100 },
            },
            {
              in: "query",
              name: "category",
              schema: { type: "string", maxLength: 100 },
            },
            {
              in: "query",
              name: "status",
              schema: {
                type: "string",
                enum: ["ACTIVE", "ARCHIVED"],
                default: "ACTIVE",
              },
            },
            {
              in: "query",
              name: "lowStock",
              schema: { type: "string", enum: ["true", "false"] },
            },
          ],
          responses: {
            200: { description: "Inventory items retrieved successfully." },
            401: { description: "Authentication required." },
            403: { description: "Insufficient company permissions." },
          },
        },
        post: {
          tags: ["Inventory"],
          summary: "Create an inventory item",
          security: [{ cookieAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["sku", "name"],
                  properties: {
                    sku: { type: "string", minLength: 2, maxLength: 64 },
                    name: { type: "string", minLength: 2, maxLength: 160 },
                    description: { type: "string", maxLength: 3000 },
                    category: { type: "string", maxLength: 100 },
                    manufacturer: { type: "string", maxLength: 160 },
                    unit: {
                      type: "string",
                      enum: [
                        "PIECE",
                        "PACK",
                        "METER",
                        "LITER",
                        "KILOGRAM",
                        "SET",
                        "OTHER",
                      ],
                      default: "PIECE",
                    },
                    openingQuantity: { type: "number", minimum: 0, default: 0 },
                    reorderLevel: { type: "number", minimum: 0, default: 0 },
                    unitCost: { type: "number", minimum: 0, default: 0 },
                    storageLocation: { type: "string", maxLength: 200 },
                  },
                },
              },
            },
          },
          responses: {
            201: { description: "Inventory item created successfully." },
            409: { description: "The SKU already exists in this company." },
          },
        },
      },

      "/api/v1/inventory/items/{itemId}": {
        parameters: [
          {
            in: "path",
            name: "itemId",
            required: true,
            schema: { type: "string", pattern: "^[a-fA-F0-9]{24}$" },
          },
        ],
        get: {
          tags: ["Inventory"],
          summary: "Get an inventory item",
          security: [{ cookieAuth: [] }],
          responses: {
            200: { description: "Inventory item retrieved successfully." },
            404: { description: "Inventory item not found." },
          },
        },
        patch: {
          tags: ["Inventory"],
          summary: "Update inventory item details",
          description: "Does not allow direct editing of stock quantity.",
          security: [{ cookieAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  minProperties: 1,
                  properties: {
                    name: { type: "string", minLength: 2, maxLength: 160 },
                    description: { type: "string", maxLength: 3000 },
                    category: { type: "string", maxLength: 100 },
                    manufacturer: { type: "string", maxLength: 160 },
                    unit: {
                      type: "string",
                      enum: [
                        "PIECE",
                        "PACK",
                        "METER",
                        "LITER",
                        "KILOGRAM",
                        "SET",
                        "OTHER",
                      ],
                    },
                    reorderLevel: { type: "number", minimum: 0 },
                    unitCost: { type: "number", minimum: 0 },
                    storageLocation: { type: "string", maxLength: 200 },
                  },
                },
              },
            },
          },
          responses: {
            200: { description: "Inventory item updated successfully." },
            404: { description: "Active inventory item not found." },
          },
        },
      },

      "/api/v1/inventory/items/{itemId}/archive": {
        patch: {
          tags: ["Inventory"],
          summary: "Archive an inventory item",
          security: [{ cookieAuth: [] }],
          parameters: [
            {
              in: "path",
              name: "itemId",
              required: true,
              schema: { type: "string", pattern: "^[a-fA-F0-9]{24}$" },
            },
          ],
          requestBody: {
            required: false,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    reason: { type: "string", minLength: 3, maxLength: 500 },
                  },
                },
              },
            },
          },
          responses: {
            200: { description: "Inventory item archived successfully." },
            409: { description: "The item still has stock." },
          },
        },
      },

      "/api/v1/inventory/items/{itemId}/movements": {
        parameters: [
          {
            in: "path",
            name: "itemId",
            required: true,
            schema: { type: "string", pattern: "^[a-fA-F0-9]{24}$" },
          },
        ],
        get: {
          tags: ["Inventory"],
          summary: "List stock movement history",
          security: [{ cookieAuth: [] }],
          responses: {
            200: { description: "Movement history retrieved successfully." },
            404: { description: "Inventory item not found." },
          },
        },
        post: {
          tags: ["Inventory"],
          summary: "Record a stock movement",
          security: [{ cookieAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["type", "quantity"],
                  properties: {
                    type: {
                      type: "string",
                      enum: [
                        "RECEIPT",
                        "ISSUE",
                        "RETURN",
                        "ADJUSTMENT_IN",
                        "ADJUSTMENT_OUT",
                      ],
                    },
                    quantity: { type: "number", exclusiveMinimum: 0 },
                    workOrderId: {
                      type: "string",
                      pattern: "^[a-fA-F0-9]{24}$",
                    },
                    reference: { type: "string", maxLength: 160 },
                    notes: { type: "string", maxLength: 2000 },
                  },
                },
              },
            },
          },
          responses: {
            201: { description: "Stock movement recorded successfully." },
            409: { description: "Insufficient stock or work-order conflict." },
          },
        },
      },

      "/api/v1/inventory/work-orders/{workOrderId}/parts": {
        get: {
          tags: ["Inventory"],
          summary: "List parts movements for a work order",
          security: [{ cookieAuth: [] }],
          parameters: [
            {
              in: "path",
              name: "workOrderId",
              required: true,
              schema: { type: "string", pattern: "^[a-fA-F0-9]{24}$" },
            },
          ],
          responses: {
            200: { description: "Work order parts retrieved successfully." },
            404: { description: "Work order not found." },
          },
        },
      },

      "/api/v1/purchasing/vendors": {
        get: {
          tags: ["Purchasing"],
          summary: "List company vendors",
          security: [{ cookieAuth: [] }],
          parameters: [
            {
              in: "query",
              name: "page",
              schema: { type: "integer", minimum: 1, default: 1 },
            },
            {
              in: "query",
              name: "limit",
              schema: {
                type: "integer",
                minimum: 1,
                maximum: 100,
                default: 20,
              },
            },
            {
              in: "query",
              name: "search",
              schema: { type: "string", maxLength: 100 },
            },
            {
              in: "query",
              name: "status",
              schema: { type: "string", enum: ["ACTIVE", "INACTIVE"] },
            },
          ],
          responses: {
            200: { description: "Vendors retrieved successfully." },
            401: { description: "Authentication required." },
            403: { description: "Insufficient permissions." },
          },
        },
        post: {
          tags: ["Purchasing"],
          summary: "Create a vendor",
          security: [{ cookieAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["name", "code"],
                  properties: {
                    name: { type: "string", minLength: 2, maxLength: 160 },
                    code: { type: "string", minLength: 2, maxLength: 40 },
                    email: { type: "string", format: "email" },
                    phone: { type: "string", maxLength: 40 },
                    contactPerson: { type: "string", maxLength: 160 },
                    taxNumber: { type: "string", maxLength: 80 },
                    website: { type: "string", format: "uri" },
                    paymentTerms: { type: "string", maxLength: 500 },
                    notes: { type: "string", maxLength: 3000 },
                  },
                },
              },
            },
          },
          responses: {
            201: { description: "Vendor created successfully." },
            409: { description: "Vendor code already exists." },
          },
        },
      },

      "/api/v1/purchasing/vendors/{vendorId}": {
        parameters: [
          {
            in: "path",
            name: "vendorId",
            required: true,
            schema: { type: "string", pattern: "^[a-fA-F0-9]{24}$" },
          },
        ],
        get: {
          tags: ["Purchasing"],
          summary: "Get a vendor",
          security: [{ cookieAuth: [] }],
          responses: {
            200: { description: "Vendor retrieved successfully." },
            404: { description: "Vendor not found." },
          },
        },
        patch: {
          tags: ["Purchasing"],
          summary: "Update vendor details",
          security: [{ cookieAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  minProperties: 1,
                  properties: {
                    name: { type: "string", minLength: 2, maxLength: 160 },
                    email: { type: "string", format: "email" },
                    phone: { type: "string", maxLength: 40 },
                    contactPerson: { type: "string", maxLength: 160 },
                    taxNumber: { type: "string", maxLength: 80 },
                    website: { type: "string", format: "uri" },
                    paymentTerms: { type: "string", maxLength: 500 },
                    notes: { type: "string", maxLength: 3000 },
                    status: { type: "string", enum: ["ACTIVE", "INACTIVE"] },
                  },
                },
              },
            },
          },
          responses: {
            200: { description: "Vendor updated successfully." },
            404: { description: "Vendor not found." },
          },
        },
      },

      "/api/v1/purchasing/purchase-orders": {
        get: {
          tags: ["Purchasing"],
          summary: "List purchase orders",
          security: [{ cookieAuth: [] }],
          parameters: [
            {
              in: "query",
              name: "page",
              schema: { type: "integer", minimum: 1, default: 1 },
            },
            {
              in: "query",
              name: "limit",
              schema: {
                type: "integer",
                minimum: 1,
                maximum: 100,
                default: 20,
              },
            },
            {
              in: "query",
              name: "status",
              schema: {
                type: "string",
                enum: [
                  "DRAFT",
                  "SUBMITTED",
                  "APPROVED",
                  "ORDERED",
                  "PARTIALLY_RECEIVED",
                  "RECEIVED",
                  "CANCELLED",
                ],
              },
            },
            {
              in: "query",
              name: "vendorId",
              schema: { type: "string", pattern: "^[a-fA-F0-9]{24}$" },
            },
            {
              in: "query",
              name: "search",
              schema: { type: "string", maxLength: 100 },
            },
          ],
          responses: {
            200: { description: "Purchase orders retrieved successfully." },
          },
        },
        post: {
          tags: ["Purchasing"],
          summary: "Create a draft purchase order",
          security: [{ cookieAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["vendorId", "items"],
                  properties: {
                    vendorId: { type: "string", pattern: "^[a-fA-F0-9]{24}$" },
                    currency: {
                      type: "string",
                      pattern: "^[A-Za-z]{3}$",
                      default: "INR",
                    },
                    taxAmount: { type: "number", minimum: 0, default: 0 },
                    shippingAmount: { type: "number", minimum: 0, default: 0 },
                    expectedDeliveryAt: { type: "string", format: "date-time" },
                    notes: { type: "string", maxLength: 3000 },
                    items: {
                      type: "array",
                      minItems: 1,
                      maxItems: 200,
                      items: {
                        type: "object",
                        required: ["itemId", "quantity", "unitCost"],
                        properties: {
                          itemId: {
                            type: "string",
                            pattern: "^[a-fA-F0-9]{24}$",
                          },
                          quantity: { type: "number", exclusiveMinimum: 0 },
                          unitCost: { type: "number", minimum: 0 },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          responses: {
            201: { description: "Purchase order created successfully." },
            400: { description: "Invalid vendor or inventory item." },
            409: { description: "Purchase order number conflict." },
          },
        },
      },

      "/api/v1/purchasing/purchase-orders/{purchaseOrderId}": {
        parameters: [
          {
            in: "path",
            name: "purchaseOrderId",
            required: true,
            schema: { type: "string", pattern: "^[a-fA-F0-9]{24}$" },
          },
        ],
        get: {
          tags: ["Purchasing"],
          summary: "Get purchase order details",
          security: [{ cookieAuth: [] }],
          responses: {
            200: { description: "Purchase order retrieved successfully." },
            404: { description: "Purchase order not found." },
          },
        },
      },

      "/api/v1/purchasing/purchase-orders/{purchaseOrderId}/submit": {
        post: {
          tags: ["Purchasing"],
          summary: "Submit a draft purchase order",
          security: [{ cookieAuth: [] }],
          parameters: [
            {
              in: "path",
              name: "purchaseOrderId",
              required: true,
              schema: { type: "string" },
            },
          ],
          responses: {
            200: { description: "Purchase order submitted successfully." },
            409: { description: "Invalid purchase order status." },
          },
        },
      },

      "/api/v1/purchasing/purchase-orders/{purchaseOrderId}/approve": {
        post: {
          tags: ["Purchasing"],
          summary: "Approve a submitted purchase order",
          description: "Restricted to company OWNER and ADMIN roles.",
          security: [{ cookieAuth: [] }],
          parameters: [
            {
              in: "path",
              name: "purchaseOrderId",
              required: true,
              schema: { type: "string" },
            },
          ],
          responses: {
            200: { description: "Purchase order approved successfully." },
            403: { description: "Approval permission required." },
            409: { description: "Invalid purchase order status." },
          },
        },
      },

      "/api/v1/purchasing/purchase-orders/{purchaseOrderId}/mark-ordered": {
        post: {
          tags: ["Purchasing"],
          summary: "Mark an approved order as ordered",
          security: [{ cookieAuth: [] }],
          parameters: [
            {
              in: "path",
              name: "purchaseOrderId",
              required: true,
              schema: { type: "string" },
            },
          ],
          responses: {
            200: { description: "Purchase order marked as ordered." },
            409: { description: "Invalid purchase order status." },
          },
        },
      },

      "/api/v1/purchasing/purchase-orders/{purchaseOrderId}/cancel": {
        post: {
          tags: ["Purchasing"],
          summary: "Cancel a purchase order",
          security: [{ cookieAuth: [] }],
          parameters: [
            {
              in: "path",
              name: "purchaseOrderId",
              required: true,
              schema: { type: "string" },
            },
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["reason"],
                  properties: {
                    reason: { type: "string", minLength: 3, maxLength: 1000 },
                  },
                },
              },
            },
          },
          responses: {
            200: { description: "Purchase order cancelled successfully." },
            409: {
              description: "Order cannot be cancelled in its current state.",
            },
          },
        },
      },

      "/api/v1/purchasing/purchase-orders/{purchaseOrderId}/receipts": {
        parameters: [
          {
            in: "path",
            name: "purchaseOrderId",
            required: true,
            schema: { type: "string", pattern: "^[a-fA-F0-9]{24}$" },
          },
        ],
        get: {
          tags: ["Purchasing"],
          summary: "List purchase receipts",
          security: [{ cookieAuth: [] }],
          responses: {
            200: { description: "Purchase receipts retrieved successfully." },
            404: { description: "Purchase order not found." },
          },
        },
        post: {
          tags: ["Purchasing"],
          summary: "Receive goods against a purchase order",
          description:
            "Records received quantities and increases inventory within a database transaction.",
          security: [{ cookieAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["receiptNumber", "items"],
                  properties: {
                    receiptNumber: {
                      type: "string",
                      minLength: 1,
                      maxLength: 100,
                    },
                    deliveryReference: { type: "string", maxLength: 160 },
                    notes: { type: "string", maxLength: 2000 },
                    items: {
                      type: "array",
                      minItems: 1,
                      maxItems: 200,
                      items: {
                        type: "object",
                        required: ["purchaseOrderLineId", "quantityReceived"],
                        properties: {
                          purchaseOrderLineId: {
                            type: "string",
                            pattern: "^[a-fA-F0-9]{24}$",
                          },
                          quantityReceived: {
                            type: "number",
                            exclusiveMinimum: 0,
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          responses: {
            201: { description: "Receipt recorded successfully." },
            409: {
              description:
                "Receipt conflict or quantity exceeds the remaining order.",
            },
          },
        },
      },

      "/api/v1/supplier-invoices": {
        get: {
          tags: ["Supplier Invoices"],
          summary: "List supplier invoices",
          security: [{ cookieAuth: [] }],
          parameters: [
            {
              in: "query",
              name: "page",
              schema: { type: "integer", minimum: 1, default: 1 },
            },
            {
              in: "query",
              name: "limit",
              schema: {
                type: "integer",
                minimum: 1,
                maximum: 100,
                default: 20,
              },
            },
            {
              in: "query",
              name: "status",
              schema: {
                type: "string",
                enum: ["DRAFT", "POSTED", "PARTIALLY_PAID", "PAID", "VOID"],
              },
            },
            { in: "query", name: "vendorId", schema: { type: "string" } },
            {
              in: "query",
              name: "purchaseOrderId",
              schema: { type: "string" },
            },
            {
              in: "query",
              name: "overdueOnly",
              schema: { type: "string", enum: ["true", "false"] },
            },
          ],
          responses: {
            200: { description: "Supplier invoices retrieved successfully." },
            401: { description: "Authentication required." },
            403: { description: "Insufficient permissions." },
          },
        },
        post: {
          tags: ["Supplier Invoices"],
          summary: "Create a supplier invoice draft",
          security: [{ cookieAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: [
                    "vendorId",
                    "purchaseOrderId",
                    "invoiceNumber",
                    "invoiceDate",
                    "dueDate",
                    "lines",
                  ],
                  properties: {
                    vendorId: { type: "string" },
                    purchaseOrderId: { type: "string" },
                    invoiceNumber: { type: "string", maxLength: 100 },
                    invoiceDate: { type: "string", format: "date-time" },
                    dueDate: { type: "string", format: "date-time" },
                    taxAmount: { type: "number", minimum: 0, default: 0 },
                    shippingAmount: { type: "number", minimum: 0, default: 0 },
                    notes: { type: "string", maxLength: 3000 },
                    lines: {
                      type: "array",
                      minItems: 1,
                      maxItems: 200,
                      items: {
                        type: "object",
                        required: [
                          "purchaseOrderLineId",
                          "quantity",
                          "unitCost",
                        ],
                        properties: {
                          purchaseOrderLineId: { type: "string" },
                          quantity: { type: "number", exclusiveMinimum: 0 },
                          unitCost: { type: "number", minimum: 0 },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          responses: {
            201: { description: "Supplier invoice draft created." },
            400: { description: "Invalid supplier, order, or invoice data." },
            409: {
              description:
                "Duplicate invoice number or invoicing quantity conflict.",
            },
          },
        },
      },

      "/api/v1/supplier-invoices/{invoiceId}": {
        parameters: [
          {
            in: "path",
            name: "invoiceId",
            required: true,
            schema: { type: "string", pattern: "^[a-fA-F0-9]{24}$" },
          },
        ],
        get: {
          tags: ["Supplier Invoices"],
          summary: "Get supplier invoice details",
          security: [{ cookieAuth: [] }],
          responses: {
            200: { description: "Invoice retrieved successfully." },
            404: { description: "Invoice not found." },
          },
        },
      },

      "/api/v1/supplier-invoices/{invoiceId}/post": {
        post: {
          tags: ["Supplier Invoices"],
          summary: "Post a supplier invoice",
          security: [{ cookieAuth: [] }],
          parameters: [
            {
              in: "path",
              name: "invoiceId",
              required: true,
              schema: { type: "string", pattern: "^[a-fA-F0-9]{24}$" },
            },
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: { type: "object", additionalProperties: false },
              },
            },
          },
          responses: {
            200: { description: "Invoice posted successfully." },
            409: { description: "Invoice is not in a postable state." },
          },
        },
      },

      "/api/v1/supplier-invoices/{invoiceId}/void": {
        post: {
          tags: ["Supplier Invoices"],
          summary: "Void an eligible supplier invoice",
          security: [{ cookieAuth: [] }],
          parameters: [
            {
              in: "path",
              name: "invoiceId",
              required: true,
              schema: { type: "string", pattern: "^[a-fA-F0-9]{24}$" },
            },
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["reason"],
                  properties: {
                    reason: { type: "string", minLength: 3, maxLength: 1000 },
                  },
                  additionalProperties: false,
                },
              },
            },
          },
          responses: {
            200: { description: "Invoice voided successfully." },
            409: {
              description: "Invoice cannot be voided in its current state.",
            },
          },
        },
      },

      "/api/v1/supplier-invoices/{invoiceId}/payments": {
        parameters: [
          {
            in: "path",
            name: "invoiceId",
            required: true,
            schema: { type: "string", pattern: "^[a-fA-F0-9]{24}$" },
          },
        ],
        get: {
          tags: ["Supplier Invoices"],
          summary: "List payments for an invoice",
          security: [{ cookieAuth: [] }],
          parameters: [
            {
              in: "query",
              name: "page",
              schema: { type: "integer", minimum: 1, default: 1 },
            },
            {
              in: "query",
              name: "limit",
              schema: {
                type: "integer",
                minimum: 1,
                maximum: 100,
                default: 20,
              },
            },
          ],
          responses: {
            200: { description: "Payment history retrieved successfully." },
            404: { description: "Invoice not found." },
          },
        },
        post: {
          tags: ["Supplier Invoices"],
          summary: "Record a vendor payment",
          security: [{ cookieAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["amount", "method", "paidAt"],
                  properties: {
                    amount: { type: "number", exclusiveMinimum: 0 },
                    method: {
                      type: "string",
                      enum: [
                        "BANK_TRANSFER",
                        "UPI",
                        "CHEQUE",
                        "CASH",
                        "CARD",
                        "OTHER",
                      ],
                    },
                    reference: { type: "string", maxLength: 160 },
                    paidAt: { type: "string", format: "date-time" },
                    notes: { type: "string", maxLength: 2000 },
                  },
                  additionalProperties: false,
                },
              },
            },
          },
          responses: {
            201: { description: "Vendor payment recorded successfully." },
            409: {
              description:
                "Payment exceeds the invoice balance or invoice is not payable.",
            },
          },
        },
      },
      "/notifications": {
        get: {
          tags: ["Notifications"],
          summary: "List the current user's notifications",
          parameters: [
            {
              in: "query",
              name: "page",
              schema: { type: "integer", minimum: 1, default: 1 },
            },
            {
              in: "query",
              name: "limit",
              schema: {
                type: "integer",
                minimum: 1,
                maximum: 100,
                default: 20,
              },
            },
            {
              in: "query",
              name: "unreadOnly",
              schema: { type: "boolean", default: false },
            },
            {
              in: "query",
              name: "type",
              schema: { type: "string" },
            },
          ],
          responses: {
            200: { description: "Notifications retrieved successfully." },
            401: { description: "Authentication required." },
            403: { description: "Active company membership required." },
          },
        },
      },

      "/notifications/read-all": {
        patch: {
          tags: ["Notifications"],
          summary: "Mark all current user's notifications as read",
          responses: {
            200: { description: "Notifications marked as read." },
            401: { description: "Authentication required." },
            403: { description: "Active company membership required." },
          },
        },
      },

      "/notifications/{notificationId}/read": {
        patch: {
          tags: ["Notifications"],
          summary: "Mark a notification as read",
          parameters: [
            {
              in: "path",
              name: "notificationId",
              required: true,
              schema: { type: "string" },
            },
          ],
          responses: {
            200: { description: "Notification marked as read." },
            404: { description: "Notification not found." },
          },
        },
      },

      "/notifications/{notificationId}": {
        delete: {
          tags: ["Notifications"],
          summary: "Dismiss a notification",
          parameters: [
            {
              in: "path",
              name: "notificationId",
              required: true,
              schema: { type: "string" },
            },
          ],
          responses: {
            200: { description: "Notification dismissed." },
            404: { description: "Notification not found." },
          },
        },
      },
      "/audit-logs": {
        get: {
          tags: ["Audit Logs"],
          summary: "List audit history for the active company",
          parameters: [
            {
              in: "query",
              name: "page",
              schema: { type: "integer", minimum: 1, default: 1 },
            },
            {
              in: "query",
              name: "limit",
              schema: {
                type: "integer",
                minimum: 1,
                maximum: 100,
                default: 25,
              },
            },
            {
              in: "query",
              name: "action",
              schema: { type: "string" },
            },
            {
              in: "query",
              name: "entityType",
              schema: { type: "string" },
            },
            {
              in: "query",
              name: "entityId",
              schema: { type: "string" },
            },
            {
              in: "query",
              name: "outcome",
              schema: {
                type: "string",
                enum: ["SUCCESS", "FAILURE", "DENIED"],
              },
            },
            {
              in: "query",
              name: "actorId",
              schema: { type: "string" },
            },
            {
              in: "query",
              name: "from",
              schema: { type: "string", format: "date-time" },
            },
            {
              in: "query",
              name: "to",
              schema: { type: "string", format: "date-time" },
            },
          ],
          responses: {
            200: { description: "Audit history retrieved successfully." },
            401: { description: "Authentication required." },
            403: { description: "Company administrator access required." },
          },
        },
      },

      "/audit-logs/{auditLogId}": {
        get: {
          tags: ["Audit Logs"],
          summary: "Get one audit entry",
          parameters: [
            {
              in: "path",
              name: "auditLogId",
              required: true,
              schema: { type: "string" },
            },
          ],
          responses: {
            200: { description: "Audit entry retrieved successfully." },
            401: { description: "Authentication required." },
            403: { description: "Company administrator access required." },
            404: { description: "Audit entry not found." },
          },
        },
      },
      "/reports/overview": {
        get: {
          tags: ["Reports"],
          summary: "Get company overview metrics",
          responses: {
            200: { description: "Overview report retrieved successfully." },
            401: { description: "Authentication required." },
            403: { description: "Report access denied." },
          },
        },
      },

      "/reports/tickets": {
        get: {
          tags: ["Reports"],
          summary: "Get ticket status breakdown and creation trend",
          parameters: [
            {
              in: "query",
              name: "from",
              schema: { type: "string", format: "date-time" },
            },
            {
              in: "query",
              name: "to",
              schema: { type: "string", format: "date-time" },
            },
            {
              in: "query",
              name: "interval",
              schema: {
                type: "string",
                enum: ["day", "week", "month"],
                default: "day",
              },
            },
          ],
          responses: {
            200: { description: "Ticket report retrieved successfully." },
            400: { description: "Invalid date range or query." },
            403: { description: "Report access denied." },
          },
        },
      },

      "/reports/work-orders": {
        get: {
          tags: ["Reports"],
          summary: "Get work order status, priority and overdue metrics",
          parameters: [
            {
              in: "query",
              name: "from",
              schema: { type: "string", format: "date-time" },
            },
            {
              in: "query",
              name: "to",
              schema: { type: "string", format: "date-time" },
            },
          ],
          responses: {
            200: { description: "Work order report retrieved successfully." },
            403: { description: "Report access denied." },
          },
        },
      },

      "/reports/assets": {
        get: {
          tags: ["Reports"],
          summary: "Get asset status and category metrics",
          parameters: [
            {
              in: "query",
              name: "from",
              schema: { type: "string", format: "date-time" },
            },
            {
              in: "query",
              name: "to",
              schema: { type: "string", format: "date-time" },
            },
          ],
          responses: {
            200: { description: "Asset report retrieved successfully." },
            403: { description: "Report access denied." },
          },
        },
      },

      "/reports/maintenance": {
        get: {
          tags: ["Reports"],
          summary: "Get preventive maintenance schedule metrics",
          responses: {
            200: {
              description:
                "Preventive maintenance report retrieved successfully.",
            },
            403: { description: "Report access denied." },
          },
        },
      },
      "/subscriptions/plans": {
        get: {
          tags: ["Subscriptions"],
          summary: "List active subscription plans",
          responses: {
            200: { description: "Subscription plans retrieved successfully." },
          },
        },
      },

      "/subscriptions/current": {
        get: {
          tags: ["Subscriptions"],
          summary: "Get the active company's subscription",
          responses: {
            200: { description: "Subscription retrieved successfully." },
            401: { description: "Authentication required." },
            403: { description: "Billing access denied." },
          },
        },
      },

      "/subscriptions/checkout": {
        post: {
          tags: ["Subscriptions"],
          summary: "Create a payment checkout order",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["planId"],
                  properties: {
                    planId: { type: "string" },
                  },
                },
              },
            },
          },
          responses: {
            201: { description: "Checkout order created successfully." },
            400: { description: "Invalid subscription plan or price." },
            403: { description: "Billing access denied." },
            409: { description: "Subscription conflict." },
          },
        },
      },

      "/subscriptions/verify": {
        post: {
          tags: ["Subscriptions"],
          summary: "Verify a checkout payment",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["planId", "orderId", "paymentId", "signature"],
                  properties: {
                    planId: { type: "string" },
                    orderId: { type: "string" },
                    paymentId: { type: "string" },
                    signature: { type: "string" },
                  },
                },
              },
            },
          },
          responses: {
            200: { description: "Subscription payment verified successfully." },
            400: { description: "Payment signature or details are invalid." },
            404: { description: "Billing order not found." },
            409: { description: "Payment not captured or billing conflict." },
          },
        },
      },

      "/subscriptions/invoices": {
        get: {
          tags: ["Subscriptions"],
          summary: "List billing history for the active company",
          parameters: [
            {
              in: "query",
              name: "page",
              schema: { type: "integer", minimum: 1, default: 1 },
            },
            {
              in: "query",
              name: "limit",
              schema: {
                type: "integer",
                minimum: 1,
                maximum: 100,
                default: 20,
              },
            },
          ],
          responses: {
            200: { description: "Billing history retrieved successfully." },
            403: { description: "Billing access denied." },
          },
        },
      },

      "/billing-webhooks/razorpay": {
        post: {
          tags: ["Billing Webhooks"],
          summary: "Receive a signed Razorpay webhook",
          description:
            "The endpoint verifies the provider signature against the original raw request body.",
          responses: {
            200: { description: "Webhook accepted or already processed." },
            400: { description: "Invalid webhook signature or payload." },
            500: {
              description:
                "Webhook processing failed; provider retry may be needed.",
            },
          },
        },
      },

      "/platform-admin/companies": {
        get: {
          tags: ["Platform Administration"],
          summary: "List companies across the platform",
          security: [{ sessionCookie: [] }],
          parameters: [
            {
              in: "query",
              name: "page",
              schema: { type: "integer", minimum: 1 },
            },
            {
              in: "query",
              name: "limit",
              schema: { type: "integer", minimum: 1, maximum: 100 },
            },
            {
              in: "query",
              name: "search",
              schema: { type: "string" },
            },
            {
              in: "query",
              name: "platformStatus",
              schema: {
                type: "string",
                enum: ["ACTIVE", "SUSPENDED"],
              },
            },
          ],
          responses: {
            200: { description: "Companies retrieved" },
            401: { description: "Authentication required" },
            403: { description: "Platform administrator required" },
          },
        },
      },
      "/platform-admin/companies/{companyId}": {
        get: {
          tags: ["Platform Administration"],
          summary: "Get company details and subscription",
          security: [{ sessionCookie: [] }],
          parameters: [
            {
              in: "path",
              name: "companyId",
              required: true,
              schema: { type: "string" },
            },
          ],
          responses: {
            200: { description: "Company details retrieved" },
            401: { description: "Authentication required" },
            403: { description: "Platform administrator required" },
            404: { description: "Company not found" },
          },
        },
      },
      "/platform-admin/companies/{companyId}/members": {
        get: {
          tags: ["Platform Administration"],
          summary: "List company memberships",
          security: [{ sessionCookie: [] }],
          parameters: [
            {
              in: "path",
              name: "companyId",
              required: true,
              schema: { type: "string" },
            },
          ],
          responses: {
            200: { description: "Company members retrieved" },
            401: { description: "Authentication required" },
            403: { description: "Platform administrator required" },
          },
        },
      },
      "/platform-admin/companies/{companyId}/suspend": {
        post: {
          tags: ["Platform Administration"],
          summary: "Suspend a company",
          security: [{ sessionCookie: [] }],
          parameters: [
            {
              in: "path",
              name: "companyId",
              required: true,
              schema: { type: "string" },
            },
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["reason"],
                  properties: {
                    reason: { type: "string", minLength: 3, maxLength: 1000 },
                  },
                },
              },
            },
          },
          responses: {
            200: { description: "Company suspended" },
            401: { description: "Authentication required" },
            403: { description: "Platform administrator required" },
          },
        },
      },
      "/platform-admin/companies/{companyId}/reactivate": {
        post: {
          tags: ["Platform Administration"],
          summary: "Reactivate a company",
          security: [{ sessionCookie: [] }],
          parameters: [
            {
              in: "path",
              name: "companyId",
              required: true,
              schema: { type: "string" },
            },
          ],
          responses: {
            200: { description: "Company reactivated" },
            401: { description: "Authentication required" },
            403: { description: "Platform administrator required" },
          },
        },
      },
      "/platform-admin/plans": {
        get: {
          tags: ["Platform Administration"],
          summary: "List subscription plans, including inactive plans",
          security: [{ sessionCookie: [] }],
          responses: {
            200: { description: "Plans retrieved" },
            401: { description: "Authentication required" },
            403: { description: "Platform administrator required" },
          },
        },
        post: {
          tags: ["Platform Administration"],
          summary: "Create a subscription plan",
          security: [{ sessionCookie: [] }],
          responses: {
            201: { description: "Plan created" },
            401: { description: "Authentication required" },
            403: { description: "Platform administrator required" },
          },
        },
      },
      "/platform-admin/plans/{planId}": {
        patch: {
          tags: ["Platform Administration"],
          summary: "Update a subscription plan",
          security: [{ sessionCookie: [] }],
          parameters: [
            {
              in: "path",
              name: "planId",
              required: true,
              schema: { type: "string" },
            },
          ],
          responses: {
            200: { description: "Plan updated" },
            401: { description: "Authentication required" },
            403: { description: "Platform administrator required" },
            404: { description: "Plan not found" },
          },
        },
      },
      "/platform-admin/plans/{planId}/status": {
        patch: {
          tags: ["Platform Administration"],
          summary: "Activate or deactivate a subscription plan",
          security: [{ sessionCookie: [] }],
          parameters: [
            {
              in: "path",
              name: "planId",
              required: true,
              schema: { type: "string" },
            },
          ],
          responses: {
            200: { description: "Plan status updated" },
            401: { description: "Authentication required" },
            403: { description: "Platform administrator required" },
          },
        },
      },
      "/platform-admin/subscriptions": {
        get: {
          tags: ["Platform Administration"],
          summary: "List subscriptions across the platform",
          security: [{ sessionCookie: [] }],
          parameters: [
            {
              in: "query",
              name: "status",
              schema: {
                type: "string",
                enum: [
                  "TRIALING",
                  "ACTIVE",
                  "PAST_DUE",
                  "CANCELLED",
                  "EXPIRED",
                ],
              },
            },
            {
              in: "query",
              name: "companyId",
              schema: { type: "string" },
            },
          ],
          responses: {
            200: { description: "Subscriptions retrieved" },
            401: { description: "Authentication required" },
            403: { description: "Platform administrator required" },
          },
        },
      },
    },
    components: {
      schemas: {
        HealthResponse: {
          type: "object",
          required: ["success", "data", "meta"],
          properties: {
            success: {
              type: "boolean",
              const: true,
            },
            data: {
              type: "object",
              required: ["status", "service"],
              properties: {
                status: {
                  type: "string",
                  const: "ok",
                },
                service: {
                  type: "string",
                  const: "FixFlow API",
                },
              },
            },
            meta: {
              type: "object",
              properties: {
                requestId: {
                  type: "string",
                },
              },
            },
          },
        },
      },
    },
  },
  apis: [],
};

export const openapiSpecification = swaggerJsdoc(options);
