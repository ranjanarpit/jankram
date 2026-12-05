import mongoose from 'mongoose';

const { Schema } = mongoose;

export const TOKEN_STATUSES = ['waiting', 'called', 'in_progress', 'completed', 'skipped', 'cancelled', 'expired'];

const tokenSchema = new Schema({
  office: { type: Schema.Types.ObjectId, ref: 'Office', required: true },
  department: { type: Schema.Types.ObjectId, ref: 'Department', required: true },
  service: { type: Schema.Types.ObjectId, ref: 'Service', required: true },

  code: { type: String, required: true }, // e.g. A-014
  seq: { type: Number, required: true },
  date: { type: String, required: true }, // booking date, YYYY-MM-DD (office time zone)
  trackingId: { type: String, required: true, unique: true }, // unguessable id used in the tracking link

  name: { type: String, required: true, trim: true, maxlength: 80 },
  mobile: { type: String, required: true },
  email: { type: String, trim: true, lowercase: true, default: '' },

  status: { type: String, enum: TOKEN_STATUSES, default: 'waiting' },
  priority: { type: Boolean, default: false },
  priorityReason: { type: String, trim: true, maxlength: 120, default: '' },
  source: { type: String, enum: ['online', 'admin'], default: 'online' },
  counter: { type: Schema.Types.ObjectId, ref: 'Counter', default: null },

  createdAt: { type: Date, default: Date.now },
  // When the token joins the live queue (booking time, or service start time for early / advance bookings).
  // Used for ordering and for measuring real waiting time.
  queuedAt: { type: Date, default: Date.now },
  calledAt: { type: Date, default: null },
  startedAt: { type: Date, default: null },
  completedAt: { type: Date, default: null },
  skippedAt: { type: Date, default: null },
  cancelledAt: { type: Date, default: null },
  recalls: { type: Number, default: 0 },

  notified: {
    _id: false,
    approaching: { type: Boolean, default: false },
    delay: { type: Boolean, default: false },
    called: { type: Boolean, default: false },
  },
});

// Conflict-free allocation: two tokens can never share a number for a service on a date.
tokenSchema.index({ service: 1, date: 1, seq: 1 }, { unique: true });
tokenSchema.index({ office: 1, date: 1, status: 1 });
tokenSchema.index({ mobile: 1, date: 1 });
tokenSchema.index({ code: 1, mobile: 1 });
tokenSchema.index({ calledAt: 1 });

export default mongoose.model('Token', tokenSchema);
