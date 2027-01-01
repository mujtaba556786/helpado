const { z } = require('zod');

// ── Reusable primitives ───────────────────────────────────────────────────────
const email    = z.string().trim().email('Invalid email address').max(200);
const userId   = z.string().trim().min(1, 'User ID is required').max(50);
const shortStr = (label) => z.string().trim().min(1, `${label} is required`).max(200);

// ── Auth ──────────────────────────────────────────────────────────────────────
const googleLogin = z.object({
    idToken: z.string().min(1, 'idToken is required')
});

const facebookLogin = z.object({
    accessToken: z.string().min(1, 'accessToken is required')
});

const passwordlessLogin = z.object({
    email,
    role:     z.enum(['Customer', 'Provider', 'Admin']).optional(),
    provider: z.string().max(20).optional()
});

const sendMagicLink = z.object({
    email,
    // Only picks the language of the mail: anything odd in it must not stop a sign-in.
    lang: z.string().max(10).optional().catch(undefined)
});

const verifyOtp = z.object({
    email,
    code: z.string().trim().regex(/^\d{6}$/, 'Code must be 6 digits')
});

const adminLogin = z.object({
    password: z.string().min(1, 'Password is required').max(200)
});

// The web app sends no body token: its refresh token is the httpOnly cookie.
const refreshToken = z.object({
    refreshToken: z.string().min(1).optional()
});

const logout = z.object({
    refreshToken: z.string().optional()
});

// ── Users ─────────────────────────────────────────────────────────────────────
const updateUser = z.object({
    name:               z.string().trim().max(100).optional(),
    bio:                z.string().trim().max(1000).optional(),
    languages:          z.string().trim().max(100).optional(),
    years:              z.coerce.number().int().min(0).max(60).optional(),
    phone:              z.string().trim().max(50).optional(),
    rate:               z.coerce.number().min(0).max(10000).optional(),
    availability:       z.union([z.array(z.string()), z.string()]).optional(),
    accepts_bookings:   z.boolean().optional(),
    serviceCategories:  z.union([z.array(z.string()), z.string()]).optional(),
    street_name:        z.string().trim().max(100).optional(),
    street_number:      z.string().trim().max(20).optional(),
    city:               z.string().trim().max(100).optional(),
    state:              z.string().trim().max(100).optional(),
    country:            z.string().trim().max(100).optional(),
    // The address is optional: "" is what the form sends for an empty field.
    pincode:            z.string().trim().regex(/^([A-Za-z0-9\s\-]{3,10})?$/, 'Invalid postal code format').optional(),
    lat:                z.coerce.number().min(-90).max(90).optional(),
    lng:                z.coerce.number().min(-180).max(180).optional()
}).strict();

const onboardUser = z.object({
    name: z.string().trim().min(1, 'Name is required').max(100),
    role: z.enum(['Customer', 'Provider']),
    bio:  z.string().trim().max(1000).optional()
});

const updateProfile = z.object({
    name:   z.string().trim().max(100).optional(),
    bio:    z.string().trim().max(1000).optional(),
    avatar: z.string().url('Invalid avatar URL').optional().or(z.literal(''))
});

const setTestFlag = z.object({ isTest: z.boolean() });
const setTestVisibility = z.object({ show: z.boolean() });
// Approving or declining a helper always needs a reason (audit log; emailed on decline).
const helperDecision = z.object({ reason: z.string().trim().min(5).max(500) });
const exportUsers = z.object({
    count: z.number().int().min(0).max(100000),
    filters: z.record(z.union([z.string().max(100), z.boolean(), z.number()])).optional()
});
const adminEraseUser = z.object({ confirmEmail: z.string().trim().max(254) });

const updateStatus = z.object({
    status: z.enum(['Active', 'Suspended', 'Blocked', 'Pending Approval'])
});

// ── Ratings ───────────────────────────────────────────────────────────────────
const createRating = z.object({
    provider_id:   userId,
    user_id:       userId,
    reviewer_name: z.string().trim().max(100).optional(),
    stars:         z.coerce.number().int().min(1, 'stars must be 1–5').max(5, 'stars must be 1–5'),
    comment:       z.string().trim().max(2000).optional()
});

// ── Bookings ──────────────────────────────────────────────────────────────────
const createBooking = z.object({
    customer_id:     userId,
    provider_id:     userId,
    service:         z.string().trim().max(100).optional(),
    scheduled_date:  z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD').optional(),
    scheduled_time:  z.string().trim().regex(/^(([01]?\d|2[0-3]):[0-5]\d(:[0-5]\d)?)?$/, 'Time must be HH:MM').optional(),
    message:         z.string().trim().max(2000).optional()
});

const updateBookingStatus = z.object({
    status: z.enum(['pending', 'confirmed', 'declined', 'completed', 'cancelled'])
});

// ── Tasks ─────────────────────────────────────────────────────────────────────
const createTask = z.object({
    poster_id:   userId,
    title:       z.string().trim().min(3, 'Title must be at least 3 characters').max(200),
    description: z.string().trim().max(5000).optional(),
    category:    shortStr('category'),
    budget:      z.coerce.number().min(0).max(1000000).optional(),
    task_date:   z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD').optional(),
    location:    z.string().trim().max(200).optional(),
    lat:         z.coerce.number().min(-90).max(90).optional(),
    lng:         z.coerce.number().min(-180).max(180).optional()
});

const applyToTask = z.object({
    provider_id: userId,
    message:     z.string().trim().max(2000).optional()
});

const assignTask = z.object({
    provider_id: userId
});

const updateTaskStatus = z.object({
    status: z.enum(['open', 'assigned', 'completed'])
});

const changeTaskDate = z.object({
    task_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD')
        .refine(d => { const t = new Date(d + 'T00:00:00Z'); return !isNaN(t) && t.toISOString().startsWith(d); }, 'No such day')
});

const deleteTask = z.object({
    user_id: userId
});

// ── Messages ──────────────────────────────────────────────────────────────────
const createConversation = z.object({
    user1_id: userId,
    user2_id: userId
});

const sendMessage = z.object({
    conversation_id: z.string().trim().min(1, 'conversation_id is required').max(50),
    sender_id:       userId,
    content:         z.string().trim().min(1, 'Message cannot be empty').max(5000)
});

const markMessagesRead = z.object({
    user_id: userId
});

const editMessage = z.object({
    content: z.string().trim().min(1, 'Message cannot be empty').max(5000)
});

// ── Reports ───────────────────────────────────────────────────────────────────
const submitReport = z.object({
    reported_type: z.enum(['user', 'post', 'message']),
    reported_id:   userId,
    category:      z.enum(['spam', 'harassment', 'scam_fraud', 'inappropriate_content', 'fake_profile', 'other']),
    description:   z.string().trim().max(2000).optional()
});

// ── Feedback ──────────────────────────────────────────────────────────────────
const submitFeedback = z.object({
    type:      z.enum(['idea', 'problem', 'praise']),
    message:   z.string().trim().min(3).max(2000),
    app_build: z.string().trim().max(20).optional(),
    platform:  z.string().trim().max(20).optional()
});
const actionFeedback = z.object({
    status: z.enum(['new', 'read', 'done'])
});

// ── Admin ─────────────────────────────────────────────────────────────────────
const actionReport = z.object({
    status: z.enum(['reviewed', 'actioned'])
});

const actionUser = z.object({
    action: z.enum(['warn', 'restrict', 'ban', 'clear'])
});

module.exports = {
    // auth
    googleLogin, facebookLogin, passwordlessLogin, sendMagicLink, verifyOtp, adminLogin, refreshToken, logout,
    // users
    updateUser, onboardUser, updateProfile, updateStatus, setTestFlag, setTestVisibility, helperDecision, exportUsers, adminEraseUser,
    // ratings
    createRating,
    // bookings
    createBooking, updateBookingStatus,
    // tasks
    createTask, applyToTask, assignTask, updateTaskStatus, changeTaskDate, deleteTask,
    // messages
    createConversation, sendMessage, markMessagesRead,
    // reports & admin
    submitReport, actionReport, actionUser,
    submitFeedback, actionFeedback,
    editMessage
};
