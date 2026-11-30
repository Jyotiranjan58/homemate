const { body } = require("express-validator");

const ALLOWED_PROFILE_FIELDS = ["name", "mobile", "city", "serviceIds"];

// PROVIDER PROFILE UPDATE VALIDATION
const providerProfileValidator = [
  // Validate request body
  body().custom((value) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("Request body must be a valid object.");
    }

    const fields = Object.keys(value);

    if (fields.length === 0) {
      throw new Error("At least one profile field is required.");
    }

    const unsupportedFields = fields.filter(
      (field) => !ALLOWED_PROFILE_FIELDS.includes(field),
    );

    if (unsupportedFields.length > 0) {
      throw new Error(
        `Unsupported profile fields: ${unsupportedFields.join(", ")}`,
      );
    }

    return true;
  }),

  // Validate name
  body("name")
    .optional()
    .isString()
    .withMessage("Name must be a string.")
    .bail()
    .trim()
    .notEmpty()
    .withMessage("Name cannot be empty.")
    .isLength({ max: 80 })
    .withMessage("Name cannot exceed 80 characters."),

  // Validate mobile
  body("mobile")
    .optional()
    .custom((value) => {
      if (typeof value !== "string" && typeof value !== "number") {
        throw new Error("Mobile number must be a string or number.");
      }

      const mobile = String(value).trim();

      if (!/^[6-9]\d{9}$/.test(mobile)) {
        throw new Error("Please enter a valid 10-digit Indian mobile number.");
      }

      return true;
    }),

  // Validate city
  body("city")
    .optional()
    .isString()
    .withMessage("City must be a string.")
    .bail()
    .trim()
    .custom((value) => {
      if (value.toLowerCase() !== "bhubaneswar") {
        throw new Error("HomeMate currently operates only in Bhubaneswar.");
      }

      return true;
    }),

  // Validate Service Catalog IDs
  body("serviceIds")
    .optional()
    .isArray({ min: 1, max: 20 })
    .withMessage("Please provide between 1 and 20 service IDs."),

  body("serviceIds.*")
    .isMongoId()
    .withMessage("Each service ID must be a valid MongoDB ID."),

  body("serviceIds")
    .optional()
    .custom((serviceIds) => {
      const uniqueIds = new Set(
        serviceIds.map((id) => String(id).toLowerCase()),
      );

      if (uniqueIds.size !== serviceIds.length) {
        throw new Error("Duplicate service IDs are not allowed.");
      }

      return true;
    }),
];

// PROVIDER AVAILABILITY VALIDATION
const providerAvailabilityValidator = [
  body().custom((value) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("Request body must be a valid object.");
    }

    const fields = Object.keys(value);

    if (fields.length !== 1 || fields[0] !== "availability") {
      throw new Error("Only availability can be updated.");
    }

    return true;
  }),

  body("availability")
    .isArray({ max: 7 })
    .withMessage("Availability must contain a maximum of 7 days.")
    .bail()
    .custom((days) => {
      const validDays = [
        "Monday",
        "Tuesday",
        "Wednesday",
        "Thursday",
        "Friday",
        "Saturday",
        "Sunday",
      ];

      const selectedDays = new Set();

      for (const dayEntry of days) {
        if (
          !dayEntry ||
          typeof dayEntry !== "object" ||
          Array.isArray(dayEntry)
        ) {
          throw new Error("Each availability entry must be an object.");
        }

        const dayFields = Object.keys(dayEntry);

        if (dayFields.some((field) => !["day", "slots"].includes(field))) {
          throw new Error("Invalid availability fields.");
        }

        if (!validDays.includes(dayEntry.day)) {
          throw new Error("Please provide a valid weekday.");
        }

        if (selectedDays.has(dayEntry.day)) {
          throw new Error("Duplicate weekdays are not allowed.");
        }

        selectedDays.add(dayEntry.day);

        if (!Array.isArray(dayEntry.slots)) {
          throw new Error("Daily availability slots must be an array.");
        }

        const intervals = [];

        for (const slot of dayEntry.slots) {
          if (!slot || typeof slot !== "object" || Array.isArray(slot)) {
            throw new Error("Each time slot must be an object.");
          }

          const slotFields = Object.keys(slot);

          if (
            slotFields.length !== 2 ||
            !slotFields.includes("startTime") ||
            !slotFields.includes("endTime")
          ) {
            throw new Error("Each slot requires startTime and endTime.");
          }

          const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

          if (
            typeof slot.startTime !== "string" ||
            !timeRegex.test(slot.startTime) ||
            typeof slot.endTime !== "string" ||
            !timeRegex.test(slot.endTime)
          ) {
            throw new Error("Time must use HH:mm 24-hour format.");
          }

          const toMinutes = (time) => {
            const [hours, minutes] = time.split(":").map(Number);
            return hours * 60 + minutes;
          };

          const start = toMinutes(slot.startTime);
          const end = toMinutes(slot.endTime);

          if (end <= start) {
            throw new Error("End time must be later than start time.");
          }

          intervals.push({ start, end });
        }

        // Check for overlapping time slots
        intervals.sort((a, b) => a.start - b.start);

        for (let i = 1; i < intervals.length; i++) {
          if (intervals[i].start < intervals[i - 1].end) {
            throw new Error(
              `Overlapping time slots found for ${dayEntry.day}.`,
            );
          }
        }
      }

      return true;
    }),
];

module.exports = {
  providerProfileValidator,
  providerAvailabilityValidator,
};
