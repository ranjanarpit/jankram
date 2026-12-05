import mongoose from 'mongoose';

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

const officeSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, 'Office name is required'], trim: true, maxlength: 120 },
    code: {
      type: String,
      required: [true, 'Office code is required'],
      trim: true,
      uppercase: true,
      maxlength: 12,
      unique: true,
    },
    address: { type: String, trim: true, maxlength: 240, default: '' },
    openTime: { type: String, default: '09:30', match: [HHMM, 'Opening time must be in HH:MM format'] },
    closeTime: { type: String, default: '17:30', match: [HHMM, 'Closing time must be in HH:MM format'] },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export default mongoose.model('Office', officeSchema);
