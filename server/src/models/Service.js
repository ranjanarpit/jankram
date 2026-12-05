import mongoose from 'mongoose';

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

const serviceSchema = new mongoose.Schema(
  {
    office: { type: mongoose.Schema.Types.ObjectId, ref: 'Office', required: [true, 'Office is required'] },
    department: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', required: [true, 'Department is required'] },
    name: { type: String, required: [true, 'Service name is required'], trim: true, maxlength: 120 },
    // Letter(s) used in the token number, e.g. "A" -> A-001. Unique within an office.
    prefix: {
      type: String,
      required: [true, 'Token prefix is required'],
      trim: true,
      uppercase: true,
      match: [/^[A-Z]{1,3}$/, 'Token prefix must be 1-3 letters'],
    },
    avgDurationMin: { type: Number, default: 10, min: [1, 'Average duration must be at least 1 minute'], max: 240 },
    dailyTokenLimit: { type: Number, default: 100, min: [1, 'Daily token limit must be at least 1'], max: 5000 },
    startTime: { type: String, default: '09:30', match: [HHMM, 'Start time must be in HH:MM format'] },
    endTime: { type: String, default: '17:00', match: [HHMM, 'End time must be in HH:MM format'] },
    allowCancel: { type: Boolean, default: true },
    allowReschedule: { type: Boolean, default: true },
    // Display order inside its department (lower first; ties sort by name).
    order: { type: Number, default: 0 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

serviceSchema.index({ office: 1, prefix: 1 }, { unique: true });
serviceSchema.index({ office: 1, name: 1 }, { unique: true });

serviceSchema.pre('validate', function checkTimes(next) {
  if (this.startTime && this.endTime && this.startTime >= this.endTime) {
    this.invalidate('endTime', 'End time must be later than start time');
  }
  next();
});

export default mongoose.model('Service', serviceSchema);