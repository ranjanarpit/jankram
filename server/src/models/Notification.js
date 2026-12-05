import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema({
  token: { type: mongoose.Schema.Types.ObjectId, ref: 'Token', required: true },
  type: {
    type: String,
    enum: ['confirmation', 'approaching', 'called', 'delay', 'skipped', 'cancelled', 'rescheduled'],
    required: true,
  },
  channel: { type: String, enum: ['sms', 'email'], required: true },
  to: { type: String, required: true },
  message: { type: String, required: true },
  // sent = delivered to provider, logged = no provider configured (console only), failed = provider error
  status: { type: String, enum: ['sent', 'logged', 'failed'], default: 'logged' },
  error: { type: String, default: '' },
  createdAt: { type: Date, default: Date.now },
});

notificationSchema.index({ token: 1, createdAt: -1 });

export default mongoose.model('Notification', notificationSchema);
