import mongoose from 'mongoose';

const counterSchema = new mongoose.Schema(
  {
    office: { type: mongoose.Schema.Types.ObjectId, ref: 'Office', required: [true, 'Office is required'] },
    name: { type: String, required: [true, 'Counter name is required'], trim: true, maxlength: 40 },
    services: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Service' }],
    status: { type: String, enum: ['closed', 'open', 'paused'], default: 'closed' },
    // The token this counter is currently handling. Updated atomically so a counter
    // can never hold two tokens at once, even with double-clicks or parallel requests.
    currentToken: { type: mongoose.Schema.Types.ObjectId, ref: 'Token', default: null },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

counterSchema.index({ office: 1, name: 1 }, { unique: true });

export default mongoose.model('Counter', counterSchema);
