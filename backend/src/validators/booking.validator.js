const { body, param, query } = require("express-validator");
const { BOOKING_STATUS } = require("../constants/app.constants");

// CREATE BOOKING VALIDATION
const createBookingValidator = [
  // VALIDATE SERVICE ID
  body("serviceId")
    .isMongoId()
    .withMessage("Please provide a valid service ID."),
  body("date")
    .isString()
    .withMessage("Date must be a string.")
    .bail()
    .trim()
    .matches(/^\d{4}-\d{2}-\d{2}$/)
    .withMessage("Date must use YYYY-MM-DD format.")
    .bail()
    .custom((value) => {
      const parsedDate = new Date(`${value}T00:00:00.000Z`);

      if (
        Number.isNaN(parsedDate.getTime()) ||
        parsedDate.toISOString().slice(0, 10) !== value
      ) {
        throw new Error("Please provide a valid calendar date.");
      }

      return true;
    }),
  body("time")
    .isString()
    .withMessage("Time must be a string.")
    .bail()
    .trim()
    .matches(/^([01]\d|2[0-3]):[0-5]\d$/)
    .withMessage("Time must use HH:mm 24-hour format (e.g. 09:30).")
    .bail()
    .custom((value, { req }) => {
      const today = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
      }).format(new Date());

      // Future dates do not need a same-day time check
      if (req.body.date > today) {
        return true;
      }

      if (req.body.date < today) {
        throw new Error("Booking date must be in the future.");
      }

      const [bookingHours, bookingMinutes] = value.split(":").map(Number);

      const currentParts = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Kolkata",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }).formatToParts(new Date());

      const currentHour = Number(
        currentParts.find((part) => part.type === "hour").value,
      );

      const currentMinute = Number(
        currentParts.find((part) => part.type === "minute").value,
      );

      const bookingTimeInMinutes = bookingHours * 60 + bookingMinutes;
      const currentTimeInMinutes = currentHour * 60 + currentMinute;

      if (bookingTimeInMinutes <= currentTimeInMinutes) {
        throw new Error("Booking time must be in the future.");
      }

      return true;
    }),

  body("addressId")
    .isMongoId()
    .withMessage("Please provide a valid saved address ID."),
];

// BOOKING ID VALIDATION
const bookingIdValidation = () => {
  return param("id")
    .isMongoId()
    .withMessage("Please provide a valid booking ID.");
};

// ACCEPT BOOKING VALIDATION
const acceptBookingValidator = [bookingIdValidation()];

// COMPLETE BOOKING VALIDATION
const completeBookingValidator = [bookingIdValidation()];

// CANCEL BOOKING VALIDATION
const cancelBookingValidator = [
  bookingIdValidation(),

  body("cancellationReason")
    .optional({ values: "null" })
    .isString()
    .withMessage("Cancellation reason must be a valid string.")
    .bail()
    .trim()
    .isLength({ max: 500 })
    .withMessage("Cancellation reason cannot exceed 500 characters."),
];

// GET BOOKING DETAILS VALIDATION
const getBookingDetailsValidator = [bookingIdValidation()];

// SUBMIT REVIEW VALIDATION
const submitReviewValidator = [
  bookingIdValidation(),

  body("rating")
    .custom((value) => {
      return (
        typeof value === "number" &&
        Number.isInteger(value) &&
        value >= 1 &&
        value <= 5
      );
    })
    .withMessage("Rating must be an integer between 1 and 5."),

  body("review")
    .optional({ values: "null" })
    .isString()
    .withMessage("Review must be a valid string.")
    .bail()
    .trim(),
];

// USER BOOKING HISTORY VALIDATION
const getUserBookingsValidator = [
  param("email")
    .trim()
    .isEmail()
    .withMessage("Please provide a valid email address."),

  query("page")
    .optional()
    .isInt({ min: 1 })
    .withMessage("Page must be a positive integer.")
    .toInt(),

  query("limit")
    .optional()
    .isInt({ min: 1, max: 50 })
    .withMessage("Limit must be between 1 and 50.")
    .toInt(),

  query("status")
    .optional()
    .isIn(Object.values(BOOKING_STATUS))
    .withMessage("Invalid booking status."),
];

// PROVIDER BOOKING HISTORY VALIDATION
const getProviderBookingsValidator = [
  param("email")
    .trim()
    .isEmail()
    .withMessage("Please provide a valid email address."),

  query("page")
    .optional()
    .isInt({ min: 1 })
    .withMessage("Page must be a positive integer.")
    .toInt(),

  query("limit")
    .optional()
    .isInt({ min: 1, max: 50 })
    .withMessage("Limit must be between 1 and 50.")
    .toInt(),

  query("status")
    .optional()
    .isIn(Object.values(BOOKING_STATUS))
    .withMessage("Invalid booking status."),
];

// AVAILABLE JOBS PAGINATION VALIDATION
const getAvailableJobsValidator = [
  query("page")
    .optional()
    .isInt({ min: 1 })
    .withMessage("Page must be a positive integer.")
    .toInt(),

  query("limit")
    .optional()
    .isInt({ min: 1, max: 50 })
    .withMessage("Limit must be between 1 and 50.")
    .toInt(),
];

module.exports = {
  createBookingValidator,
  acceptBookingValidator,
  completeBookingValidator,
  cancelBookingValidator,
  submitReviewValidator,
  getUserBookingsValidator,
  getProviderBookingsValidator,
  getBookingDetailsValidator,
  getAvailableJobsValidator,
};
