// Gom toàn bộ route của API v1. Mount tại /api/v1 trong app.js.
import { Router } from "express";
import mongoose from "mongoose";

import authRoutes from "../modules/auth/auth.routes.js";
import meRoutes from "../modules/customers/me.routes.js";
import staffRoutes, { manageRouter as staffManageRouter } from "../modules/staff/staff.routes.js";
import * as categories from "../modules/categories/category.routes.js";
import * as products from "../modules/products/product.routes.js";
import uploadRoutes from "../modules/uploads/upload.routes.js";
import * as orders from "../modules/orders/order.routes.js";
import * as stores from "../modules/stores/store.routes.js";
import * as suppliers from "../modules/suppliers/supplier.routes.js";
import * as inventory from "../modules/inventory/inventory.routes.js";
import * as auditRoutes from "../modules/audit/audit.routes.js";
import * as reviews from "../modules/reviews/review.routes.js";
import * as posts from "../modules/posts/post.routes.js";
import * as promos from "../modules/promos/promo.routes.js";
import * as customerAdmin from "../modules/customers/customerAdmin.routes.js";
import * as dashboard from "../modules/dashboard/dashboard.routes.js";
import * as chat from "../modules/chat/chat.routes.js";
import * as chatbot from "../modules/chat/chatbot.routes.js";
import * as payments from "../modules/payments/payment.routes.js";
import * as preorders from "../modules/preorders/preorder.routes.js";
import * as branches from "../modules/branches/branch.routes.js";
import * as returns from "../modules/returns/return.routes.js";

const router = Router();

/**
 * @openapi
 * /health:
 *   get:
 *     tags: [Hệ thống]
 *     summary: Kiểm tra server và kết nối MongoDB
 *     responses:
 *       200: { description: OK }
 */
router.get("/health", (_req, res) => {
  res.json({ data: { status: "ok", db: mongoose.connection.readyState === 1 ? "up" : "down", time: new Date().toISOString() } });
});

/* ───── Storefront (client) ───── */
router.use("/auth", authRoutes);
router.use("/me/orders", orders.meRouter);
router.use("/me", meRoutes);
router.use("/categories", categories.publicRouter);
router.use("/products/:slug/reviews", reviews.publicRouter); // trước /products để không bị nuốt
router.use("/products", products.publicRouter);
router.use("/posts", posts.publicRouter);
router.use("/stores", stores.publicRouter);
router.use("/checkout", orders.checkoutRouter);
router.use("/orders/:code/returns", returns.publicRouter); // trước /orders
router.use("/orders", orders.publicRouter);
router.use("/chat", chat.publicRouter);

/* ───── Webhook (server-to-server) ───── */
router.use("/webhooks", orders.webhookRouter);

/* ───── Admin ───── */
router.use("/admin/categories", categories.adminRouter);
router.use("/admin/products", products.adminRouter);
router.use("/admin/orders", orders.adminRouter);
router.use("/admin/suppliers", suppliers.adminRouter);
router.use("/admin/audit-logs", auditRoutes.adminRouter);
router.use("/admin/reviews", reviews.adminRouter);
router.use("/admin/posts", posts.adminRouter);
router.use("/admin/stores", stores.adminRouter);
router.use("/admin/promos", promos.adminRouter);
router.use("/promos", promos.publicRouter);
router.use("/admin/staff", staffManageRouter);
router.use("/admin/customers", customerAdmin.adminRouter);
router.use("/admin/uploads", uploadRoutes);
router.use("/admin/assistant", chat.adminRouter);
router.use("/admin/chatbot", chatbot.adminRouter);
router.use("/admin/payments", payments.adminRouter);
router.use("/admin/preorders", preorders.adminRouter);
router.use("/admin/returns", returns.adminRouter);
router.use("/admin", branches.adminRouter); // /admin/branches, /admin/stock/branches, /admin/stock/transfers, /admin/stock/exports
router.use("/admin", dashboard.adminRouter); // /admin/dashboard, /admin/notifications
router.use("/admin", inventory.adminRouter); // /admin/inventory, /admin/stock-moves, /admin/stock/*
router.use("/admin", staffRoutes); // /admin/auth/*, /admin/me, /admin/roles

export default router;
