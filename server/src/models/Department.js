import mongoose from 'mongoose';

const departmentSchema = new mongoose.Schema(
  {
    office: { type: mongoose.Schema.Types.ObjectId, ref: 'Office', required: [true, 'Office is required'] },
    name: { type: String, required: [true, 'Department name is required'], trim: true, maxlength: 120 },
    // Display order on the home and booking pages (lower first; ties sort by name).
    order: { type: Number, default: 0 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

departmentSchema.index({ office: 1, name: 1 }, { unique: true });

export default mongoose.model('Department', departmentSchema);