// Danh mục công cụ của LBX Bot (API.md §6.8 Tool registry): 15 nhóm, mỗi nhóm một hoặc vài hàm Gemini.
import { productFunctions } from "./product.tools.js";
import { commerceFunctions } from "./commerce.tools.js";
import { knowledgeFunctions } from "./knowledge.tools.js";

export { createRuntime } from "./registry.js";
export { planTools, parseFilters, extractAttributes, refinesPrevious, refinesSearch, ROUTED } from "./router.js";
import { ROUTED } from "./router.js";
export { categoryFilter } from "./product.tools.js";

/** Mọi hàm của registry. */
export const FUNCTIONS = [...productFunctions, ...commerceFunctions, ...knowledgeFunctions];

/** 15 nhóm công cụ, theo thứ tự hiển thị ở admin. */
export const TOOLS = [
  ["ProductSearchTool", "Tìm kiếm sản phẩm theo từ khóa, danh mục"],
  ["AttributeSearchTool", "Tìm theo thuộc tính sản phẩm (đặc điểm, danh mục)"],
  ["SemanticSearchTool", "Tìm theo ngữ nghĩa (vector)"],
  ["HybridSearchTool", "Kết hợp từ khóa, tìm gần đúng và ngữ nghĩa"],
  ["ProductDetailTool", "Thông tin chi tiết, đánh giá"],
  ["ProductCompareTool", "So sánh sản phẩm"],
  ["RecommendationTool", "Tư vấn, gợi ý, mẫu tương tự"],
  ["InventoryTool", "Kiểm tra tồn kho, cửa hàng có hàng"],
  ["PricingTool", "Kiểm tra giá bán"],
  ["PromotionTool", "Flash sale, mã giảm giá"],
  ["CartTool", "Tính thử giỏ hàng, sản phẩm yêu thích"],
  ["OrderTool", "Tra cứu đơn hàng của khách"],
  ["PaymentTool", "Kiểm tra thanh toán đơn hàng"],
  ["KnowledgeBaseTool", "Tra cứu kiến thức (RAG), tin tức"],
  ["PolicyTool", "Chính sách cửa hàng, danh sách cửa hàng"],
].map(([tool, description]) => ({ tool, description, functions: FUNCTIONS.filter((f) => f.tool === tool).map(({ name, description: d }) => ({ name, description: d, routed: ROUTED.has(name) })) }));
