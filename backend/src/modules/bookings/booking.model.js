const mongoose = require("mongoose");
const { BOOKING_STATUS, ROLES } = require("../../constants/app.constants");
// BOOKING ADDRESS SNAPSHOT
const bookingAddressSchema = new mongoose.Schema(
  {
    label: {
      type: String,
      default: "",
    },
    addressLine1: {
      type: String,
      required: true,
    },
    addressLine2: {
      type: String,
      default: "",
    },
    area: {
      type: String,
      required: true,
    },
    city: {
      type: String,
      required: true,
    },
    state: {
      type: String,
      required: true,
    },
    pincode: {
      type: String,
      required: true,
    },
    landmark: {
      type: String,
      default: "",
    },
  },
  { _id: false },
);

const bookingSchema = new mongoose.Schema(
  {
    userEmail: { type: String, required: true },
    serviceName: { type: String, required: true },
    serviceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Service",
      default: null,
    },
    price: { type: Number, required: true },
    durationMinutes: {
      type: Number,
      min: 1,
      default: null,
    },
    date: { type: String, required: true },
    time: { type: String, required: true },
    address: { type: String, required: true },
    addressSnapshot: {
      type: bookingAddressSchema,
      default: null,
    },
    status: {
      type: String,
      enum: Object.values(BOOKING_STATUS),
      default: BOOKING_STATUS.PENDING,
    },
    cancelledAt: {
      type: Date,
      default: null,
    },

    cancelledBy: {
      type: String,
      enum: Object.values(ROLES),
      default: null,
    },

    cancellationReason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null,
    },
    providerEmail: { type: String, default: null },
    providerName: { type: String, default: null },

    rating: { type: Number, min: 1, max: 5, default: null },
    review: { type: String, default: null },
  },
  { timestamps: true },
);

module.exports = mongoose.model("Booking", bookingSchema);
