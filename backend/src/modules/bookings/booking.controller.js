const {
  createBooking: createBookingService,
  getUserBookings: fetchUserBookings,
  getAvailableJobs: fetchAvailableJobs,
  acceptBooking: acceptBookingService,
  getProviderBookings: fetchProviderBookings,
  completeBooking: completeBookingService,
  submitReview: submitBookingReview,
  getBookingDetails: fetchBookingDetails,
  cancelUserBooking,
  cancelProviderBooking,
} = require("./booking.service");

const sendSuccessResponse = require("../../utils/sendSuccessResponse");

// CREATE BOOKING
const createBooking = async (req, res) => {
  const booking = await createBookingService(req.auth.id, req.body || {});

  return sendSuccessResponse(
    res,
    201,
    "Booking created successfully.",
    booking,
  );
};

// GET USER BOOKINGS
const getUserBookings = async (req, res) => {
  const result = await fetchUserBookings(
    req.auth.id,
    req.params.email,
    req.query,
  );

  return sendSuccessResponse(
    res,
    200,
    "User bookings retrieved successfully.",
    result,
  );
};

// GET AVAILABLE JOBS FOR PROVIDER
const getAvailableJobs = async (req, res) => {
  const result = await fetchAvailableJobs(req.auth.id, req.query);

  return sendSuccessResponse(
    res,
    200,
    "Available jobs retrieved successfully.",
    result,
  );
};

// ACCEPT BOOKING
const acceptBooking = async (req, res) => {
  const booking = await acceptBookingService(req.auth.id, req.params.id);

  return sendSuccessResponse(res, 200, "Job accepted successfully!", booking);
};

// GET PROVIDER BOOKINGS
const getProviderBookings = async (req, res) => {
  const result = await fetchProviderBookings(
    req.auth.id,
    req.params.email,
    req.query,
  );

  return sendSuccessResponse(
    res,
    200,
    "Provider bookings retrieved successfully.",
    result,
  );
};

// COMPLETE BOOKING
const completeBooking = async (req, res) => {
  const booking = await completeBookingService(req.auth.id, req.params.id);

  return sendSuccessResponse(res, 200, "Job marked as completed!", booking);
};

// CANCEL CUSTOMER BOOKING
const cancelBooking = async (req, res) => {
  const booking = await cancelUserBooking(
    req.auth.id,
    req.params.id,
    req.body?.cancellationReason,
  );

  return sendSuccessResponse(
    res,
    200,
    "Booking cancelled successfully.",
    booking,
  );
};

// PROVIDER CANCEL BOOKING
const cancelProviderJob = async (req, res) => {
  const booking = await cancelProviderBooking(
    req.auth.id,
    req.params.id,
    req.body?.cancellationReason,
  );

  return sendSuccessResponse(
    res,
    200,
    "Booking cancelled successfully.",
    booking,
  );
};

// GET BOOKING DETAILS
const getBookingDetails = async (req, res) => {
  const booking = await fetchBookingDetails(
    req.auth.id,
    req.auth.role,
    req.params.id,
  );

  return sendSuccessResponse(
    res,
    200,
    "Booking details retrieved successfully.",
    booking,
  );
};

// SUBMIT REVIEW
const submitReview = async (req, res) => {
  const booking = await submitBookingReview(
    req.auth.id,
    req.params.id,
    req.body || {},
  );

  return sendSuccessResponse(res, 200, "Review submitted!", booking);
};

module.exports = {
  createBooking,
  getUserBookings,
  getAvailableJobs,
  acceptBooking,
  getProviderBookings,
  completeBooking,
  getBookingDetails,
  cancelBooking,
  submitReview,
  cancelProviderJob,
};
