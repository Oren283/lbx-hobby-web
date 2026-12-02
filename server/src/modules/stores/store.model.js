import mongoose from "mongoose";
import { toJSONPlugin } from "../../utils/mongoose.js";
import { STORE_STATUS } from "../../constants/enums.js";

// API.md §2.8
const storeSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    province: { type: String, required: true, trim: true },
    address: { type: String, required: true, trim: true },
    phone: { type: String, default: "" },
    mapQuery: { type: String, default: "" },
    status: { type: String, enum: STORE_STATUS, default: "OPEN" },
  },
  { timestamps: true, collection: "stores" },
);

storeSchema.plugin(toJSONPlugin);

export const Store = mongoose.model("Store", storeSchema);
