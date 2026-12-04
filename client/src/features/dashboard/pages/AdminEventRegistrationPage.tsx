import React, { useEffect, useState, useMemo, useRef, useCallback } from 'react';
import { Link, useSearchParams, useLocation } from 'react-router-dom';
import { exhibitionService } from '../../../services/exhibitions/exhibitionService';
import { bookingService } from '../../../services/bookings/bookingService';
import { Exhibition, Booking } from '../../../types';
import { useAuthStore } from '../../../stores/authStore';
import { Button } from '../../../components/ui/Button';
import { BackButton } from '../../../components/ui/BackButton';
import { BookingStatusBadge, PaymentStatusBadge } from '../../../components/ui/Badge';
import { formatDisplayDate } from '../../../utils/date';
import {
  downloadInvoicePdf,
  downloadReceiptPdf,
  getLatestBookingReceiptTarget,
} from '../../../utils/downloadInvoicePdf';
import { AdminRegisterExhibitorModal } from '../components/AdminRegisterExhibitorModal';
import { BookingDetailModal } from '../../bookings/components/BookingDetailModal';
import { ContractFormModal } from '../../bookings/components/ContractFormModal';
import { InvoicePdfModal } from '../../invoices/components/InvoicePdfModal';
import { buildContractDataFromBooking } from '../../bookings/components/contractUtils';
import { CompletePaymentModal } from '../../payments/components/CompletePaymentModal';
import { TablePagination } from '../../../components/ui/TablePagination';
import { EventSelectorDropdown } from '../../../components/ui/EventSelectorDropdown';
import {
  CalendarPlus,
  Calendar,
  Search,
  RefreshCw,
  PlusCircle,
  Eye,
  CheckCircle2,
  MapPin,
  ShieldCheck,
  TrendingUp,
  Share2,
  Check,
  Users,
  CreditCard,
  Download,
  Layers,
  Clock,
  X,
  FileText,
} from 'lucide-react';

export const AdminEventRegistrationPage: React.FC = () => {
  const { user } = useAuthStore();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const isStaff = user?.role === 'STAFF';
  const isAdmin = user?.role === 'ADMIN';
  const isSuperAdmin = user?.role === 'SUPERADMIN';
  const canToggleDesk = isAdmin || isSuperAdmin;

  const urlTab = searchParams.get('tab');
  const initialTab =
    urlTab === 'registrations' || urlTab === 'ADMIN_DATA' ? 'ADMIN_DATA' : 'EVENTS';

  // Tab State: 'EVENTS' (Display All Events) vs 'ADMIN_DATA' (Registered Data Separately)
  const [activeTab, setActiveTab] = useState<'EVENTS' | 'ADMIN_DATA'>(initialTab);

  useEffect(() => {
    if (urlTab === 'registrations' || urlTab === 'ADMIN_DATA') {
      setActiveTab('ADMIN_DATA');
    } else if (urlTab === 'events' || urlTab === 'EVENTS') {
      setActiveTab('EVENTS');
    }
  }, [urlTab]);

  // Capture notifications passed via navigation (e.g. from event builder after creation)
  useEffect(() => {
    const navNotification = (location.state as any)?.notification;
    if (navNotification) {
      setSuccessBanner(navNotification.message || navNotification.title || 'Exhibition saved successfully.');
      window.history.replaceState({}, document.title);
    }
  }, [location.state]);

  // Desk Scope: 'MY_DESK' shows only current user's bookings, 'TEAM_DESK' shows all (Admin/SuperAdmin only)
  const [deskScope, setDeskScope] = useState<'MY_DESK' | 'TEAM_DESK'>('MY_DESK');

  // Exhibitions & Bookings Data
  const [exhibitions, setExhibitions] = useState<Exhibition[]>([]);
  const [adminBookings, setAdminBookings] = useState<Booking[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(true);
  const [loadingBookings, setLoadingBookings] = useState(true);

  // Filters & Pagination for Events Tab
  const [eventSearch, setEventSearch] = useState('');
  const [eventStatusFilter, setEventStatusFilter] = useState('PUBLISHED');
  const [eventPage, setEventPage] = useState(1);
  const EVENT_PAGE_SIZE = 6;

  // Filters for Registered Data Tab
  const [bookingSearch, setBookingSearch] = useState('');
  const [bookingStartDate, setBookingStartDate] = useState('');
  const [bookingEndDate, setBookingEndDate] = useState('');
  const [bookingExhibitionFilter, setBookingExhibitionFilter] = useState('ALL');
  const [registrarFilter, setRegistrarFilter] = useState<string>(isStaff ? 'STAFF' : 'ALL');
  const [balanceOnlyFilter, setBalanceOnlyFilter] = useState(false);
  const [bookingPage, setBookingPage] = useState(1);

  // Synchronized refs to prevent stale closure overwrites (from onFocus, async auth effects, etc.)
  const deskScopeRef = useRef(deskScope);
  deskScopeRef.current = deskScope;

  const registrarFilterRef = useRef(registrarFilter);
  registrarFilterRef.current = registrarFilter;

  const balanceOnlyFilterRef = useRef(balanceOnlyFilter);
  balanceOnlyFilterRef.current = balanceOnlyFilter;
  const BOOKING_PAGE_SIZE = 10;

  // Modal & Share States
  const [selectedExhibitionForReg, setSelectedExhibitionForReg] = useState<Exhibition | null>(null);
  const [inspectedBooking, setInspectedBooking] = useState<Booking | null>(null);
  const [contractBooking, setContractBooking] = useState<Booking | null>(null);
  const [viewingReceipt, setViewingReceipt] = useState<{ id: string; label?: string } | null>(null);
  const [payingBooking, setPayingBooking] = useState<Booking | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);
  const [copiedEventId, setCopiedEventId] = useState<string | null>(null);

  const handleShareEvent = async (e: Exhibition) => {
    const shareUrl = `${window.location.origin}/exhibitions/${e.slug || e.id}/book`;
    const shareData = {
      title: e.title,
      text: `Register for ${e.title} at ${e.venue}, ${e.city}`,
      url: shareUrl,
    };

    if (navigator.share && navigator.canShare && navigator.canShare(shareData)) {
      try {
        await navigator.share(shareData);
        return;
      } catch {
        // User cancelled or share failed, fallback to clipboard
      }
    }

    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedEventId(e.id);
      setTimeout(() => setCopiedEventId(null), 3000);
    } catch (err) {
      console.error('Failed to copy link:', err);
    }
  };

  async function fetchExhibitions() {
    try {
      setLoadingEvents(true);
      const data = await exhibitionService.getExhibitions();
      setExhibitions(data);
    } catch (err) {
      console.error('Failed to load exhibitions:', err);
    } finally {
      setLoadingEvents(false);
    }
  }

  const fetchRegisteredBookings = useCallback(
    async (filterRole?: string, balanceOnly?: boolean, scope?: 'MY_DESK' | 'TEAM_DESK') => {
      try {
        setLoadingBookings(true);
        const effectiveScope = scope ?? deskScopeRef.current;
        const effectiveRole = filterRole ?? registrarFilterRef.current;
        const effectiveBalance = balanceOnly ?? balanceOnlyFilterRef.current;
        const params: any = { limit: 200 };

        // Personal desk: always filter by current user's own bookings
        // Staff is always locked to personal desk
        if (isStaff || effectiveScope === 'MY_DESK') {
          params.bookedByUserId = 'me';
        } else {
          // Team desk (Admin/SuperAdmin): optionally filter by registrar role
          if (effectiveRole && effectiveRole !== 'ALL') {
            params.registeredByRole = effectiveRole;
          }
        }

        if (effectiveBalance) {
          params.hasBalanceOnly = true;
        }
        const res = await bookingService.getAllBookings(params);
        const rawList = Array.isArray(res)
          ? res
          : Array.isArray(res?.data)
          ? res.data
          : Array.isArray(res?.bookings)
          ? res.bookings
          : [];
        setAdminBookings(rawList);
      } catch (err) {
        console.error('Failed to load registered bookings:', err);
      } finally {
        setLoadingBookings(false);
      }
    },
    [isStaff]
  );

  // Staff is restricted to personal desk only; never overwrite an Admin/SuperAdmin's choice of TEAM_DESK
  useEffect(() => {
    if (isStaff && deskScopeRef.current !== 'MY_DESK') {
      deskScopeRef.current = 'MY_DESK';
      setDeskScope('MY_DESK');
      fetchRegisteredBookings(registrarFilterRef.current, balanceOnlyFilterRef.current, 'MY_DESK');
    }
  }, [isStaff, fetchRegisteredBookings]);

  useEffect(() => {
    fetchExhibitions();
    fetchRegisteredBookings(registrarFilterRef.current, balanceOnlyFilterRef.current, deskScopeRef.current);

    const onFocus = () => {
      fetchExhibitions();
      fetchRegisteredBookings(registrarFilterRef.current, balanceOnlyFilterRef.current, deskScopeRef.current);
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [fetchRegisteredBookings]);

  const handleRefreshAll = () => {
    fetchExhibitions();
    fetchRegisteredBookings(registrarFilterRef.current, balanceOnlyFilterRef.current, deskScopeRef.current);
  };

  const handleDeskScopeChange = (newScope: 'MY_DESK' | 'TEAM_DESK') => {
    deskScopeRef.current = newScope;
    setDeskScope(newScope);
    setBookingPage(1);
    fetchRegisteredBookings(registrarFilterRef.current, balanceOnlyFilterRef.current, newScope);
  };

  const handleRegistrationSuccess = (newBooking: any) => {
    const bookingRef = newBooking?.bookingReference || newBooking?.data?.bookingReference || 'N/A';
    setSuccessBanner(
      `Registration created successfully! Reference: ${bookingRef}. Stalls allocated.`
    );
    // Optimistically update adminBookings immediately so statistics update without delay
    if (newBooking) {
      const formattedBooking: Booking = {
        ...newBooking,
        id: newBooking.id || newBooking.bookingId || newBooking.data?.bookingId,
        bookingReference: bookingRef,
        status: newBooking.status || newBooking.data?.bookingStatus || 'CONFIRMED',
        paymentStatus: newBooking.paymentStatus || newBooking.data?.paymentStatus || 'PAID_FULL',
        grandTotal: newBooking.grandTotal || newBooking.totalAmount || 0,
      };
      setAdminBookings((prev) => {
        const exists = prev.some(
          (b) => b.id === formattedBooking.id || b.bookingReference === formattedBooking.bookingReference
        );
        if (exists) return prev;
        return [formattedBooking, ...prev];
      });
    }
    fetchExhibitions();
    fetchRegisteredBookings(registrarFilterRef.current, balanceOnlyFilterRef.current, deskScopeRef.current);
    setActiveTab('ADMIN_DATA');
    setTimeout(() => setSuccessBanner(null), 8000);
  };

  const currentUpcomingEvent = useMemo(() => {
    const now = new Date();
    const published = exhibitions.filter(
      (e) => e.status === 'PUBLISHED' && new Date(e.endDate) >= now
    );
    if (published.length === 0) return null;
    return published.sort(
      (a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime()
    )[0];
  }, [exhibitions]);

  // Filtered Events
  const filteredExhibitions = useMemo(() => {
    return exhibitions.filter((e) => {
      const matchesSearch =
        !eventSearch.trim() ||
        e.title.toLowerCase().includes(eventSearch.toLowerCase()) ||
        (e.city && e.city.toLowerCase().includes(eventSearch.toLowerCase())) ||
        (e.venue && e.venue.toLowerCase().includes(eventSearch.toLowerCase())) ||
        (e.eventCode && e.eventCode.toLowerCase().includes(eventSearch.toLowerCase())) ||
        (e.category && e.category.toLowerCase().includes(eventSearch.toLowerCase()));

      const matchesStatus =
        eventStatusFilter === 'ALL' || e.status === eventStatusFilter;

      return matchesSearch && matchesStatus;
    });
  }, [exhibitions, eventSearch, eventStatusFilter]);

  useEffect(() => {
    setEventPage(1);
  }, [eventSearch, eventStatusFilter]);

  const paginatedExhibitions = useMemo(() => {
    const start = (eventPage - 1) * EVENT_PAGE_SIZE;
    return filteredExhibitions.slice(start, start + EVENT_PAGE_SIZE);
  }, [filteredExhibitions, eventPage]);

  // Filtered Admin Bookings
  const filteredAdminBookings = useMemo(() => {
    return adminBookings.filter((b) => {
      const q = bookingSearch.toLowerCase().trim();
      
      const createdAtDate = new Date(b.createdAt);
      const formattedDate = !isNaN(createdAtDate.getTime())
        ? createdAtDate.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).toLowerCase()
        : '';
      const isoDateStr = b.createdAt ? b.createdAt.substring(0, 10) : '';

      const matchesSearch =
        !q ||
        b.bookingReference.toLowerCase().includes(q) ||
        (b.company?.name && b.company.name.toLowerCase().includes(q)) ||
        (b.company?.contactPerson && b.company.contactPerson.toLowerCase().includes(q)) ||
        (b.contactPerson && b.contactPerson.toLowerCase().includes(q)) ||
        (b.billingName && b.billingName.toLowerCase().includes(q)) ||
        (b.exhibition?.title && b.exhibition.title.toLowerCase().includes(q)) ||
        (b.stalls && b.stalls.some((bs) => bs.stall?.stallNumber?.toLowerCase().includes(q))) ||
        formattedDate.includes(q) ||
        isoDateStr.includes(q);

      const matchesExhibition =
        bookingExhibitionFilter === 'ALL' || b.exhibitionId === bookingExhibitionFilter;

      const matchesBalance =
        !balanceOnlyFilter ||
        (Number(b.balanceAmount) > 0 &&
          Number(b.paidAmount || 0) > 0 &&
          b.paymentStatus !== 'UNPAID' &&
          b.status !== 'CANCELLED' &&
          b.status !== 'EXPIRED');

      // Date Range Filter (From Date / To Date)
      let matchesDate = true;
      if (bookingStartDate) {
        const start = new Date(bookingStartDate);
        start.setHours(0, 0, 0, 0);
        if (createdAtDate < start) {
          matchesDate = false;
        }
      }
      if (bookingEndDate && matchesDate) {
        const end = new Date(bookingEndDate);
        end.setHours(23, 59, 59, 999);
        if (createdAtDate > end) {
          matchesDate = false;
        }
      }

      return matchesSearch && matchesExhibition && matchesBalance && matchesDate;
    });
  }, [adminBookings, bookingSearch, bookingStartDate, bookingEndDate, bookingExhibitionFilter, balanceOnlyFilter]);

  useEffect(() => {
    setBookingPage(1);
  }, [bookingSearch, bookingStartDate, bookingEndDate, bookingExhibitionFilter, registrarFilter, balanceOnlyFilter, deskScope]);

  const paginatedAdminBookings = useMemo(() => {
    const start = (bookingPage - 1) * BOOKING_PAGE_SIZE;
    return filteredAdminBookings.slice(start, start + BOOKING_PAGE_SIZE);
  }, [filteredAdminBookings, bookingPage]);

  // Statistics
  const totalExhibitions = exhibitions.length;
  const publishedExhibitions = exhibitions.filter((e) => e.status === 'PUBLISHED').length;
  const totalAdminRegistrations = adminBookings.length;
  const totalAdminValue = adminBookings.reduce((sum, b) => sum + (Number(b.grandTotal) || 0), 0);

  // Booking source display helper
  const getSourceBadge = (source?: string) => {
    switch (source) {
      case 'CLIENT_DIRECT': return { label: 'Client Direct', cls: 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300 border-blue-200 dark:border-blue-800' };
      case 'STAFF_ASSISTED': return { label: 'Staff Assisted', cls: 'bg-orange-50 text-orange-700 dark:bg-orange-950 dark:text-orange-300 border-orange-200 dark:border-orange-800' };
      case 'ADMIN_DIRECT': return { label: 'Admin Direct', cls: 'bg-purple-50 text-purple-700 dark:bg-purple-950 dark:text-purple-300 border-purple-200 dark:border-purple-800' };
      case 'SUPERADMIN_MANUAL': return { label: 'SuperAdmin', cls: 'bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300 border-rose-200 dark:border-rose-800' };
      default: return { label: 'Unknown', cls: 'bg-slate-50 text-slate-500 dark:bg-slate-800 dark:text-slate-400 border-slate-200 dark:border-slate-700' };
    }
  };

  return (
    <div className="space-y-6">
      {/* Back to Dashboard */}
      <div>
        <BackButton
          to={isStaff ? '/staff/dashboard' : '/admin/dashboard'}
          label="Back to Dashboard"
        />
      </div>

      {/* Top Header */}
      <div className="border-b border-slate-200 dark:border-slate-800 pb-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-purple-100 dark:bg-purple-950/70 text-purple-700 dark:text-purple-300">
              <CalendarPlus className="w-6 h-6" />
            </span>
            <div>
              <h1 className="text-2xl font-black text-slate-900 dark:text-slate-100 tracking-tight">
                Event Registration Hub
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Your personal workspace for exhibitor registrations, stall allocation, and booking operations.
                {deskScope === 'MY_DESK'
                  ? <strong className="text-purple-600 dark:text-purple-400"> Showing your own registrations only.</strong>
                  : <strong className="text-indigo-600 dark:text-indigo-400"> Showing all team registrations.</strong>
                }
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleRefreshAll}
            leftIcon={<RefreshCw className={`w-3.5 h-3.5 ${loadingEvents || loadingBookings ? 'animate-spin' : ''}`} />}
            className="font-bold text-xs shadow-xs"
          >
            Refresh
          </Button>

          {!isStaff && (
            <Link
              to="/workspace/events/new"
              state={{ from: '/workspace/events/register', fromLabel: 'Back to Event Registration Hub' }}
            >
              <Button
                type="button"
                variant="primary"
                size="sm"
                leftIcon={<PlusCircle className="w-3.5 h-3.5" />}
                className="bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs shadow-xs"
              >
                Create New Exhibition
              </Button>
            </Link>
          )}
        </div>
      </div>

      {/* Metrics Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Total Exhibitions</span>
            <Calendar className="w-4 h-4 text-purple-500" />
          </div>
          <p className="text-2xl font-black text-slate-900 dark:text-slate-100 font-mono mt-2">
            {totalExhibitions}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">Platform catalog</p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider">
              Open For Booking
            </span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400 font-mono mt-2">
            {publishedExhibitions}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">Published & active</p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 uppercase tracking-wider">
              {deskScope === 'MY_DESK' ? 'My Registrations' : 'Team Registrations'}
            </span>
            {deskScope === 'MY_DESK' ? <Users className="w-4 h-4 text-indigo-500" /> : <ShieldCheck className="w-4 h-4 text-indigo-500" />}
          </div>
          <p className="text-2xl font-black text-indigo-600 dark:text-indigo-400 font-mono mt-2">
            {totalAdminRegistrations}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">
            {deskScope === 'MY_DESK' ? 'Bookings you personally created' : 'All team bookings'}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-purple-600 dark:text-purple-400 uppercase tracking-wider">
              {deskScope === 'MY_DESK' ? 'My Revenue' : 'Total Revenue'}
            </span>
            <TrendingUp className="w-4 h-4 text-purple-500" />
          </div>
          <p className="text-2xl font-black text-purple-700 dark:text-purple-300 font-mono mt-2 truncate">
            ₹{totalAdminValue.toLocaleString()}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">
            {deskScope === 'MY_DESK' ? 'Revenue from your bookings' : 'Revenue from all team bookings'}
          </p>
        </div>
      </div>

      {/* Success Notification Banner */}
      {successBanner && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-2xl text-xs font-semibold flex items-center justify-between shadow-xs">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <span>{successBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessBanner(null)}
            className="text-emerald-700 hover:text-emerald-900 font-bold ml-4"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={() => {
            setActiveTab('EVENTS');
            fetchExhibitions();
          }}
          className={`flex items-center gap-2 py-3 px-4 font-bold text-xs border-b-2 transition-all ${
            activeTab === 'EVENTS'
              ? 'border-purple-600 text-purple-600 dark:text-purple-400 bg-purple-50/50 dark:bg-purple-950/20'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
          }`}
        >
          <Calendar className="w-4 h-4" />
          <span>Available Exhibitions</span>
          <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[10px] font-mono">
            {exhibitions.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('ADMIN_DATA');
            fetchRegisteredBookings(registrarFilterRef.current, balanceOnlyFilterRef.current, deskScopeRef.current);
          }}
          className={`flex items-center gap-2 py-3 px-4 font-bold text-xs border-b-2 transition-all ${
            activeTab === 'ADMIN_DATA'
              ? 'border-purple-600 text-purple-600 dark:text-purple-400 bg-purple-50/50 dark:bg-purple-950/20'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>{deskScope === 'MY_DESK' ? 'My Registrations' : 'Team Registrations'}</span>
          <span className="px-2 py-0.5 rounded-full bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-300 text-[10px] font-mono font-bold">
            {adminBookings.length}
          </span>
        </button>
      </div>

      {/* TAB 1: ALL EXHIBITIONS DISPLAY */}
      {activeTab === 'EVENTS' && (
        <div className="space-y-4">
          {/* Search & Filters */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Search exhibitions by title, city, venue, or code..."
                value={eventSearch}
                onChange={(e) => setEventSearch(e.target.value)}
                className="w-full pl-9 pr-4 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs outline-none focus:ring-2 focus:ring-purple-500/30"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
              {/* Status Filter - Hidden for staff alone */}
              {!isStaff && (
                <div className="flex items-center gap-1.5">
                  <label className="text-xs font-bold text-slate-500 shrink-0">Status:</label>
                  <select
                    value={eventStatusFilter}
                    onChange={(e) => setEventStatusFilter(e.target.value)}
                    className="text-xs p-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl outline-none font-semibold text-slate-800 dark:text-slate-200 cursor-pointer hover:border-purple-300 dark:hover:border-purple-700 transition-colors"
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="PUBLISHED">Published (Ready for Booking)</option>
                    <option value="DRAFT">Draft Mode</option>
                    <option value="COMPLETED">Completed</option>
                    <option value="CANCELLED">Cancelled</option>
                  </select>
                </div>
              )}
            </div>
          </div>

          {loadingEvents ? (
            <div className="p-12 text-center text-xs text-slate-400">Loading platform exhibitions...</div>
          ) : filteredExhibitions.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-800 rounded-3xl p-12 text-center space-y-3">
              <Calendar className="w-10 h-10 text-slate-300 mx-auto" />
              <h3 className="font-bold text-sm text-slate-700 dark:text-slate-300">No Exhibitions Found</h3>
              <p className="text-xs text-slate-400 max-w-sm mx-auto">
                No events matched your search keyword or status filter. Try clearing filters or create a new exhibition.
              </p>
              <Link
                to="/workspace/events/new"
                state={{ from: '/workspace/events/register', fromLabel: 'Back to Event Registration Hub' }}
              >
                <Button variant="primary" size="sm" className="bg-purple-600 hover:bg-purple-700 text-white mt-2">
                  Create Exhibition
                </Button>
              </Link>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                {paginatedExhibitions.map((e) => {
                // Calculate accurate stall numbers
                const allStalls = (e.floorPlans || []).flatMap((fp: any) => fp.stalls || []);
                const totalStalls = allStalls.length > 0
                  ? allStalls.length
                  : typeof e.totalStalls === 'number' && e.totalStalls > 0
                  ? e.totalStalls
                  : 0;

                // Stalls on floor plans that are booked/held/blocked
                const stallsBookedFromFloorPlan = allStalls.filter(
                  (s: any) => s.status && s.status !== 'AVAILABLE'
                ).length;

                let bookedCount = allStalls.length > 0
                  ? stallsBookedFromFloorPlan
                  : typeof e.bookedStallsCount === 'number'
                  ? e.bookedStallsCount
                  : 0;

                // Also check if any non-cancelled bookings exist in adminBookings for this event
                const evBookings = adminBookings.filter(
                  (b) => b.exhibitionId === e.id && b.status !== 'CANCELLED' && b.status !== 'EXPIRED'
                );
                if (evBookings.length > 0) {
                  const bookedFromAdminList = evBookings.reduce(
                    (sum, b) => sum + (b.stalls?.length || 1),
                    0
                  );
                  if (bookedFromAdminList > bookedCount) {
                    bookedCount = bookedFromAdminList;
                  }
                }

                // If backend computed bookedStallsCount and it's higher
                if (typeof e.bookedStallsCount === 'number' && e.bookedStallsCount > bookedCount) {
                  bookedCount = e.bookedStallsCount;
                }

                // Cap bookedCount at totalStalls (if totalStalls > 0)
                if (totalStalls > 0 && bookedCount > totalStalls) {
                  bookedCount = totalStalls;
                }

               const availableStalls = Math.max(0, totalStalls - bookedCount);
                const percentBooked = totalStalls > 0 ? Math.min(100, Math.round((bookedCount / totalStalls) * 100)) : 0;
                const isFull = e.isFull === true || (totalStalls > 0 && (availableStalls === 0 || bookedCount >= totalStalls));
                const isCurrentUpcoming = currentUpcomingEvent && e.id === currentUpcomingEvent.id;

                // 
                const now = new Date();
                const isBookingClosed = Boolean(
                  e.status === 'COMPLETED' ||
                  e.status === 'CANCELLED' ||
                  (e.bookingEndDate && now > new Date(e.bookingEndDate)) ||
                  (!e.bookingEndDate && e.startDate && now > new Date(new Date(e.startDate).getTime() - 15 * 24 * 60 * 60 * 1000)) ||
                  (e.endDate && now > new Date(e.endDate))
                );

                return (
                  <div
                    key={e.id}
                    className={`bg-white dark:bg-slate-900 border rounded-2xl overflow-hidden shadow-xs hover:shadow-md transition-all flex flex-col justify-between group ${
                      isFull
                        ? 'border-rose-300 dark:border-rose-900/60'
                        : isCurrentUpcoming
                        ? 'border-purple-600 ring-2 ring-purple-500/20 shadow-md'
                        : 'border-slate-200 dark:border-slate-800 opacity-90'
                    }`}
                  >
                    <div>
                      {/* Event Banner Header */}
                      <div className="h-32 bg-slate-900 relative p-4 flex flex-col justify-between text-white overflow-hidden">
                        {e.bannerUrl && (
                          <img
                            src={e.bannerUrl}
                            alt={e.title}
                            className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                          />
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-950/50 to-black/30 pointer-events-none" />
                        <div className="relative z-10 flex items-center justify-between">
                          <span className="font-mono font-bold text-[11px] px-2.5 py-0.5 rounded-full bg-black/40 backdrop-blur-xs text-purple-200 border border-purple-400/30">
                            {e.eventCode || 'EX'}-{e.edition || '01'}
                          </span>
                          <span
                            className={`text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full flex items-center gap-1 ${
                              isFull
                                ? 'bg-rose-600 text-white ring-2 ring-rose-400 shadow-sm'
                                : isCurrentUpcoming
                                ? 'bg-purple-600 text-white ring-2 ring-purple-300'
                                : e.status === 'PUBLISHED'
                                ? 'bg-slate-700 text-slate-200'
                                : e.status === 'COMPLETED'
                                ? 'bg-blue-500 text-white'
                                : 'bg-amber-500 text-white'
                            }`}
                          >
                            {isFull
                              ? 'Fully Booked • Housefull'
                              : isCurrentUpcoming
                              ? 'Current Active Event'
                              : e.status}
                          </span>
                        </div>

                        <div className="relative z-10">
                            {e.category && (
                              <span className="text-[10px] font-bold text-indigo-200 uppercase tracking-wider block drop-shadow-sm">
                                {e.category}
                              </span>
                            )}
                            <Link
                              to={`/exhibitions/${e.slug || e.id}?from=/workspace/events/register`}
                              state={{ from: '/workspace/events/register', fromLabel: 'Event Registration Hub' }}
                              className="hover:underline"
                            >
                              <h3 className="font-black text-sm text-white line-clamp-1 group-hover:text-purple-200 transition-colors drop-shadow-md">
                                {e.title}
                              </h3>
                            </Link>
                          </div>
                      </div>

                      {/* Event Metadata */}
                      <div className="p-4 space-y-3 text-xs">
                        <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                          <MapPin className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                          <span className="truncate">{e.venue}, {e.city}</span>
                        </div>

                        <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                          <Calendar className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                          <span>
                            {formatDisplayDate(e.startDate)} – {formatDisplayDate(e.endDate)}
                          </span>
                        </div>

                        {/* Stall Capacity Meter */}
                        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                          <div className="flex justify-between items-center text-[11px]">
                            <span className="text-slate-500 dark:text-slate-400 font-medium">Booked Stalls:</span>
                            <span className="font-bold font-mono text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                              {bookedCount} / {totalStalls} stalls ({percentBooked}%)
                              {isFull && (
                                <span className="px-1.5 py-0.5 bg-rose-100 dark:bg-rose-950/80 text-rose-700 dark:text-rose-300 text-[9px] font-black uppercase rounded">
                                  Full
                                </span>
                              )}
                            </span>
                          </div>
                          <div className="w-full bg-slate-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${
                                isFull
                                  ? 'bg-rose-500'
                                  : percentBooked >= 85
                                  ? 'bg-amber-500'
                                  : 'bg-purple-600'
                              }`}
                              style={{ width: `${percentBooked}%` }}
                            />
                          </div>
                          <div className="flex justify-between text-[10px] text-slate-400">
                            <span>
                              {isFull ? (
                                <strong className="text-rose-600 dark:text-rose-400 font-semibold">0 stalls remaining</strong>
                              ) : (
                                `${availableStalls} ${availableStalls === 1 ? 'stall' : 'stalls'} available`
                              )}
                            </span>
                            <span>{isFull ? 'Registrations Closed' : isBookingClosed ? 'Bookings Closed' : 'Allocation Open'}</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Card Actions */}
                    <div className="p-4 pt-0">
                      <div className="flex items-center gap-2">
                        {isFull || isBookingClosed  ? (
                          // When stall is full: hide registration and show "See Details" navigating to event details page
                          <Link
                            to={`/exhibitions/${e.slug || e.id}?from=/workspace/events/register`}
                            state={{ from: '/workspace/events/register', fromLabel: 'Event Registration Hub' }}
                            className="flex-1"
                          >
                            <Button
                              type="button"
                              variant="outline"
                              size="md"
                              leftIcon={<Eye className="w-4 h-4 text-purple-600 dark:text-purple-400" />}
                              className="w-full font-black text-xs py-2.5 rounded-xl border-purple-300 dark:border-purple-800/80 hover:bg-purple-50 dark:hover:bg-purple-950/50 text-purple-700 dark:text-purple-300 shadow-xs"
                            >
                              See Details
                            </Button>
                          </Link>
                        ) : e.status === 'PUBLISHED' ? (
                          // When not full and published: provide both "View Details" and "Register to Event"
                          <>
                            <Link
                              to={`/exhibitions/${e.slug || e.id}?from=/workspace/events/register`}
                              state={{ from: '/workspace/events/register', fromLabel: 'Event Registration Hub' }}
                              className="shrink-0"
                            >
                              <Button
                                type="button"
                                variant="outline"
                                size="md"
                                leftIcon={<Eye className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />}
                                className="font-bold text-xs py-2.5 px-3 rounded-xl border-purple-200 dark:border-purple-800/80 hover:bg-purple-50 dark:hover:bg-purple-950/50 text-purple-700 dark:text-purple-300 shadow-xs"
                                title="View Event Details & Floor Plan Overview"
                              >
                                View Details
                              </Button>
                            </Link>

                            <Link
                              to={`/exhibitions/${e.slug || e.id}/book?from=/workspace/events/register`}
                              state={{ from: '/workspace/events/register', fromLabel: 'Event Registration Hub' }}
                              className="flex-1"
                            >
                              <Button
                                type="button"
                                variant="primary"
                                size="md"
                                leftIcon={<Layers className="w-4 h-4" />}
                                className="w-full font-black text-xs py-2.5 rounded-xl shadow-xs cursor-pointer bg-purple-600 hover:bg-purple-700 text-white"
                                title="Open Stall Reservation & Booking Wizard"
                              >
                                Register to Event
                              </Button>
                            </Link>
                          </>
                        ) : (
                          // When not published: show status
                          <Button
                            type="button"
                            variant="outline"
                            size="md"
                            disabled
                            className="flex-1 font-black text-xs py-2.5 rounded-xl shadow-xs bg-slate-100 dark:bg-slate-800 text-slate-400 border-slate-200 dark:border-slate-700 cursor-not-allowed"
                          >
                            Status: {e.status}
                          </Button>
                        )}

                        <button
                          type="button"
                          title={copiedEventId === e.id ? 'Event Link Copied!' : 'Share Event'}
                          onClick={() => handleShareEvent(e)}
                          className={`h-[42px] w-[42px] flex items-center justify-center rounded-xl font-bold text-xs transition-all active:scale-[0.95] shrink-0 ${
                            copiedEventId === e.id
                              ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 border border-emerald-300 dark:border-emerald-700'
                              : 'bg-purple-50 dark:bg-purple-950/60 hover:bg-purple-100 dark:hover:bg-purple-900/60 text-purple-600 dark:text-purple-300 border border-purple-200 dark:border-purple-800/60'
                          }`}
                        >
                          {copiedEventId === e.id ? (
                            <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <Share2 className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <TablePagination
              currentPage={eventPage}
              totalItems={filteredExhibitions.length}
              pageSize={EVENT_PAGE_SIZE}
              onPageChange={setEventPage}
              itemLabel="exhibitions"
            />
          </div>
        )}
        </div>
      )}

      {/* TAB 2: REGISTERED DATA DISPLAY (ADMIN & STAFF) */}
      {activeTab === 'ADMIN_DATA' && (
        <div className="space-y-4">
          {/* Desk Scope Toggle (Admin/SuperAdmin only) */}
          {canToggleDesk && (
            <div className="flex items-center gap-2 bg-white dark:bg-slate-900 p-3 rounded-2xl border border-slate-200 dark:border-slate-800">
              <span className="text-xs font-bold text-slate-500 shrink-0">Desk View:</span>
              <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
                <button
                  type="button"
                  onClick={() => handleDeskScopeChange('MY_DESK')}
                  className={`px-4 py-1.5 text-xs font-bold transition-all ${
                    deskScope === 'MY_DESK'
                      ? 'bg-purple-600 text-white'
                      : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
                  }`}
                >
                  My Desk
                </button>
                <button
                  type="button"
                  onClick={() => handleDeskScopeChange('TEAM_DESK')}
                  className={`px-4 py-1.5 text-xs font-bold transition-all ${
                    deskScope === 'TEAM_DESK'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
                  }`}
                >
                  Team Desk
                </button>
              </div>
              <span className="text-[10px] text-slate-400 ml-1">
                {deskScope === 'MY_DESK' ? 'Only bookings you created' : 'All team members\' bookings'}
              </span>
            </div>
          )}

          {/* Filters for Registered Data */}
         <div className="flex flex-col lg:flex-row flex-wrap items-stretch lg:items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
             <div className="relative flex-1 min-w-[280px] sm:min-w-[340px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Search by company, booking ref, stall No, or date..."
                value={bookingSearch}
                onChange={(e) => setBookingSearch(e.target.value)}
                className="w-full pl-9 pr-4 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs outline-none focus:ring-2 focus:ring-purple-500/30"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Date Range Filter */}
              <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700">
                <Calendar className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400 shrink-0" />
                <span className="text-[11px] font-bold text-slate-500 shrink-0">Date:</span>
                <input
                  type="date"
                  value={bookingStartDate}
                  max={bookingEndDate || undefined}
                  onChange={(e) => {
                    const val = e.target.value;
                    setBookingStartDate(val);
                    if (bookingEndDate && val && val > bookingEndDate) {
                      setBookingEndDate(val);
                    }
                  }}
                  className="text-xs bg-transparent text-slate-800 dark:text-slate-200 outline-none cursor-pointer"
                  title="From Date"
                />
                <span className="text-slate-400 text-xs font-semibold">to</span>
                <input
                  type="date"
                  value={bookingEndDate}
                  min={bookingStartDate || undefined}
                  onChange={(e) => {
                    const val = e.target.value;
                    setBookingEndDate(val);
                    if (bookingStartDate && val && val < bookingStartDate) {
                      setBookingStartDate(val);
                    }
                  }}
                  className="text-xs bg-transparent text-slate-800 dark:text-slate-200 outline-none cursor-pointer"
                  title="To Date"
                />
                {(bookingStartDate || bookingEndDate) && (
                  <button
                    type="button"
                    onClick={() => {
                      setBookingStartDate('');
                      setBookingEndDate('');
                    }}
                    className="p-0.5 text-slate-400 hover:text-rose-500 transition-colors ml-0.5 cursor-pointer"
                    title="Clear date filter"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              {/* Show registrar filter only in Team Desk mode */}
              {canToggleDesk && deskScope === 'TEAM_DESK' && (
                <div className="flex items-center gap-1.5">
                  <label className="text-xs font-bold text-slate-500 shrink-0">Registrar:</label>
                  <select
                    value={registrarFilter}
                    onChange={(e) => {
                      const val = e.target.value;
                      registrarFilterRef.current = val;
                      setRegistrarFilter(val);
                      setBookingPage(1);
                      fetchRegisteredBookings(val, balanceOnlyFilterRef.current, 'TEAM_DESK');
                    }}
                    className="text-xs p-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl outline-none font-semibold text-slate-800 dark:text-slate-200"
                  >
                    <option value="ALL">All Registered</option>
                    <option value="ADMIN">Admin Registered</option>
                    <option value="STAFF">Staff Registered</option>
                  </select>
                </div>
              )}

              <div className="flex items-center gap-1.5">
                <label className="text-xs font-bold text-slate-500 shrink-0">Exhibition:</label>
                <EventSelectorDropdown
                  events={exhibitions}
                  selectedEventId={bookingExhibitionFilter}
                  onSelectEvent={(eventId) => setBookingExhibitionFilter(eventId)}
                  allowAllOption={true}
                  allOptionLabel="All Events (Platform-Wide Overview)"
                  placeholder="Select Exhibition Event"
                  searchPlaceholder="Search published events..."
                  align="right"
                  buttonClassName="min-w-[200px] max-w-[280px] sm:max-w-[360px] md:max-w-[420px]"
                />
                {bookingExhibitionFilter !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => setBookingExhibitionFilter('ALL')}
                    className="px-2 py-1 text-xs font-bold text-purple-600 hover:text-purple-700 dark:text-purple-400 hover:bg-purple-50 dark:hover:bg-purple-950/60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                    title="Reset to all exhibitions"
                  >
                    Reset
                  </button>
                )}
              </div>

              <label className="inline-flex items-center gap-1.5 cursor-pointer text-xs font-semibold px-3 py-2 rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/50 dark:bg-amber-950/20 text-amber-800 dark:text-amber-300 transition-colors hover:bg-amber-100/50">
                <input
                  type="checkbox"
                  checked={balanceOnlyFilter}
                  onChange={(e) => {
                    const val = e.target.checked;
                    balanceOnlyFilterRef.current = val;
                    setBalanceOnlyFilter(val);
                    setBookingPage(1);
                    fetchRegisteredBookings(registrarFilterRef.current, val, deskScopeRef.current);
                  }}
                  className="rounded text-amber-600 focus:ring-amber-500"
                />
                <span>Pending Balance Only</span>
              </label>
            </div>
          </div>

          {loadingBookings ? (
            <div className="p-12 text-center text-xs text-slate-400">Loading registered exhibitor data...</div>
          ) : filteredAdminBookings.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-800 rounded-3xl p-12 text-center space-y-3">
              <ShieldCheck className="w-10 h-10 text-slate-300 mx-auto" />
              <h3 className="font-bold text-sm text-slate-700 dark:text-slate-300">
                No Registered Exhibitors Found
              </h3>
              <p className="text-xs text-slate-400 max-w-sm mx-auto">
                No bookings matching your active filters. Switch to the &quot;Available Exhibitions&quot; tab and click &quot;Register to Event&quot; to allocate stalls.
              </p>
              <Button
                variant="primary"
                size="sm"
                onClick={() => setActiveTab('EVENTS')}
                className="bg-purple-600 hover:bg-purple-700 text-white mt-2"
              >
                Browse Exhibitions to Register
              </Button>
            </div>
          ) : (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse min-w-[1320px]">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-slate-600 dark:text-slate-400 uppercase tracking-wider font-extrabold text-[11px]">
                      <th className="w-12 py-3.5 px-3 text-center whitespace-nowrap">S.No</th>
                      <th className="py-3.5 px-4 text-center whitespace-nowrap min-w-[170px]">Booking Ref & Date</th>
                      <th className="py-3.5 px-4 text-center min-w-[200px]">Exhibition Event</th>
                      <th className="py-3.5 px-4 text-center min-w-[180px]">Registered Company</th>
                      <th className="py-3.5 px-4 text-center min-w-[130px]">Allocated Stalls</th>
                      <th className="py-3.5 px-4 text-center min-w-[185px]">Status & Payment</th>
                      <th className="py-3.5 px-4 text-center whitespace-nowrap min-w-[130px]">Value & Balance</th>
                      <th className="py-3.5 px-4 text-center min-w-[130px]">Booked By</th>
                    {!isStaff && (
                      <th className="py-3.5 px-4 text-center whitespace-nowrap min-w-[110px]">Channel</th>
                    )}
                      <th className="py-3.5 px-4 text-center whitespace-nowrap min-w-[220px]">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-800 dark:text-slate-200">
                    {paginatedAdminBookings.map((b, idx) => (
                      <tr
                        key={b.id}
                        onClick={() => setInspectedBooking(b)}
                        className="hover:bg-purple-50/50 dark:hover:bg-purple-950/20 cursor-pointer transition-colors"
                      >
                        <td className="w-12 py-3.5 px-3 text-center font-mono font-bold text-slate-400">
                          {(bookingPage - 1) * BOOKING_PAGE_SIZE + idx + 1}
                        </td>
                        <td className="py-3.5 px-4 text-center whitespace-nowrap min-w-[170px]">
                          <span className="font-mono font-bold text-purple-700 dark:text-purple-300 block">
                            {b.bookingReference}
                          </span>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 inline-flex items-center justify-center gap-1.5 mt-0.5 font-medium whitespace-nowrap">
                            <Calendar className="w-3 h-3 text-slate-400 shrink-0" />
                            <span>
                              {new Date(b.createdAt).toLocaleDateString('en-GB', {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                              })}
                            </span>
                            <span className="text-slate-300 dark:text-slate-600">•</span>
                            <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                            <span>
                              {new Date(b.createdAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </span>
                        </td>

                        <td className="py-3.5 px-4 min-w-[200px] text-center">
                          <span className="font-bold text-slate-900 dark:text-slate-100 block break-words">
                            {b.exhibition?.title}
                          </span>
                          <span className="font-mono text-[10px] text-indigo-600 dark:text-indigo-400 block mt-0.5">
                            {b.exhibition?.eventCode}-{b.exhibition?.edition} • {b.exhibition?.city}
                          </span>
                        </td>

                        <td className="py-3.5 px-4 min-w-[180px] text-center">
                          <span className="font-bold block text-slate-900 dark:text-slate-100">
                            {b.company?.name}
                          </span>
                        </td>

                        <td className="py-3.5 px-4 min-w-[130px] text-center">
                          <div className="flex flex-wrap gap-1 justify-center">
                            {b.stalls && b.stalls.length > 0 ? (
                              b.stalls.map((bs) => (
                                <span
                                  key={bs.id}
                                  className="font-mono font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-[11px]"
                                >
                                  {bs.stall?.stallNumber}
                                </span>
                              ))
                            ) : (
                              <span className="text-slate-400">N/A</span>
                            )}
                          </div>
                        </td>

                       <td className="py-3.5 px-4 align-middle min-w-[185px] text-center">
                        <div className="flex flex-col gap-1.5 items-center justify-center">
                          <BookingStatusBadge status={b.status} className="w-full max-w-[175px] text-center text-[10.5px]" />
                          <PaymentStatusBadge status={b.paymentStatus || 'UNPAID'} className="w-full max-w-[175px] text-center" />
                        </div>
                      </td>

                        <td className="py-3.5 px-4 text-center whitespace-nowrap min-w-[130px]">
                          <span className="font-mono font-black text-slate-900 dark:text-slate-100 text-xs block">
                            ₹{Number(b.grandTotal).toLocaleString()}
                          </span>
                          {Number(b.balanceAmount) > 0 ? (
                            <span className="text-[10px] text-amber-600 dark:text-amber-400 font-bold block mt-0.5">
                              Due: ₹{Number(b.balanceAmount).toLocaleString()}
                            </span>
                          ) : (
                            <span className="text-[10px] text-emerald-600 dark:text-emerald-400 block mt-0.5 font-medium">
                              Fully Paid
                            </span>
                          )}
                        </td>

                        <td className="py-3.5 px-4 min-w-[130px] text-center">
                          <span className="font-semibold text-xs text-purple-700 dark:text-purple-300 block">
                            {b.bookedByUser?.name || b.user?.name || 'System'}
                          </span>
                          <span className="font-mono text-[10px] text-slate-400 block mt-0.5">
                            {b.bookedByUser?.role || b.user?.role || '—'}
                            {(b.bookedByUser?.spcode || b.user?.spcode) && ` • ${b.bookedByUser?.spcode || b.user?.spcode}`}
                          </span>
                        </td>

                        {!isStaff && (
                         <td className="py-3.5 px-4 min-w-[110px] text-center whitespace-nowrap">
                              {(() => {
                                const badge = getSourceBadge(b.bookingSource);
                                return (
                                  <span className={`inline-flex items-center px-2 py-0.5 text-[10px] font-bold rounded-full border ${badge.cls}`}>
                                    {badge.label}
                                  </span>
                                );
                              })()}
                            </td>
                          )}

                        <td className="py-3.5 px-4 text-center min-w-[220px] whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5 justify-center flex-nowrap">
                            <button
                              type="button"
                              title="View Booking Dossier"
                              onClick={(e) => {
                                e.stopPropagation();
                                setInspectedBooking(b);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-purple-700 bg-purple-50 hover:bg-purple-100 dark:bg-purple-950 dark:hover:bg-purple-900 border border-purple-200 dark:border-purple-800 rounded-lg transition-colors shrink-0 whitespace-nowrap cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5 shrink-0" />
                              <span>View</span>
                            </button>

                           {Number(b.balanceAmount) > 0 &&
                            (b.status === 'PENDING_PAYMENT' || b.status === 'INITIATED') && (
                            <button
                              type="button"
                              title="Collect / Record Pending Balance"
                              onClick={(e) => {
                                e.stopPropagation();
                                setPayingBooking(b);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950 dark:hover:bg-emerald-900 border border-emerald-200 dark:border-emerald-800 rounded-lg transition-colors shrink-0 whitespace-nowrap cursor-pointer"
                            >
                              <CreditCard className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                              <span>Pay</span>
                            </button>
                          )}
                        {b.status !== 'CANCELLED' && b.status !== 'EXPIRED' && (
                          <button
                            type="button"
                            title="View, Download, or Send Stall Registration Contract Form"
                            onClick={async (e) => {
                              e.stopPropagation();
                              setContractBooking(b);
                              try {
                                const full = await bookingService.getBookingById(b.id);
                                if (full) setContractBooking((full as any).data || full);
                              } catch {
                                // Keep row booking
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 dark:bg-amber-950 dark:hover:bg-amber-900 border border-amber-200 dark:border-amber-800 rounded-lg transition-colors shrink-0 whitespace-nowrap cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                            <span>Contract</span>
                          </button>
                        )}
                        {Number(b.paidAmount || 0) > 0 &&
                          b.status !== 'CANCELLED' &&
                          b.status !== 'EXPIRED' && (() => {
                            const receiptTarget = getLatestBookingReceiptTarget(b);
                            if (!receiptTarget) return null;
                            const sp = (b.payments || []).filter((p: any) => p.status === 'SUCCESS');
                            const latestP = sp[sp.length - 1];
                            return (
                              <>
                                <button
                                  type="button"
                                  title="View latest Payment Bill / Receipt PDF"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setViewingReceipt(receiptTarget);
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-purple-700 bg-purple-50 hover:bg-purple-100 dark:bg-purple-950/60 dark:hover:bg-purple-900/60 border border-purple-200 dark:border-purple-800 rounded-lg transition-colors shrink-0 whitespace-nowrap cursor-pointer"
                                >
                                  <Eye className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400 shrink-0" />
                                  <span>View Bill</span>
                                </button>
                                <button
                                  type="button"
                                  title="Download Payment Bill / Receipt PDF"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    downloadReceiptPdf(
                                      latestP || receiptTarget.id,
                                      `Receipt-${receiptTarget.label || b.bookingReference}.pdf`
                                    );
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-lg transition-colors shrink-0 whitespace-nowrap cursor-pointer"
                                >
                                  <Download className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400 shrink-0" />
                                  <span>Bill</span>
                                </button>
                              </>
                            );
                          })()}
                        {Number(b.paidAmount || 0) > 0 &&
                          Number(b.balanceAmount ?? 0) <= 0 &&
                          b.status !== 'CANCELLED' &&
                          b.status !== 'EXPIRED' &&
                          (b.paymentStatus === 'PAID_FULL' || b.paymentStatus === 'PAID') && (
                            <button
                              type="button"
                              title="Download Official Tax Invoice PDF"
                              onClick={(e) => {
                                e.stopPropagation();
                                downloadInvoicePdf(b);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/60 dark:hover:bg-blue-900/60 border border-blue-200 dark:border-blue-800 rounded-lg transition-colors shrink-0 whitespace-nowrap cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                              <span>Invoice</span>
                            </button>
                        )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <TablePagination
                currentPage={bookingPage}
                totalItems={filteredAdminBookings.length}
                pageSize={BOOKING_PAGE_SIZE}
                onPageChange={setBookingPage}
                itemLabel="registrations"
              />
            </div>
          )}
        </div>
      )}

      {/* Admin Registration Modal */}
      {selectedExhibitionForReg && (
        <AdminRegisterExhibitorModal
          isOpen={!!selectedExhibitionForReg}
          onClose={() => setSelectedExhibitionForReg(null)}
          exhibition={selectedExhibitionForReg}
          onSuccess={handleRegistrationSuccess}
        />
      )}

      {/* Booking Dossier Modal */}
      <BookingDetailModal
        booking={inspectedBooking}
        isOpen={!!inspectedBooking}
        onClose={() => setInspectedBooking(null)}
        onRefresh={() => {
          fetchRegisteredBookings(registrarFilterRef.current, balanceOnlyFilterRef.current, deskScopeRef.current);
          fetchExhibitions();
        }}
      />

      {/* Admin Contract Form Modal */}
      {contractBooking && (
        <ContractFormModal
          isOpen={!!contractBooking}
          onClose={() => setContractBooking(null)}
          data={buildContractDataFromBooking(contractBooking)}
          bookingId={contractBooking.id}
          bookingReference={contractBooking.bookingReference}
          defaultRecipientEmail={contractBooking.contactEmail || contractBooking.company?.email || ''}
        />
      )}

      <InvoicePdfModal
        isOpen={!!viewingReceipt}
        onClose={() => setViewingReceipt(null)}
        targetIdOrReference={viewingReceipt?.id || null}
        invoiceNumber={viewingReceipt?.label}
        documentType="RECEIPT"
      />

      {/* Complete Payment Modal for Pending Balance */}
      {payingBooking && (
        <CompletePaymentModal
          booking={payingBooking}
          isOpen={!!payingBooking}
          onClose={() => setPayingBooking(null)}
          onSuccess={() => {
            setPayingBooking(null);
            fetchRegisteredBookings(registrarFilterRef.current, balanceOnlyFilterRef.current, deskScopeRef.current);
            setSuccessBanner(`Payment recorded successfully for booking #${payingBooking.bookingReference}`);
          }}
          isAdminMode={true}
        />
      )}
    </div>
  );
};
