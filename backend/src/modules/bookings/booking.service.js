const mongoose = require("mongoose");

const Booking = require("./booking.model");
const User = require("../users/user.model");
const Provider = require("../providers/provider.model");
const Service = require("../services/service.model");

const {
  PROVIDER_STATUS,
  BOOKING_STATUS,
  ROLES,
} = require("../../constants/app.constants");

// CREATE CUSTOM ERROR
const createBookingError = (message, statusCode) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

// GET AUTHENTICATED USER
const getAuthenticatedUser = async (userId, fields = "_id name email") => {
  if (!mongoose.isValidObjectId(userId)) {
    throw createBookingError("Invalid user ID.", 401);
  }

  const user = await User.findById(userId).select(fields);

  if (!user) {
    throw createBookingError("User account not found.", 404);
  }

  return user;
};

const getAuthenticatedProvider = async (providerId) => {
  if (!mongoose.isValidObjectId(providerId)) {
    throw createBookingError("Invalid provider ID.", 401);
  }

  const provider = await Provider.findById(providerId).select(
    "_id name email providedServices serviceIds availability status",
  );

  if (!provider) {
    throw createBookingError("Provider account not found.", 404);
  }

  if (provider.status !== PROVIDER_STATUS.APPROVED) {
    throw createBookingError("Your provider account is not approved.", 403);
  }

  return provider;
};

// ACQUIRE PROVIDER BOOKING LOCK
const acquireProviderBookingLock = async (providerId) => {
  const lockToken = new mongoose.Types.ObjectId().toString();

  const now = new Date();

  // Lock expires after 30 seconds
  const lockUntil = new Date(now.getTime() + 30 * 1000);

  const lockedProvider = await Provider.findOneAndUpdate(
    {
      _id: providerId,
      $or: [{ bookingLockUntil: null }, { bookingLockUntil: { $lte: now } }],
    },
    {
      $set: {
        bookingLockToken: lockToken,
        bookingLockUntil: lockUntil,
      },
    },
    {
      new: true,
    },
  );

  if (!lockedProvider) {
    throw createBookingError(
      "Another booking operation is in progress. Please try again.",
      409,
    );
  }

  return lockToken;
};

// RENEW PROVIDER BOOKING LOCK
const renewProviderBookingLock = async (providerId, lockToken) => {
  const now = new Date();

  // Extend the lock for another 30 seconds
  const lockUntil = new Date(now.getTime() + 30 * 1000);

  const renewalResult = await Provider.updateOne(
    {
      _id: providerId,
      bookingLockToken: lockToken,
      bookingLockUntil: { $gt: now },
    },
    {
      $set: {
        bookingLockUntil: lockUntil,
      },
    },
  );

  // Ensure this operation still owns an active lock
  if (renewalResult.matchedCount !== 1) {
    throw createBookingError(
      "Booking operation lock expired. Please try again.",
      409,
    );
  }
};

// RELEASE PROVIDER BOOKING LOCK
const releaseProviderBookingLock = async (providerId, lockToken) => {
  await Provider.updateOne(
    {
      _id: providerId,
      bookingLockToken: lockToken,
    },
    {
      $set: {
        bookingLockToken: null,
        bookingLockUntil: null,
      },
    },
  );
};

// CONVERT BOOKING TIME TO MINUTES
const timeToMinutes = (time) => {
  if (typeof time !== "string") {
    return null;
  }

  const normalizedTime = time.trim();

  // Support new 24-hour format
  const time24 = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(normalizedTime);

  if (time24) {
    return Number(time24[1]) * 60 + Number(time24[2]);
  }

  // Support older 12-hour booking records
  const time12 = /^(\d{1,2}):([0-5]\d)\s*(AM|PM)$/i.exec(normalizedTime);

  if (time12) {
    let hours = Number(time12[1]);
    const minutes = Number(time12[2]);
    const period = time12[3].toUpperCase();

    if (hours < 1 || hours > 12) {
      return null;
    }

    hours = hours % 12;

    if (period === "PM") {
      hours += 12;
    }

    return hours * 60 + minutes;
  }

  return null;
};

// GET BOOKING DAY
const getBookingDay = (date) => {
  const parsedDate = new Date(`${date}T00:00:00.000Z`);

  if (
    Number.isNaN(parsedDate.getTime()) ||
    parsedDate.toISOString().slice(0, 10) !== date
  ) {
    throw createBookingError("Invalid booking date.", 400);
  }

  const days = [
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
  ];

  return days[parsedDate.getUTCDay()];
};

// GET BOOKING DURATION
const getBookingDuration = async (booking) => {
  if (
    Number.isInteger(booking.durationMinutes) &&
    booking.durationMinutes > 0
  ) {
    return booking.durationMinutes;
  }

  let service;

  if (booking.serviceId) {
    service = await Service.findById(booking.serviceId).select(
      "durationMinutes",
    );
  } else {
    // Resolve duration only when the service name is unambiguous.
    const matchingServices = await Service.find({
      name: booking.serviceName,
    }).select("durationMinutes");

    if (matchingServices.length === 1) {
      service = matchingServices[0];
    }
  }

  if (
    !service ||
    !Number.isInteger(service.durationMinutes) ||
    service.durationMinutes < 1
  ) {
    throw createBookingError(
      "Unable to determine this booking's service duration.",
      409,
    );
  }

  return service.durationMinutes;
};

// CHECK PROVIDER AVAILABILITY FOR A BOOKING
const isProviderAvailableForBooking = async (provider, booking) => {
  // Determine the booking weekday
  const bookingDay = getBookingDay(booking.date);

  // Find the provider's availability for that weekday
  const dailyAvailability = (provider.availability || []).find(
    (entry) => entry.day === bookingDay,
  );

  // No schedule or no available slots
  if (!dailyAvailability || dailyAvailability.slots.length === 0) {
    return false;
  }

  // Convert booking start time into minutes
  const bookingStart = timeToMinutes(booking.time);

  if (bookingStart === null) {
    throw createBookingError("Booking has an invalid time format.", 409);
  }

  // Calculate booking end time using service duration
  const duration = await getBookingDuration(booking);
  const bookingEnd = bookingStart + duration;

  // Do not allow bookings extending into the next day
  if (bookingEnd > 24 * 60) {
    return false;
  }

  // Check whether the complete booking fits inside an available slot
  return dailyAvailability.slots.some((slot) => {
    const slotStart = timeToMinutes(slot.startTime);
    const slotEnd = timeToMinutes(slot.endTime);

    if (slotStart === null || slotEnd === null) {
      return false;
    }

    return bookingStart >= slotStart && bookingEnd <= slotEnd;
  });
};

// CHECK FOR OVERLAPPING ACCEPTED BOOKINGS
const hasOverlappingAcceptedBooking = async (providerEmail, booking) => {
  const requestedStart = timeToMinutes(booking.time);

  if (requestedStart === null) {
    throw createBookingError("Invalid booking time.", 400);
  }

  const requestedDuration = await getBookingDuration(booking);
  const requestedEnd = requestedStart + requestedDuration;

  // Find other accepted bookings assigned to this provider
  // on the same date
  const existingBookings = await Booking.find({
    providerEmail,
    date: booking.date,
    status: BOOKING_STATUS.ACCEPTED,
    _id: { $ne: booking._id },
  });

  for (const existingBooking of existingBookings) {
    const existingStart = timeToMinutes(existingBooking.time);

    if (existingStart === null) {
      throw createBookingError(
        "Unable to verify an existing booking's schedule.",
        409,
      );
    }

    const existingDuration = await getBookingDuration(existingBooking);
    const existingEnd = existingStart + existingDuration;

    // Check whether the two booking intervals overlap
    const hasOverlap =
      requestedStart < existingEnd && existingStart < requestedEnd;

    if (hasOverlap) {
      return true;
    }
  }

  return false;
};

// CREATE A NEW BOOKING
const createBooking = async (userId, bookingData = {}) => {
  const { serviceId, date, time, addressId } = bookingData;

  // Validate required fields
  if (
    !mongoose.isValidObjectId(serviceId) ||
    !mongoose.isValidObjectId(addressId) ||
    typeof date !== "string" ||
    !date.trim() ||
    typeof time !== "string" ||
    !time.trim()
  ) {
    throw createBookingError(
      "Please provide all required booking details.",
      400,
    );
  }

  // Get authenticated customer and saved addresses
  const user = await getAuthenticatedUser(userId, "_id name email addresses");

  // Find the selected address belonging to this user
  const savedAddress = user.addresses.id(addressId);

  if (!savedAddress) {
    throw createBookingError("Selected saved address was not found.", 404);
  }

  // Create a snapshot of the selected address
  const addressSnapshot = {
    label: savedAddress.label,
    addressLine1: savedAddress.addressLine1,
    addressLine2: savedAddress.addressLine2 || "",
    area: savedAddress.area,
    city: savedAddress.city,
    state: savedAddress.state,
    pincode: savedAddress.pincode,
    landmark: savedAddress.landmark || "",
  };

  // Create formatted address for convenient display
  const formattedAddress = [
    addressSnapshot.addressLine1,
    addressSnapshot.addressLine2,
    addressSnapshot.area,
    addressSnapshot.landmark ? `Landmark: ${addressSnapshot.landmark}` : "",
    addressSnapshot.city,
    addressSnapshot.state,
    addressSnapshot.pincode,
  ]
    .filter(Boolean)
    .join(", ");

  // Find selected service and its category
  const service = await Service.findById(serviceId).populate({
    path: "category",
    select: "isActive",
  });

  if (!service) {
    throw createBookingError("Selected service not found.", 404);
  }

  // Check service and category availability
  if (
    service.isActive === false ||
    !service.category ||
    service.category.isActive === false
  ) {
    throw createBookingError("Selected service is currently unavailable.", 400);
  }

  // Create booking using catalog and saved address data
  const newBooking = new Booking({
    userEmail: user.email,
    serviceId: service._id,
    serviceName: service.name,
    price: service.price,
    durationMinutes: service.durationMinutes,
    date: date.trim(),
    time: time.trim(),
    address: formattedAddress,
    addressSnapshot,
  });

  const savedBooking = await newBooking.save();

  return savedBooking;
};

// GET CUSTOMER BOOKINGS
const getUserBookings = async (userId, requestedEmail, query = {}) => {
  const user = await getAuthenticatedUser(userId);

  // Ensure requested email belongs to authenticated customer
  if (
    typeof requestedEmail !== "string" ||
    requestedEmail.trim().toLowerCase() !== user.email.toLowerCase()
  ) {
    throw createBookingError("You can only view your own bookings.", 403);
  }

  const page = Number(query.page) || 1;
  const limit = Number(query.limit) || 10;

  if (
    !Number.isInteger(page) ||
    page < 1 ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 50
  ) {
    throw createBookingError(
      "Page must be positive and limit must be between 1 and 50.",
      400,
    );
  }

  const filter = {
    userEmail: user.email,
  };

  // Optional booking status filter
  if (query.status !== undefined) {
    if (!Object.values(BOOKING_STATUS).includes(query.status)) {
      throw createBookingError("Invalid booking status.", 400);
    }

    filter.status = query.status;
  }

  const [bookings, totalBookings] = await Promise.all([
    Booking.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit),

    Booking.countDocuments(filter),
  ]);

  return {
    bookings,
    pagination: {
      totalBookings,
      currentPage: page,
      totalPages: Math.ceil(totalBookings / limit),
      limit,
      hasNextPage: page * limit < totalBookings,
      hasPreviousPage: page > 1,
    },
  };
};

// GET AVAILABLE JOBS WITH PAGINATION
const getAvailableJobs = async (providerId, query = {}) => {
  // Get authenticated and approved provider
  const provider = await getAuthenticatedProvider(providerId);

  const page = query.page === undefined ? 1 : Number(query.page);
  const limit = query.limit === undefined ? 10 : Number(query.limit);

  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 50
  ) {
    throw createBookingError(
      "Page must be positive and limit must be between 1 and 50.",
      400,
    );
  }

  // Find pending bookings matching provider services
  const filter = {
    status: BOOKING_STATUS.PENDING,
    $or: [
      {
        serviceId: {
          $in: provider.serviceIds || [],
        },
      },
      {
        serviceId: null,
        serviceName: {
          $in: provider.providedServices || [],
        },
      },
    ],
  };

  const [jobs, totalJobs] = await Promise.all([
    Booking.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit),

    Booking.countDocuments(filter),
  ]);

  return {
    jobs,
    pagination: {
      totalJobs,
      currentPage: page,
      totalPages: Math.ceil(totalJobs / limit),
      limit,
      hasNextPage: page * limit < totalJobs,
      hasPreviousPage: page > 1,
    },
  };
};

// ACCEPT BOOKING
const acceptBooking = async (providerId, bookingId) => {
  // Validate booking ID
  if (!mongoose.isValidObjectId(bookingId)) {
    throw createBookingError("Invalid booking ID.", 400);
  }

  await getAuthenticatedProvider(providerId);

  // Acquire provider booking lock
  const lockToken = await acquireProviderBookingLock(providerId);

  try {
    // Get authenticated and approved provider
    const provider = await getAuthenticatedProvider(providerId);
    // Find a pending booking matching provider services
    const bookingFilter = {
      _id: bookingId,
      status: BOOKING_STATUS.PENDING,
      $or: [
        {
          serviceId: {
            $in: provider.serviceIds || [],
          },
        },
        {
          serviceId: null,
          serviceName: {
            $in: provider.providedServices || [],
          },
        },
      ],
    };

    const booking = await Booking.findOne(bookingFilter);

    if (!booking) {
      const existingBooking = await Booking.findById(bookingId);

      if (!existingBooking) {
        throw createBookingError("Booking not found.", 404);
      }

      if (existingBooking.status !== BOOKING_STATUS.PENDING) {
        throw createBookingError("This booking is no longer available.", 409);
      }

      throw createBookingError(
        "This booking does not match your provided services.",
        403,
      );
    }

    // Check provider's weekly availability
    const isAvailable = await isProviderAvailableForBooking(provider, booking);

    if (!isAvailable) {
      throw createBookingError(
        "You are not available during the requested booking time.",
        409,
      );
    }

    // Check for overlapping accepted bookings
    const hasOverlap = await hasOverlappingAcceptedBooking(
      provider.email,
      booking,
    );

    if (hasOverlap) {
      throw createBookingError(
        "You already have another booking scheduled during this time.",
        409,
      );
    }

    // Renew and verify provider booking lock
    await renewProviderBookingLock(providerId, lockToken);

    // Atomically accept the booking
    const updatedBooking = await Booking.findOneAndUpdate(
      bookingFilter,
      {
        $set: {
          status: BOOKING_STATUS.ACCEPTED,
          providerEmail: provider.email,
          providerName: provider.name,
        },
      },
      {
        new: true,
        runValidators: true,
      },
    );

    if (!updatedBooking) {
      throw createBookingError(
        "This booking was accepted by another provider or is no longer available.",
        409,
      );
    }

    return updatedBooking;
  } finally {
    // Always release the provider lock
    await releaseProviderBookingLock(providerId, lockToken);
  }
};

// GET PROVIDER BOOKINGS WITH PAGINATION
const getProviderBookings = async (providerId, requestedEmail, query = {}) => {
  // Get authenticated and approved provider
  const provider = await getAuthenticatedProvider(providerId);

  // Verify requested email belongs to authenticated provider
  if (
    typeof requestedEmail !== "string" ||
    requestedEmail.trim().toLowerCase() !== provider.email.toLowerCase()
  ) {
    throw createBookingError("You can only view your own assigned jobs.", 403);
  }

  const page = Number(query.page) || 1;
  const limit = Number(query.limit) || 10;

  if (
    !Number.isInteger(page) ||
    page < 1 ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 50
  ) {
    throw createBookingError(
      "Page must be positive and limit must be between 1 and 50.",
      400,
    );
  }

  const filter = {
    providerEmail: provider.email,
  };

  // Optional booking status filter
  if (query.status !== undefined) {
    if (!Object.values(BOOKING_STATUS).includes(query.status)) {
      throw createBookingError("Invalid booking status.", 400);
    }

    filter.status = query.status;
  }

  const [bookings, totalBookings] = await Promise.all([
    Booking.find(filter)
      .sort({ updatedAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit),

    Booking.countDocuments(filter),
  ]);

  return {
    bookings,
    pagination: {
      totalBookings,
      currentPage: page,
      totalPages: Math.ceil(totalBookings / limit),
      limit,
      hasNextPage: page * limit < totalBookings,
      hasPreviousPage: page > 1,
    },
  };
};

const completeBooking = async (providerId, bookingId) => {
  // Validate booking ID
  if (!mongoose.isValidObjectId(bookingId)) {
    throw createBookingError("Invalid booking ID.", 400);
  }

  // Get authenticated and approved provider
  const provider = await getAuthenticatedProvider(providerId);

  // Update only bookings assigned to this provider
  // and currently in Accepted status
  const updatedBooking = await Booking.findOneAndUpdate(
    {
      _id: bookingId,
      providerEmail: provider.email,
      status: BOOKING_STATUS.ACCEPTED,
    },
    {
      $set: {
        status: BOOKING_STATUS.COMPLETED,
      },
    },
    {
      new: true,
      runValidators: true,
    },
  );

  if (updatedBooking) {
    return updatedBooking;
  }

  // Check why the update failed
  const existingBooking = await Booking.findById(bookingId);

  if (!existingBooking) {
    throw createBookingError("Booking not found.", 404);
  }

  // Verify booking ownership
  if (existingBooking.providerEmail !== provider.email) {
    throw createBookingError(
      "You are not authorized to complete this booking.",
      403,
    );
  }

  // Verify booking status
  throw createBookingError(
    "Only accepted bookings can be marked as completed.",
    409,
  );
};

//  CUSTOMER CANCEL BOOKING
const cancelUserBooking = async (userId, bookingId, cancellationReason) => {
  // Validate booking ID
  if (!mongoose.isValidObjectId(bookingId)) {
    throw createBookingError("Invalid booking ID.", 400);
  }

  // Get authenticated customer
  const user = await getAuthenticatedUser(userId);

  // Validate cancellation reason
  if (
    cancellationReason !== undefined &&
    cancellationReason !== null &&
    typeof cancellationReason !== "string"
  ) {
    throw createBookingError(
      "Cancellation reason must be a valid string.",
      400,
    );
  }

  const normalizedReason =
    typeof cancellationReason === "string" && cancellationReason.trim()
      ? cancellationReason.trim()
      : null;

  if (normalizedReason && normalizedReason.length > 500) {
    throw createBookingError(
      "Cancellation reason cannot exceed 500 characters.",
      400,
    );
  }

  // Cancel only pending or accepted bookings
  const cancelledBooking = await Booking.findOneAndUpdate(
    {
      _id: bookingId,
      userEmail: user.email,
      status: {
        $in: [BOOKING_STATUS.PENDING, BOOKING_STATUS.ACCEPTED],
      },
    },
    {
      $set: {
        status: BOOKING_STATUS.CANCELLED,
        cancelledAt: new Date(),
        cancelledBy: ROLES.USER,
        cancellationReason: normalizedReason,
      },
    },
    {
      new: true,
      runValidators: true,
    },
  );

  if (cancelledBooking) {
    return cancelledBooking;
  }

  // Determine why cancellation failed
  const existingBooking = await Booking.findById(bookingId);

  if (!existingBooking) {
    throw createBookingError("Booking not found.", 404);
  }

  if (existingBooking.userEmail.toLowerCase() !== user.email.toLowerCase()) {
    throw createBookingError(
      "You are not authorized to cancel this booking.",
      403,
    );
  }

  if (existingBooking.status === BOOKING_STATUS.CANCELLED) {
    throw createBookingError("This booking has already been cancelled.", 409);
  }

  if (existingBooking.status === BOOKING_STATUS.COMPLETED) {
    throw createBookingError("Completed bookings cannot be cancelled.", 409);
  }

  throw createBookingError("This booking cannot be cancelled.", 409);
};

//  PROVIDER CANCEL BOOKING
const cancelProviderBooking = async (
  providerId,
  bookingId,
  cancellationReason,
) => {
  // Validate booking ID
  if (!mongoose.isValidObjectId(bookingId)) {
    throw createBookingError("Invalid booking ID.", 400);
  }

  // Get authenticated and approved provider
  const provider = await getAuthenticatedProvider(providerId);

  // Validate cancellation reason
  if (
    cancellationReason !== undefined &&
    cancellationReason !== null &&
    typeof cancellationReason !== "string"
  ) {
    throw createBookingError(
      "Cancellation reason must be a valid string.",
      400,
    );
  }

  const normalizedReason =
    typeof cancellationReason === "string" && cancellationReason.trim()
      ? cancellationReason.trim()
      : null;

  if (normalizedReason && normalizedReason.length > 500) {
    throw createBookingError(
      "Cancellation reason cannot exceed 500 characters.",
      400,
    );
  }

  // Only allow providers to cancel their accepted bookings
  const cancelledBooking = await Booking.findOneAndUpdate(
    {
      _id: bookingId,
      providerEmail: provider.email,
      status: BOOKING_STATUS.ACCEPTED,
    },
    {
      $set: {
        status: BOOKING_STATUS.CANCELLED,
        cancelledAt: new Date(),
        cancelledBy: ROLES.PROVIDER,
        cancellationReason: normalizedReason,
      },
    },
    {
      new: true,
      runValidators: true,
    },
  );

  if (cancelledBooking) {
    return cancelledBooking;
  }

  const existingBooking = await Booking.findById(bookingId);

  if (!existingBooking) {
    throw createBookingError("Booking not found.", 404);
  }

  if (
    existingBooking.providerEmail?.toLowerCase() !==
    provider.email.toLowerCase()
  ) {
    throw createBookingError(
      "You are not authorized to cancel this booking.",
      403,
    );
  }

  if (existingBooking.status === BOOKING_STATUS.CANCELLED) {
    throw createBookingError("This booking has already been cancelled.", 409);
  }

  throw createBookingError(
    "Only accepted bookings can be cancelled by providers.",
    409,
  );
};

// GET BOOKING DETAILS
const getBookingDetails = async (accountId, role, bookingId) => {
  // Validate booking ID
  if (!mongoose.isValidObjectId(bookingId)) {
    throw createBookingError("Invalid booking ID.", 400);
  }

  let ownershipFilter;

  // Verify customer ownership
  if (role === ROLES.USER) {
    const user = await getAuthenticatedUser(accountId);

    ownershipFilter = {
      userEmail: user.email,
    };
  }

  // Verify provider ownership
  else if (role === ROLES.PROVIDER) {
    const provider = await getAuthenticatedProvider(accountId);

    ownershipFilter = {
      providerEmail: provider.email,
    };
  } else {
    throw createBookingError(
      "You are not authorized to view this booking.",
      403,
    );
  }

  // Retrieve only the booking belonging to the account
  const booking = await Booking.findOne({
    _id: bookingId,
    ...ownershipFilter,
  });

  if (!booking) {
    throw createBookingError("Booking not found.", 404);
  }

  return booking;
};

const submitReview = async (userId, bookingId, reviewData = {}) => {
  // Validate booking ID
  if (!mongoose.isValidObjectId(bookingId)) {
    throw createBookingError("Invalid booking ID.", 400);
  }

  // Get authenticated customer
  const user = await getAuthenticatedUser(userId);

  const { rating, review } = reviewData;

  // Validate rating
  if (
    typeof rating !== "number" ||
    !Number.isInteger(rating) ||
    rating < 1 ||
    rating > 5
  ) {
    throw createBookingError("Rating must be an integer between 1 and 5.", 400);
  }

  // Validate optional review text
  if (review !== undefined && review !== null && typeof review !== "string") {
    throw createBookingError("Review must be a valid string.", 400);
  }

  const normalizedReview =
    typeof review === "string" && review.trim() ? review.trim() : null;

  // Only the booking owner can review a completed booking
  const updatedBooking = await Booking.findOneAndUpdate(
    {
      _id: bookingId,
      userEmail: user.email,
      status: BOOKING_STATUS.COMPLETED,
      rating: null,
      review: null,
    },
    {
      $set: {
        rating,
        review: normalizedReview,
      },
    },
    {
      new: true,
      runValidators: true,
    },
  );

  if (updatedBooking) {
    return updatedBooking;
  }

  // Determine why the review could not be submitted
  const existingBooking = await Booking.findById(bookingId);

  if (!existingBooking) {
    throw createBookingError("Booking not found.", 404);
  }

  if (existingBooking.userEmail.toLowerCase() !== user.email.toLowerCase()) {
    throw createBookingError(
      "You are not authorized to review this booking.",
      403,
    );
  }

  if (existingBooking.status !== BOOKING_STATUS.COMPLETED) {
    throw createBookingError("Only completed bookings can be reviewed.", 409);
  }

  if (existingBooking.rating !== null || existingBooking.review !== null) {
    throw createBookingError(
      "You have already submitted a review for this booking.",
      409,
    );
  }

  throw createBookingError("Unable to submit review.", 409);
};

module.exports = {
  createBooking,
  getUserBookings,
  getAvailableJobs,
  acceptBooking,
  getProviderBookings,
  completeBooking,
  cancelUserBooking,
  getBookingDetails,
  submitReview,
  cancelProviderBooking,
};
