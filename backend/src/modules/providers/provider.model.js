const mongoose = require("mongoose");
const { ROLES, PROVIDER_STATUS } = require("../../constants/app.constants");

// PROVIDER AVAILABILITY SLOT
const availabilitySlotSchema = new mongoose.Schema(
  {
    startTime: {
      type: String,
      required: true,
      match: /^([01]\d|2[0-3]):[0-5]\d$/,
    },
    endTime: {
      type: String,
      required: true,
      match: /^([01]\d|2[0-3]):[0-5]\d$/,
    },
  },
  { _id: false },
);

// PROVIDER DAILY AVAILABILITY
const dailyAvailabilitySchema = new mongoose.Schema(
  {
    day: {
      type: String,
      required: true,
      enum: [
        "Monday",
        "Tuesday",
        "Wednesday",
        "Thursday",
        "Friday",
        "Saturday",
        "Sunday",
      ],
    },
    slots: {
      type: [availabilitySlotSchema],
      default: [],
    },
  },
  { _id: false },
);

const providerSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true },
    mobile: { type: String, required: true, minlength: 10, maxlength: 10 },
    password: { type: String, required: true, select: false },
    city: { type: String, required: true },
    providedServices: [{ type: String, required: true }],
    serviceIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Service",
      },
    ],
    availability: {
      type: [dailyAvailabilitySchema],
      default: [],
      validate: {
        validator: (days) =>
          new Set(days.map((item) => item.day)).size === days.length,
        message: "Each weekday can appear only once in availability.",
      },
    },
    bookingLockToken: {
      type: String,
      default: null,
      select: false,
    },
    bookingLockUntil: {
      type: Date,
      default: null,
      select: false,
    },
    status: {
      type: String,
      enum: Object.values(PROVIDER_STATUS),
      default: PROVIDER_STATUS.PENDING_REVIEW,
    },
    role: {
      type: String,
      enum: [ROLES.PROVIDER],
      default: ROLES.PROVIDER,
      immutable: true,
    },
  },
  { timestamps: true },
);

module.exports = mongoose.model("Provider", providerSchema);
