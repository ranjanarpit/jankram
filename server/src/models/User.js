import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, 'Name is required'], trim: true, maxlength: 80 },
    email: {
      type: String,
      required: [true, 'Email is required'],
      trim: true,
      lowercase: true,
      unique: true,
      match: [/^[a-z0-9._%+-]+@jankram\.gov\.in$/, 'Email must be in the format name@jankram.gov.in'],
    },
    passwordHash: { type: String, required: true, select: false },
    // 'owner' is a hidden recovery account: it can only reset other users' credentials (see routes/owner.js).
    role: { type: String, enum: ['owner', 'admin', 'staff'], required: true, default: 'staff' },
    office: { type: mongoose.Schema.Types.ObjectId, ref: 'Office', default: null },
    counter: { type: mongoose.Schema.Types.ObjectId, ref: 'Counter', default: null },
    active: { type: Boolean, default: true },
    tokenVersion: { type: Number, default: 0 },
    credentialsChangedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

userSchema.methods.verifyPassword = function verifyPassword(plain) {
  return bcrypt.compare(plain, this.passwordHash);
};
userSchema.statics.hashPassword = (plain) => bcrypt.hash(plain, 10);

export default mongoose.model('User', userSchema);