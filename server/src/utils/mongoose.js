// API.md §1.2: trả "id" thay cho "_id", bỏ "__v", không bao giờ trả passwordHash.
export function toJSONPlugin(schema) {
  const transform = (_doc, ret) => {
    if (ret._id !== undefined) ret.id = String(ret._id);
    delete ret._id;
    delete ret.__v;
    delete ret.passwordHash;
    return ret;
  };
  schema.set("toJSON", { virtuals: false, versionKey: false, transform });
  schema.set("toObject", { versionKey: false, transform });
}
