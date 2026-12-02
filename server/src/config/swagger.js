import { fileURLToPath } from "node:url";
import swaggerJsdoc from "swagger-jsdoc";

// Tài liệu được gom từ comment @openapi trong các file *.routes.js / routes/index.js
export const swaggerSpec = swaggerJsdoc({
  definition: {
    openapi: "3.0.3",
    info: {
      title: "LBX HOBBY API",
      version: "1.0.0",
      description: "Đặc tả đầy đủ nằm trong API.md ở thư mục gốc dự án.",
    },
    servers: [{ url: "/api/v1" }],
    components: {
      securitySchemes: { bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" } },
    },
  },
  apis: [fileURLToPath(new URL("../modules/**/*.routes.js", import.meta.url)), fileURLToPath(new URL("../routes/*.js", import.meta.url))].map((p) => p.replace(/\\/g, "/")),
});
