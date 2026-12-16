
export enum UserRole {
  ADMIN = 'Admin',
  PROVIDER = 'Provider',
  CUSTOMER = 'Customer',
  GUEST = 'Guest'
}

export enum UserStatus {
  ACTIVE = 'Active',
  SUSPENDED = 'Suspended',
  BLOCKED = 'Blocked',
  PENDING_ONBOARDING = 'Pending Onboarding',
  PENDING_APPROVAL = 'Pending Approval',
  DELETED = 'Deleted'
}

export enum BookingStatus {
  PENDING = 'Pending',
  CONFIRMED = 'Confirmed',
  COMPLETED = 'Completed',
  EXPIRED = 'Expired',
  REJECTED = 'Rejected',
  CANCELLED = 'Cancelled',
  DECLINED = 'Declined'
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  createdAt: string;
  avatar: string;
  provider: 'Email' | 'Google' | 'Facebook' | 'OTP';
  onboarded: boolean;
  bio?: string;
  isTest?: boolean;
  rating?: number;
  completedJobs?: number;
  availability?: string[];
  applicationDate?: string;
  address?: string;
  // Professional Address Fields
  streetName?: string;
  streetNumber?: string;
  city?: string;
  country?: string;
  pincode?: string;
  years?: number;
  phone?: string;
  // Added languages property to resolve type errors in mock data and support backend fields
  languages?: string;
}

export interface Service {
  id: string;
  name: string;
  category: string;
  icon: string;
  providerCount: number;
  status: 'Active' | 'Inactive';
  description?: string;
  color?: string; // UI decoration
}

export interface Booking {
  id: string;
  customerId: string;
  customerName: string;
  providerId: string;
  providerName: string;
  serviceName: string;
  date: string;
  time?: string;
  status: BookingStatus;
  message?: string;
  createdAt?: string;
  customerAvatar?: string;
  providerAvatar?: string;
}

export interface Review {
  id: string;
  customerName: string;
  providerId?: string;
  rating: number;
  comment: string;
  serviceName: string;
  status: 'Pending' | 'Approved' | 'Rejected' | 'Flagged';
  date: string;
}

export interface DashboardStats {
  totalUsers: number;
  adImpressions: number;
  adClicks: number;
  pendingInquiries: number;
  averageRating: number | null;
  engagementData: { month: string; value: number }[];
  categoryData: { name: string; value: number }[];
}

export interface Trend { pct: number | null; direction: 'up' | 'down' | 'flat'; good: boolean | null; }
export interface Kpi { value: number; previous: number; trend: Trend; }
export interface Overview {
  period: 7 | 30;
  includeTest: boolean;
  totalUsers: number;
  signups: { customers: Kpi; helpers: Kpi };
  helpersPending: number;
  bookings: { created: Kpi; completed: Kpi; cancelled: Kpi };
  conversion: {
    rate: number | null; previous: number | null; conversations: number; booked: number;
    trend: { points: number | null; direction: 'up' | 'down' | 'flat'; good: boolean | null };
  };
  reports: { open: number; new: Kpi };
  rating: { average: number | null; count: number };
  messagesPerDay: { day: string; value: number }[];
  messagesTotal: number;
}

export interface UserDetail {
  profile: {
    id: string; name: string | null; email: string | null; role: string; status: string; avatar?: string | null;
    bio?: string | null; city?: string | null; country?: string | null; languages?: string | null;
    service_categories?: string | null; rating?: number | null; rate?: number | null;
    trust_score?: number | null; risk_score?: number | null; subscription_plan?: string | null;
    isTest: boolean; created_at: string;
  };
  bookings: { id: string; service: string; status: string; scheduled_date?: string; created_at: string;
    customer_name?: string; provider_name?: string; role: 'customer' | 'helper' }[];
  reviews: { id: number; stars: number; comment?: string; status: string; created_at: string;
    author_name?: string; provider_name?: string; direction: 'given' | 'received' }[];
  reports: { id: number; category: string; status: string; description?: string; created_at: string;
    reporter_name?: string; reported_name?: string; direction: 'by' | 'against' }[];
  history: { id: number; action: string; details: any; actor: string; created_at: string }[];
}

export interface Message {
  id: string; 
  senderId: string;
  text: string;
  timestamp: string;
  read: boolean;
}

export interface Conversation {
  id: string;
  participantId: string;
  participantName: string;
  participantAvatar: string;
  lastMessage: string;
  lastTimestamp: string;
  messages: Message[];
  serviceContext?: string;
}

export interface AuditEntry {
  id: number;
  action: string;
  target_user_id: string | null;
  details: Record<string, unknown> | null;
  actor: string;
  created_at: string;
}
