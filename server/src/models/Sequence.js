import mongoose from 'mongoose';

// One document per (service, date): { _id: "<serviceId>:<YYYY-MM-DD>", seq: <last issued number> }
// Incremented atomically with $inc, which is what makes token allocation conflict-free.
const sequenceSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  seq: { type: Number, default: 0 },
});

export default mongoose.model('Sequence', sequenceSchema);
