import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { toast } from 'sonner';
import { userService } from '../../../services/users/userService';
import { exhibitionService } from '../../../services/exhibitions/exhibitionService';
import { AdminStaffUser, CreateUserPayload, UpdateUserPayload, Exhibition } from '../../../types';
import {
  PAGE_ACCESS_ITEMS,
  DEFAULT_ROLE_PAGE_ACCESS,
  getUserEffectivePageAccess,
  getAllowedPageAccessItems,
  sanitizeRolePageAccess,
} from '../../../config/pageAccess';
import { Button } from '../../../components/ui/Button';
import { BookingStatusBadge, PaymentStatusBadge } from '../../../components/ui/Badge';
import { Input } from '../../../components/ui/Input';
import { Modal } from '../../../components/ui/Modal';
import { TablePagination } from '../../../components/ui/TablePagination';
import { formatDisplayDate } from '../../../utils/date';
import { buildChangedUserUpdatePayload } from '../utils/userEditUtils';
import {
  Users,
  UserPlus,
  ShieldCheck,
  Search,
  KeyRound,
  CheckCircle2,
  XCircle,
  Pencil,
  Power,
  RefreshCw,
  Eye,
  EyeOff,
  Phone,
  Mail,
  Layers,
  TrendingUp,
  Building2,
  Calendar,
  Lock,
  Shield,
  Briefcase,
  AlertCircle,
  CheckSquare,
  Square,
  ExternalLink,
  X,
  Trash2,
  LayoutDashboard,
  CreditCard,
} from 'lucide-react';
import { useAuthStore } from '../../../stores/authStore';

const PAGE_ICON_CONFIG: Record<
  string,
  { icon: React.FC<{ className?: string }>; color: string; bg: string; border: string }
> = {
  dashboard: {
    icon: LayoutDashboard,
    color: 'text-blue-600 dark:text-blue-400',
    bg: 'bg-blue-50 dark:bg-blue-950/60',
    border: 'border-blue-200 dark:border-blue-800/80',
  },
  event_register: {
    icon: UserPlus,
    color: 'text-teal-600 dark:text-teal-400',
    bg: 'bg-teal-50 dark:bg-teal-950/60',
    border: 'border-teal-200 dark:border-teal-800/80',
  },
  events_floorplans: {
    icon: Layers,
    color: 'text-indigo-600 dark:text-indigo-400',
    bg: 'bg-indigo-50 dark:bg-indigo-950/60',
    border: 'border-indigo-200 dark:border-indigo-800/80',
  },
  companies: {
    icon: Building2,
    color: 'text-purple-600 dark:text-purple-400',
    bg: 'bg-purple-50 dark:bg-purple-950/60',
    border: 'border-purple-200 dark:border-purple-800/80',
  },
  bookings: {
    icon: Calendar,
    color: 'text-emerald-600 dark:text-emerald-400',
    bg: 'bg-emerald-50 dark:bg-emerald-950/60',
    border: 'border-emerald-200 dark:border-emerald-800/80',
  },
  payments: {
    icon: CreditCard,
    color: 'text-amber-600 dark:text-amber-400',
    bg: 'bg-amber-50 dark:bg-amber-950/60',
    border: 'border-amber-200 dark:border-amber-800/80',
  },
  reports: {
    icon: TrendingUp,
    color: 'text-rose-600 dark:text-rose-400',
    bg: 'bg-rose-50 dark:bg-rose-950/60',
    border: 'border-rose-200 dark:border-rose-800/80',
  },
  governance: {
    icon: ShieldCheck,
    color: 'text-violet-600 dark:text-violet-400',
    bg: 'bg-violet-50 dark:bg-violet-950/60',
    border: 'border-violet-200 dark:border-violet-800/80',
  },
};

export const SuperAdminUsersPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const eventParam = searchParams.get('exhibitionId') || 'ALL';

  const [users, setUsers] = useState<AdminStaffUser[]>([]);
  const [totalUsers, setTotalUsers] = useState(0);
  const [roleCounts, setRoleCounts] = useState<{
    ALL: number;
    SUPERADMIN: number;
    ADMIN: number;
    STAFF: number;
    CLIENT: number;
  }>({
    ALL: 0,
    SUPERADMIN: 0,
    ADMIN: 0,
    STAFF: 0,
    CLIENT: 0,
  });
  const [publishedEvents, setPublishedEvents] = useState<Exhibition[]>([]);
  const [_loadingEvents, setLoadingEvents] = useState(false);
  const [loading, setLoading] = useState(true);

  // Filters
  const [activeTab, setActiveTab] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [selectedEventId, setSelectedEventId] = useState<string>(eventParam);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Modals state
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [createUserRole, setCreateUserRole] = useState<'SUPERADMIN' | 'ADMIN' | 'STAFF'>('ADMIN');
  const [createUserPages, setCreateUserPages] = useState<string[]>(DEFAULT_ROLE_PAGE_ACCESS.ADMIN);
  const [editUser, setEditUser] = useState<AdminStaffUser | null>(null);
  const [editUserRole, setEditUserRole] = useState<'SUPERADMIN' | 'ADMIN' | 'STAFF' | 'CLIENT'>('ADMIN');
  const [editUserPages, setEditUserPages] = useState<string[]>([]);
  const [statusTargetUser, setStatusTargetUser] = useState<AdminStaffUser | null>(null);
  const { user: currentUser } = useAuthStore();
  const isSuperAdmin = currentUser?.role === 'SUPERADMIN';
  const allowedCreateRoles = isSuperAdmin ? (['ADMIN', 'STAFF', 'SUPERADMIN'] as const) : (['ADMIN', 'STAFF'] as const);
  const allowedEditRoles = isSuperAdmin ? (['SUPERADMIN', 'ADMIN', 'STAFF'] as const) : (['ADMIN', 'STAFF'] as const);
  const [deleteTargetUser, setDeleteTargetUser] = useState<AdminStaffUser | null>(null);
  const [resetTargetUser, setResetTargetUser] = useState<AdminStaffUser | null>(null);
  const [sendNotificationEmail, setSendNotificationEmail] = useState<boolean>(true);

  // Complete User Details State
  const [viewDetailsUserId, setViewDetailsUserId] = useState<string | null>(null);
  const [viewDetailsUser, setViewDetailsUser] = useState<AdminStaffUser | null>(null);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const [detailsSection, setDetailsSection] = useState<'profile' | 'access' | 'organization' | 'events' | 'activity'>('profile');

  // Form states
  const [createForm, setCreateForm] = useState<CreateUserPayload>({
    name: '',
    email: '',
    username: '',
    password: '',
    phone: '',
    spcode: '',
    role: 'ADMIN',
  });

  const [editForm, setEditForm] = useState<UpdateUserPayload>({
    name: '',
    email: '',
    username: '',
    phone: '',
    spcode: '',
  });

  const [editPassword, setEditPassword] = useState('');
  const [changeEditPassword, setChangeEditPassword] = useState(false);
  const [showEditPassword, setShowEditPassword] = useState(false);
  const [editSendNotificationEmail, setEditSendNotificationEmail] = useState(true);

  const [newPassword, setNewPassword] = useState('');
  const [resetUsername, setResetUsername] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [showCreatePassword, setShowCreatePassword] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);

  const [allExistingUsers, setAllExistingUsers] = useState<Array<{ id?: string; username?: string | null; email?: string | null }>>([]);

  const loadExistingUsersForValidation = useCallback(async () => {
    try {
      const res = await userService.getUsers({});
      const list = Array.isArray(res) ? res : res?.data || [];
      if (list && list.length > 0) {
        setAllExistingUsers(list.map((u: any) => ({ id: u.id, username: u.username, email: u.email })));
      }
    } catch {
      // ignore, fall back to current users state
    }
  }, []);

  // Dedicated in-modal error states so error messages appear directly inside the modal popup
  const [createModalError, setCreateModalError] = useState<string | null>(null);
  const [createFieldErrors, setCreateFieldErrors] = useState<{
    name?: string;
    email?: string;
    username?: string;
    password?: string;
    phone?: string;
    spcode?: string;
    pageAccess?: string;
  }>({});
  const [editModalError, setEditModalError] = useState<string | null>(null);
  const [editFieldErrors, setEditFieldErrors] = useState<{
    name?: string;
    email?: string;
    username?: string;
    phone?: string;
    spcode?: string;
    pageAccess?: string;
    password?: string;
  }>({});
  const [resetModalError, setResetModalError] = useState<string | null>(null);

  // Ref to protect against asynchronous race conditions
  const usersReqIdRef = useRef(0);

  const fetchEvents = useCallback(async () => {
    try {
      setLoadingEvents(true);
      const expos = await exhibitionService.getExhibitions('PUBLISHED');
      setPublishedEvents(expos || []);
    } catch (err) {
      console.error('Failed to load published events:', err);
    } finally {
      setLoadingEvents(false);
    }
  }, []);

  const fetchUsers = useCallback(async (eventId: string, status: string, search: string, role: string, page: number, limit = pageSize) => {
    const reqId = ++usersReqIdRef.current;
    try {
      setLoading(true);
      const res = await userService.getUsers({
        exhibitionId: eventId === 'ALL' ? undefined : eventId,
        status: status === 'ALL' ? undefined : status,
        search: search.trim() ? search.trim() : undefined,
        role: role === 'ALL' ? undefined : role,
        page,
        limit,
      });
      if (reqId === usersReqIdRef.current) {
        setUsers(res?.data || []);
        setTotalUsers(res?.meta?.total || 0);
        if (res?.meta?.roleCounts) {
          setRoleCounts(res.meta.roleCounts);
        }
      }
    } catch (err: any) {
      if (reqId === usersReqIdRef.current) {
        console.error('Failed to load users directory:', err);
        setUsers([]);
        setTotalUsers(0);
        toast.error(err?.response?.data?.message || err?.message || 'Failed to load user directory.');
      }
    } finally {
      if (reqId === usersReqIdRef.current) {
        setLoading(false);
      }
    }
  }, [pageSize]);

  useEffect(() => {
    fetchEvents();
    loadExistingUsersForValidation();
  }, [fetchEvents, loadExistingUsersForValidation]);

  useEffect(() => {
    fetchUsers(selectedEventId, statusFilter, searchQuery, activeTab, currentPage, pageSize);
  }, [selectedEventId, statusFilter, searchQuery, activeTab, currentPage, pageSize, fetchUsers]);

  useEffect(() => {
    setCurrentPage(1);
  }, [selectedEventId, statusFilter, searchQuery, activeTab]);

  // Synchronize URL search params
  const handleEventFilterChange = (eventId: string) => {
    setSelectedEventId(eventId);
    setCurrentPage(1);
    const nextParams = new URLSearchParams(searchParams);
    if (eventId === 'ALL') {
      nextParams.delete('exhibitionId');
    } else {
      nextParams.set('exhibitionId', eventId);
    }
    setSearchParams(nextParams);
  };

  const handleOpenDetails = async (userId: string) => {
    setViewDetailsUserId(userId);
    setViewDetailsUser(null);
    setDetailsError(null);
    setDetailsSection('profile');
    setLoadingDetails(true);

    try {
      const fullUserData = await userService.getUserById(userId);
      setViewDetailsUser(fullUserData);
    } catch (err: any) {
      console.error('Failed to fetch detailed user record:', err);
      setDetailsError(err?.response?.data?.message || err?.message || 'Could not load complete user record.');
    } finally {
      setLoadingDetails(false);
    }
  };

  const handleCloseDetails = () => {
    setViewDetailsUserId(null);
    setViewDetailsUser(null);
    setDetailsError(null);
  };

  const handleOpenCreate = (initialRole: 'SUPERADMIN' | 'ADMIN' | 'STAFF' = 'ADMIN') => {
    loadExistingUsersForValidation();
    const safeRole = !isSuperAdmin && initialRole === 'SUPERADMIN' ? 'ADMIN' : initialRole;
    setCreateUserRole(safeRole);
    setCreateUserPages(sanitizeRolePageAccess(safeRole, [...(DEFAULT_ROLE_PAGE_ACCESS[safeRole] || [])]));
    setCreateForm({
      name: '',
      email: '',
      username: '',
      password: '',
      phone: '',
      spcode: '',
      role: safeRole,
    });
    setCreateModalError(null);
    setCreateFieldErrors({});
    setShowCreatePassword(false);
    setCreateModalOpen(true);
  };

  const handleCreateRoleChange = (newRole: 'SUPERADMIN' | 'ADMIN' | 'STAFF') => {
    setCreateUserRole(newRole);
    setCreateUserPages(sanitizeRolePageAccess(newRole, [...(DEFAULT_ROLE_PAGE_ACCESS[newRole] || [])]));
    if (createFieldErrors.pageAccess) {
      setCreateFieldErrors((prev) => ({ ...prev, pageAccess: undefined }));
    }
  };

  const handleToggleCreatePage = (pageId: string) => {
    setCreateUserPages((prev) => {
      const next = prev.includes(pageId) ? prev.filter((p) => p !== pageId) : [...prev, pageId];
      if (next.length > 0 && createFieldErrors.pageAccess) {
        setCreateFieldErrors((e) => ({ ...e, pageAccess: undefined }));
      }
      return next;
    });
  };

  const validateCreateField = (field: string, value: string): string | undefined => {
    const trimmed = value?.trim() || '';
    switch (field) {
      case 'name':
        if (!trimmed) return 'Full name is required';
        if (trimmed.length < 2) return 'Full name must be at least 2 characters';
        if (!/^[a-zA-Z\s.'-]+$/.test(trimmed)) return 'Name can only contain letters, spaces, and hyphens';
        return undefined;
      case 'email': {
        if (!trimmed) return 'Corporate email address is required';
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(trimmed)) return 'Please enter a valid corporate email address';
        const isTaken = (allExistingUsers.length > 0 ? allExistingUsers : users).some(
          (u) => u.email && u.email.toLowerCase() === trimmed.toLowerCase()
        );
        if (isTaken) return 'An account with this email address already exists';
        return undefined;
      }
      case 'username': {
        if (!trimmed) return 'Portal username is required';
        if (trimmed.length < 3) return 'Username must be at least 3 characters';
        if (!/^[a-zA-Z0-9_.-]+$/.test(trimmed)) return 'Username can only contain letters, numbers, underscores, and hyphens';
        const isTaken = (allExistingUsers.length > 0 ? allExistingUsers : users).some(
          (u) => u.username && u.username.toLowerCase() === trimmed.toLowerCase()
        );
        if (isTaken) return 'This username is already taken by an existing user';
        return undefined;
      }
      case 'phone': {
        const digits = value?.replace(/\D/g, '') || '';
        if (!digits) return 'Phone number is required';
        if (digits.length !== 10) return 'Phone number must be exactly 10 digits';
        return undefined;
      }
      case 'spcode':
        if (!trimmed) return 'SP Code is required';
        if (trimmed.length < 2) return 'SP Code must be at least 2 characters';
        if (!/^[A-Z0-9_-]+$/i.test(trimmed)) return 'SP Code can only contain letters, numbers, and hyphens';
        return undefined;
      case 'password':
        if (!value) return 'Initial password is required';
        if (value.length < 8) return 'Password must be at least 8 characters long';
        return undefined;
      default:
        return undefined;
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateModalError(null);
    const errors: {
      name?: string;
      email?: string;
      username?: string;
      password?: string;
      phone?: string;
      spcode?: string;
      pageAccess?: string;
    } = {};

    const trimmedName = createForm.name?.trim() || '';
    const trimmedEmail = createForm.email?.trim() || '';
    const trimmedUsername = createForm.username?.trim() || '';
    const password = createForm.password || '';
    const trimmedPhone = createForm.phone?.trim() || '';
    const trimmedSpcode = createForm.spcode?.trim().toUpperCase() || '';

    const nameErr = validateCreateField('name', trimmedName);
    if (nameErr) errors.name = nameErr;

    const emailErr = validateCreateField('email', trimmedEmail);
    if (emailErr) errors.email = emailErr;

    const usernameErr = validateCreateField('username', trimmedUsername);
    if (usernameErr) errors.username = usernameErr;

    const phoneErr = validateCreateField('phone', trimmedPhone);
    if (phoneErr) errors.phone = phoneErr;

    const spcodeErr = validateCreateField('spcode', trimmedSpcode);
    if (spcodeErr) errors.spcode = spcodeErr;

    const passwordErr = validateCreateField('password', password);
    if (passwordErr) errors.password = passwordErr;

    if (createUserPages.length === 0) {
      errors.pageAccess = 'At least one page access permission must be granted';
    }

    if (Object.keys(errors).length > 0) {
      const missingLabels: string[] = [];
      if (errors.name) missingLabels.push('Full Name');
      if (errors.email) missingLabels.push('Corporate Email');
      if (errors.username) missingLabels.push('Portal Username');
      if (errors.phone) missingLabels.push('Phone Number');
      if (errors.spcode) missingLabels.push('SP Code');
      if (errors.password) missingLabels.push('Initial Password');
      if (errors.pageAccess) missingLabels.push('Page Access Rights');

      setCreateFieldErrors(errors);
      setCreateModalError(`Please correct the required fields: ${missingLabels.join(', ')}.`);
      return;
    }

    try {
      setActionLoading(true);
      await userService.createUser({
        ...createForm,
        name: trimmedName,
        email: trimmedEmail,
        username: trimmedUsername,
        password,
        phone: trimmedPhone,
        spcode: trimmedSpcode,
        role: createUserRole,
        pageAccess: sanitizeRolePageAccess(createUserRole, createUserPages),
      });
      toast.success(
        `${createUserRole === 'SUPERADMIN' ? 'Super Admin' : createUserRole === 'ADMIN' ? 'Admin' : 'Staff'} user account created successfully with custom page access!`
      );
      setCreateModalOpen(false);
      setCreateModalError(null);
      setCreateFieldErrors({});
      await fetchUsers(selectedEventId, statusFilter, searchQuery, activeTab, currentPage);
      loadExistingUsersForValidation();
    } catch (err: any) {
      const errMsg = err?.response?.data?.message || err?.message || 'Failed to create user. Please check credentials.';
      setCreateModalError(errMsg);
      const lower = errMsg.toLowerCase();
      if (lower.includes('email')) {
        setCreateFieldErrors((prev) => ({ ...prev, email: errMsg }));
      } else if (lower.includes('username')) {
        setCreateFieldErrors((prev) => ({ ...prev, username: errMsg }));
      } else if (lower.includes('sp code')) {
        setCreateFieldErrors((prev) => ({ ...prev, spcode: errMsg }));
      }
    } finally {
      setActionLoading(false);
    }
  };

  const handleOpenEdit = (user: AdminStaffUser) => {
    if (!isSuperAdmin && user.role === 'SUPERADMIN') {
      toast.error('Only Super Administrators can edit Super Admin accounts.');
      return;
    }
    setEditUser(user);
    const userRole: 'SUPERADMIN' | 'ADMIN' | 'STAFF' | 'CLIENT' =
      user.role === 'SUPERADMIN' || user.role === 'ADMIN' || user.role === 'STAFF' || user.role === 'CLIENT'
        ? user.role
        : 'ADMIN';
    setEditUserRole(userRole);
    setEditUserPages(sanitizeRolePageAccess(userRole, getUserEffectivePageAccess(user)));
    setEditForm({
      name: user.name || '',
      email: user.email || '',
      username: user.username || '',
      phone: user.phone || '',
      spcode: user.spcode || '',
    });
    setEditPassword('');
    setChangeEditPassword(false);
    setShowEditPassword(false);
    setEditSendNotificationEmail(true);
    setEditModalError(null);
    setEditFieldErrors({});
  };

  const handleOpenReset = (user: AdminStaffUser) => {
    if (!isSuperAdmin && user.role === 'SUPERADMIN') {
      toast.error('Only Super Administrators can reset Super Admin passwords.');
      return;
    }
    setResetTargetUser(user);
    setNewPassword('');
    setResetUsername(user.username || '');
    setShowResetPassword(false);
    setSendNotificationEmail(true);
    setResetModalError(null);
  };

  const handleOpenStatusModal = (user: AdminStaffUser) => {
    if (!isSuperAdmin && user.role === 'SUPERADMIN') {
      toast.error('Only Super Administrators can alter Super Admin account status.');
      return;
    }
    setStatusTargetUser(user);
  };

  const handleOpenDeleteModal = (user: AdminStaffUser) => {
    if (!isSuperAdmin && user.role === 'SUPERADMIN') {
      toast.error('Only Super Administrators can delete Super Admin accounts.');
      return;
    }
    setDeleteTargetUser(user);
  };

  const generateRandomPassword = () => {
    const chars = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%';
    let pwd = 'Buoy@';
    for (let i = 0; i < 6; i++) {
      pwd += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setNewPassword(pwd);
    setShowResetPassword(true);
  };

  const handleEditRoleChange = (newRole: 'SUPERADMIN' | 'ADMIN' | 'STAFF') => {
    setEditUserRole(newRole);
    setEditUserPages(sanitizeRolePageAccess(newRole, [...(DEFAULT_ROLE_PAGE_ACCESS[newRole] || ['dashboard'])]));
    if (editFieldErrors.pageAccess) {
      setEditFieldErrors((prev) => ({ ...prev, pageAccess: undefined }));
    }
  };

  const handleToggleEditPage = (pageId: string) => {
    setEditUserPages((prev) => {
      const next = prev.includes(pageId) ? prev.filter((p) => p !== pageId) : [...prev, pageId];
      if (next.length > 0 && editFieldErrors.pageAccess) {
        setEditFieldErrors((e) => ({ ...e, pageAccess: undefined }));
      }
      return next;
    });
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editUser) return;
    setEditModalError(null);

    const isClient = editUserRole === 'CLIENT';
    const trimmedName = editForm.name?.trim() || '';
    const trimmedEmail = editForm.email?.trim() || '';
    const trimmedUsername = editForm.username?.trim() || '';
    const trimmedPhone = editForm.phone?.trim() || '';
    const trimmedSpcode = editForm.spcode?.trim().toUpperCase() || '';
    const trimmedPassword = editPassword.trim();

    const errors: {
      name?: string;
      email?: string;
      username?: string;
      phone?: string;
      spcode?: string;
      pageAccess?: string;
      password?: string;
    } = {};

    if (!trimmedName || trimmedName.length < 2) {
      errors.name = 'Full name is required (minimum 2 characters)';
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!trimmedEmail) {
      errors.email = 'Email address is required';
    } else if (!emailRegex.test(trimmedEmail)) {
      errors.email = 'Please enter a valid email address';
    }

    if (!trimmedUsername) {
      errors.username = 'Portal username is required';
    } else if (trimmedUsername.length < 3) {
      errors.username = 'Portal username must be at least 3 characters';
    } else if (!/^[a-zA-Z0-9_.-]+$/.test(trimmedUsername)) {
      errors.username = 'Username can only contain letters, numbers, underscores, and hyphens';
    }

    if (!trimmedPhone) {
      errors.phone = 'Phone number is required';
    } else if (trimmedPhone.replace(/\D/g, '').length !== 10) {
      errors.phone = 'Phone number must be exactly 10 digits';
    }

    const isUsernameTaken = (allExistingUsers.length > 0 ? allExistingUsers : users).some(
      (u: any) => u.id !== editUser.id && u.username && u.username.toLowerCase() === trimmedUsername.toLowerCase()
    );
    if (isUsernameTaken) {
      errors.username = 'This username is already taken by another user';
    }

    const isEmailTaken = (allExistingUsers.length > 0 ? allExistingUsers : users).some(
      (u: any) => u.id !== editUser.id && u.email && u.email.toLowerCase() === trimmedEmail.toLowerCase()
    );
    if (isEmailTaken) {
      errors.email = 'An account with this email address already exists';
    }

    if (!isClient) {
      if (!trimmedSpcode) {
        errors.spcode = 'SP Code is required';
      } else if (trimmedSpcode.length < 2) {
        errors.spcode = 'SP Code must be at least 2 characters long';
      }

      if (editUserPages.length === 0) {
        errors.pageAccess = 'At least one page access permission must be granted';
      }
    }

    if (changeEditPassword && trimmedPassword && trimmedPassword.length < 8) {
      errors.password = 'Password must be at least 8 characters long';
    }

    if (Object.keys(errors).length > 0) {
      const missingLabels: string[] = [];
      if (errors.name) missingLabels.push('Full Name');
      if (errors.email) missingLabels.push('Email Address');
      if (errors.username) missingLabels.push('Portal Username');
      if (errors.phone) missingLabels.push('Phone Number');
      if (!isClient && errors.spcode) missingLabels.push('SP Code');
      if (!isClient && errors.pageAccess) missingLabels.push('Page Access Rights');
      if (errors.password) missingLabels.push('New Password');

      setEditFieldErrors(errors);
      setEditModalError(`Please correct the required fields: ${missingLabels.join(', ')}.`);
      return;
    }

    try {
      const payload = buildChangedUserUpdatePayload(editUser, {
        name: trimmedName,
        email: trimmedEmail,
        username: trimmedUsername,
        phone: trimmedPhone,
        spcode: trimmedSpcode,
        role: editUserRole,
        pageAccess: editUserPages,
        password: changeEditPassword ? trimmedPassword : '',
        sendNotificationEmail: editSendNotificationEmail,
      });

      if (Object.keys(payload).length === 0) {
        setEditUser(null);
        setEditModalError(null);
        setEditFieldErrors({});
        setEditPassword('');
        setChangeEditPassword(false);
        toast.info(`No changes made to "${editUser.name}".`);
        return;
      }

      setActionLoading(true);
      const updatedUser = await userService.updateUser(editUser.id, payload);
      toast.success(
        `User "${updatedUser?.name || trimmedName}" updated successfully!${payload.password ? ' New password has been applied.' : ''}`
      );
      setEditUser(null);
      setEditModalError(null);
      setEditFieldErrors({});
      setEditPassword('');
      setChangeEditPassword(false);

      // Immediately reflect edited user details in the local table list
      setUsers((prev) =>
        prev.map((u) =>
          u.id === editUser.id
            ? {
                ...u,
                name: updatedUser?.name ?? trimmedName,
                email: updatedUser?.email ?? trimmedEmail,
                username: updatedUser?.username ?? trimmedUsername,
                phone: updatedUser?.phone ?? trimmedPhone,
                role: (updatedUser?.role as any) ?? editUserRole,
                spcode: updatedUser?.spcode ?? u.spcode,
                pageAccess: updatedUser?.pageAccess ?? u.pageAccess,
                company: updatedUser?.company || u.company,
              }
            : u
        )
      );

      // If details drawer is open for this user, refresh it immediately
      if (viewDetailsUserId === editUser.id) {
        handleOpenDetails(editUser.id);
      }

      setActionLoading(false);
      fetchUsers(selectedEventId, statusFilter, searchQuery, activeTab, currentPage, pageSize).catch((err) =>
        console.warn('Background user fetch failed:', err)
      );
      loadExistingUsersForValidation();
    } catch (err: any) {
      const errMsg = err?.response?.data?.message || err?.message || 'Failed to update user.';
      setEditModalError(errMsg);
      const lower = errMsg.toLowerCase();
      if (lower.includes('email')) {
        setEditFieldErrors((prev) => ({ ...prev, email: errMsg }));
      } else if (lower.includes('username')) {
        setEditFieldErrors((prev) => ({ ...prev, username: errMsg }));
      } else if (lower.includes('sp code')) {
        setEditFieldErrors((prev) => ({ ...prev, spcode: errMsg }));
      } else if (lower.includes('password')) {
        setEditFieldErrors((prev) => ({ ...prev, password: errMsg }));
      }
    } finally {
      setActionLoading(false);
    }
  };

  const handleToggleStatusConfirm = async () => {
    if (!statusTargetUser) return;
    try {
      setActionLoading(true);
      const newStatus = !statusTargetUser.isActive;
      await userService.toggleStatus(statusTargetUser.id, newStatus);
      toast.success(`User "${statusTargetUser.name}" has been ${newStatus ? 'activated' : 'deactivated'}.`);
      setStatusTargetUser(null);
      await fetchUsers(selectedEventId, statusFilter, searchQuery, activeTab, currentPage);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Failed to update user status.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteUserConfirm = async () => {
    if (!deleteTargetUser) return;
    try {
      setActionLoading(true);
      await userService.deleteUser(deleteTargetUser.id);
      toast.success(`User account "${deleteTargetUser.name}" (${deleteTargetUser.email}) has been permanently deleted.`);
      setDeleteTargetUser(null);
      await fetchUsers(selectedEventId, statusFilter, searchQuery, activeTab, currentPage);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Failed to delete user account.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTargetUser || !newPassword) return;
    setResetModalError(null);

    if (newPassword.length < 8) {
      setResetModalError('Password must be at least 8 characters long.');
      return;
    }

    try {
      setActionLoading(true);
      const usernameArg = resetUsername.trim() !== (resetTargetUser.username || '') ? resetUsername.trim() : undefined;
      const res = await userService.resetPassword(resetTargetUser.id, newPassword, sendNotificationEmail, usernameArg);
      toast.success(res.message || 'Password reset successfully.');
      setResetTargetUser(null);
      setResetModalError(null);
      setNewPassword('');
      setResetUsername('');
      setShowResetPassword(false);
      setSendNotificationEmail(true);
      setActionLoading(false);
      fetchUsers(selectedEventId, statusFilter, searchQuery, activeTab, currentPage).catch((err) =>
        console.warn('Background user fetch failed:', err)
      );
    } catch (err: any) {
      const errMsg = err?.response?.data?.message || err?.message || 'Failed to reset password.';
      setResetModalError(errMsg);
    } finally {
      setActionLoading(false);
    }
  };

  // Role counts from server-side database groupBy
  const superAdminsCount = roleCounts.SUPERADMIN;
  const adminsCount = roleCounts.ADMIN;
  const staffCount = roleCounts.STAFF;
  const clientsCount = roleCounts.CLIENT;
  const allRolesCount = roleCounts.ALL;

  const getRoleBadge = (role: string) => {
    switch (role) {
      case 'SUPERADMIN':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
            <Shield className="w-3 h-3 text-amber-500" />
            Super Admin
          </span>
        );
      case 'ADMIN':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-300 dark:border-purple-800">
            <ShieldCheck className="w-3 h-3 text-purple-500" />
            Admin
          </span>
        );
      case 'STAFF':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
            <Users className="w-3 h-3 text-emerald-500" />
            Staff
          </span>
        );
      case 'CLIENT':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-300 dark:border-blue-800">
            <Building2 className="w-3 h-3 text-blue-500" />
            Client
          </span>
        );
      default:
        return (
          <span className="inline-block px-2 py-0.5 rounded text-[10px] font-black uppercase bg-slate-100 text-slate-700 border border-slate-300">
            {role}
          </span>
        );
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. Header Bar */}
      <div className="border-b border-slate-200 dark:border-slate-800 pb-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-1.5 rounded-lg bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700">
              <Users className="w-5 h-5" />
            </span>
            <h1 className="text-2xl font-black text-slate-900 dark:text-slate-100 tracking-tight">
              User & Team Governance
            </h1>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-medium">
            Administrative user directory, role governance, account activation, staff SP allocations, and audit details.
          </p>
        </div>

        {/* Single Add User Button */}
        <div className="flex items-center gap-2 flex-wrap">
          <Button
            variant="primary"
            size="sm"
            leftIcon={<UserPlus className="w-4 h-4" />}
            onClick={() => handleOpenCreate('ADMIN')}
            className="bg-[#09539b] hover:bg-[#07427d] text-white shadow-sm font-bold px-4 py-2"
          >
            Add User
          </Button>
        </div>
      </div>

      {/* 2. Filters & Governance Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-2xs space-y-4">
        {selectedEventId !== 'ALL' && (
          <div className="flex items-center justify-between gap-2 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 px-3.5 py-2 rounded-xl text-xs text-blue-800 dark:text-blue-300">
            <div className="flex items-center gap-2">
              <Calendar className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
              <span>
                Filtered by Event Scope:{' '}
                <strong>
                  {publishedEvents.find((e) => e.id === selectedEventId)?.title || selectedEventId}
                </strong>{' '}
                <span className="text-[11px] text-blue-600 dark:text-blue-400 font-normal">
                  (Showing only accounts linked to this event)
                </span>
              </span>
            </div>
            <button
              onClick={() => handleEventFilterChange('ALL')}
              className="text-xs font-bold text-blue-700 dark:text-blue-300 hover:text-blue-900 flex items-center gap-1 hover:underline cursor-pointer"
            >
              <X className="w-3.5 h-3.5" /> Clear Event Scope
            </button>
          </div>
        )}

        {/* Secondary Filter Controls: Role Tabs, Status Filter, Search Input */}
        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
          {/* Role Filter Tabs */}
          <div className="flex flex-wrap items-center gap-1 bg-slate-100 dark:bg-slate-800/60 p-1 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold">
            <button
              onClick={() => {
                setActiveTab('ALL');
                setCurrentPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg transition-all ${
                activeTab === 'ALL'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              All Roles ({allRolesCount})
            </button>
            <button
              onClick={() => {
                setActiveTab('SUPERADMIN');
                setCurrentPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1 ${
                activeTab === 'SUPERADMIN'
                  ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 shadow-2xs'
                  : 'text-slate-500 hover:text-amber-600 dark:hover:text-amber-300'
              }`}
            >
              <Shield className="w-3 h-3" />
              Super Admins ({superAdminsCount})
            </button>
            <button
              onClick={() => {
                setActiveTab('ADMIN');
                setCurrentPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1 ${
                activeTab === 'ADMIN'
                  ? 'bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 shadow-2xs'
                  : 'text-slate-500 hover:text-purple-600 dark:hover:text-purple-300'
              }`}
            >
              <ShieldCheck className="w-3 h-3" />
              Admins ({adminsCount})
            </button>
            <button
              onClick={() => {
                setActiveTab('STAFF');
                setCurrentPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1 ${
                activeTab === 'STAFF'
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 shadow-2xs'
                  : 'text-slate-500 hover:text-emerald-600 dark:hover:text-emerald-300'
              }`}
            >
              <Users className="w-3 h-3" />
              Staff ({staffCount})
            </button>
            <button
              onClick={() => {
                setActiveTab('CLIENT');
                setCurrentPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1 ${
                activeTab === 'CLIENT'
                  ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 shadow-2xs'
                  : 'text-slate-500 hover:text-blue-600 dark:hover:text-blue-300'
              }`}
            >
              <Building2 className="w-3 h-3" />
              Clients ({clientsCount})
            </button>
          </div>

          {/* Search & Status Filter */}
          <div className="flex items-center gap-2 w-full lg:w-auto flex-wrap">
            <div className="relative flex-1 sm:w-96">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search name, email, @user, role, company..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full pl-9 pr-8 py-1.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-purple-500/40"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setCurrentPage(1);
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-0.5 rounded cursor-pointer"
                  title="Clear search"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            <select
              value={statusFilter}
              onChange={(e: any) => {
                setStatusFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 focus:outline-none cursor-pointer"
            >
              <option value="ALL">All Status</option>
              <option value="ACTIVE">Active Only</option>
              <option value="INACTIVE">Deactivated Only</option>
            </select>
          </div>
        </div>
      </div>

      {/* 3. User Directory Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xs overflow-hidden">
        {loading ? (
          <div className="py-20 text-center text-xs text-slate-500">
            <RefreshCw className="w-6 h-6 animate-spin mx-auto text-amber-500 mb-2" />
            Loading accounts directory...
          </div>
        ) : users.length === 0 ? (
          <div className="py-20 text-center">
            <Users className="w-8 h-8 text-slate-400 mx-auto mb-2" />
            <p className="text-sm font-bold text-slate-700 dark:text-slate-300">
              No {activeTab !== 'ALL' ? `${activeTab.toLowerCase()} ` : ''}accounts found
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {activeTab !== 'ALL'
                ? 'Try selecting "All Roles" or clearing your search filters.'
                : 'Try resetting search filters or event scope.'}
            </p>
            {activeTab !== 'ALL' && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setActiveTab('ALL');
                  setCurrentPage(1);
                }}
                className="mt-3 text-xs"
              >
                View All Roles
              </Button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-bold">
                <tr>
                  <th className="w-12 px-3 py-3.5 text-center">S.No</th>
                  <th className="px-5 py-3.5">User & Contact</th>
                  <th className="px-4 py-3.5">Role</th>
                  <th className="px-4 py-3.5">Account Status</th>
                  <th className="px-4 py-3.5">Company / Org</th>
                  <th className="px-4 py-3.5">Page Access & Scope</th>
                  <th className="px-4 py-3.5">Created Date</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {users.map((user, idx) => (
                  <tr key={user.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                    {/* S.No */}
                    <td className="w-12 px-3 py-3.5 text-center font-mono text-slate-400 font-bold">
                      {(currentPage - 1) * pageSize + idx + 1}
                    </td>

                    {/* 1. Name & Contact */}
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-8 h-8 rounded-full font-bold flex items-center justify-center text-xs shrink-0 ${
                            user.role === 'SUPERADMIN'
                              ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700'
                              : user.role === 'ADMIN'
                              ? 'bg-purple-100 dark:bg-purple-950/70 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800'
                              : user.role === 'STAFF'
                              ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                              : 'bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800'
                          }`}
                        >
                          {user.name.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <Link
                            to={`/workspace/users/${user.id}`}
                            className="font-bold text-slate-900 dark:text-slate-100 hover:text-purple-600 dark:hover:text-purple-400 hover:underline transition-colors block"
                            title="Open Staff & Admin Works Detail Page"
                          >
                            {user.name}
                          </Link>
                          <div className="flex items-center gap-2 flex-wrap mt-0.5">
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                              <Mail className="w-3 h-3 text-slate-400" />
                              {user.email}
                            </p>
                            {user.username && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-mono text-purple-600 dark:text-purple-400 font-semibold bg-purple-50 dark:bg-purple-950/60 px-1.5 py-0.5 rounded border border-purple-200 dark:border-purple-800">
                                @{user.username}
                              </span>
                            )}
                          </div>
                          {user.phone && (
                            <p className="text-[10px] text-slate-400 flex items-center gap-1">
                              <Phone className="w-2.5 h-2.5 text-slate-400" />
                              {user.phone}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* 2. Role */}
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      {getRoleBadge(user.role)}
                      {user.spcode && (
                        <span className="block font-mono text-[10px] font-bold text-slate-400 mt-1">
                          SP: {user.spcode}
                        </span>
                      )}
                    </td>

                    {/* 3. Account Status */}
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      {user.isActive ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                          <CheckCircle2 className="w-3 h-3" />
                          Active
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                          <XCircle className="w-3 h-3" />
                          Deactivated
                        </span>
                      )}
                    </td>

                    {/* 4. Company / Org */}
                    <td className="px-4 py-3.5">
                      {user.company ? (
                        <div>
                          <p className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1">
                            <Building2 className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                            {user.company.name}
                          </p>
                          <p className="text-[10px] font-mono text-slate-400">
                            {user.company.companyCode}
                          </p>
                        </div>
                      ) : user.role === 'SUPERADMIN' || user.role === 'ADMIN' || user.role === 'STAFF' ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                          <Briefcase className="w-3 h-3 text-slate-400" />
                          Buoyant Platform Team
                        </span>
                      ) : (
                        <span className="text-slate-400 italic text-[11px]">Independent</span>
                      )}
                    </td>

                    {/* 5. Page Access & Scope */}
                    <td className="px-4 py-3.5">
                      <div className="space-y-1">
                        {(() => {
                          const effectivePages = getUserEffectivePageAccess(user);
                          const isAllPages = effectivePages.length === PAGE_ACCESS_ITEMS.length;
                          const accessTitle = effectivePages
                            .map((id) => PAGE_ACCESS_ITEMS.find((p) => p.id === id)?.label || id)
                            .join(', ');

                          if (isAllPages) {
                            return (
                              <span
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800"
                                title={accessTitle}
                              >
                                <Shield className="w-3 h-3 text-amber-500" />
                                All 8 Pages {user.role === 'SUPERADMIN' ? '(Super Admin)' : ''}
                              </span>
                            );
                          }

                          return (
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold border ${
                                  user.role === 'SUPERADMIN'
                                    ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-200'
                                    : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300'
                                }`}
                                title={accessTitle}
                              >
                                <ShieldCheck className="w-3 h-3 text-blue-500" />
                                {effectivePages.length}/{PAGE_ACCESS_ITEMS.length} Pages
                              </span>
                              {effectivePages.includes('governance') && user.role !== 'SUPERADMIN' && (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-black bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/50 dark:text-rose-300">
                                  +Governance
                                </span>
                              )}
                            </div>
                          );
                        })()}
                        {user.eventAssociation ? (
                          <p className="text-[10px] text-slate-400 font-medium">
                            {user.eventAssociation}
                          </p>
                        ) : user._count?.createdExhibitions ? (
                          <p className="text-[10px] text-slate-400 font-medium">
                            {user._count.createdExhibitions} Event(s) Created
                          </p>
                        ) : null}
                      </div>
                    </td>

                    {/* 6. Created Date */}
                    <td className="px-4 py-3.5 text-[11px] text-slate-500 whitespace-nowrap">
                      {formatDisplayDate(user.createdAt)}
                    </td>

                    {/* 7. Actions */}
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5">
                        <Link
                          to={`/workspace/users/${user.id}`}
                          className="p-1.5 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 rounded-lg transition-colors inline-flex items-center"
                          title="View Staff & Admin Work Audit Profile (Dedicated Page)"
                          aria-label={`View details for ${user.name}`}
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </Link>

                        <button
                          onClick={() => handleOpenEdit(user)}
                          disabled={user.role === 'SUPERADMIN' && !isSuperAdmin}
                          className={`p-1.5 rounded-lg transition-colors ${
                            user.role === 'SUPERADMIN' && !isSuperAdmin
                              ? 'text-slate-300 dark:text-slate-600 cursor-not-allowed opacity-40'
                              : 'text-purple-600 dark:text-purple-400 hover:bg-purple-50 dark:hover:bg-purple-950/50'
                          }`}
                          title={
                            user.role === 'SUPERADMIN' && !isSuperAdmin
                              ? 'Only Super Administrators can edit Super Admin accounts'
                              : 'Edit User Details & Page Access'
                          }
                          aria-label={`Edit user ${user.name}`}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={() => handleOpenStatusModal(user)}
                          disabled={(user.role === 'SUPERADMIN' && !isSuperAdmin) || currentUser?.id === user.id}
                          className={`p-1.5 rounded-lg transition-colors ${
                            (user.role === 'SUPERADMIN' && !isSuperAdmin) || currentUser?.id === user.id
                              ? 'text-slate-300 dark:text-slate-600 cursor-not-allowed opacity-40'
                              : user.isActive
                              ? 'text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50'
                              : 'text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/50'
                          }`}
                          title={
                            user.role === 'SUPERADMIN' && !isSuperAdmin
                              ? 'Only Super Administrators can alter Super Admin account status'
                              : currentUser?.id === user.id
                              ? 'You cannot alter your own account status'
                              : user.isActive ? 'Deactivate Account' : 'Activate Account'
                          }
                          aria-label={`${user.isActive ? 'Deactivate' : 'Activate'} user ${user.name}`}
                        >
                          <Power className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={() => handleOpenReset(user)}
                          disabled={user.role === 'SUPERADMIN' && !isSuperAdmin}
                          className={`p-1.5 rounded-lg transition-colors ${
                            user.role === 'SUPERADMIN' && !isSuperAdmin
                              ? 'text-slate-300 dark:text-slate-600 cursor-not-allowed opacity-40'
                              : 'text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/50'
                          }`}
                          title={
                            user.role === 'SUPERADMIN' && !isSuperAdmin
                              ? 'Only Super Administrators can reset Super Admin passwords'
                              : 'Reset Password & Credentials'
                          }
                          aria-label={`Reset password for ${user.name}`}
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={() => handleOpenDeleteModal(user)}
                          disabled={
                            (user.role === 'SUPERADMIN' && !isSuperAdmin) ||
                            user.email?.toLowerCase() === 'superadmin@buoyantmedia.com' ||
                            currentUser?.id === user.id
                          }
                          className={`p-1.5 rounded-lg transition-colors ${
                            (user.role === 'SUPERADMIN' && !isSuperAdmin) ||
                            user.email?.toLowerCase() === 'superadmin@buoyantmedia.com' ||
                            currentUser?.id === user.id
                              ? 'text-slate-300 dark:text-slate-600 cursor-not-allowed opacity-40'
                              : 'text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50'
                          }`}
                          title={
                            user.role === 'SUPERADMIN' && !isSuperAdmin
                              ? 'Only Super Administrators can delete Super Admin accounts'
                              : user.email?.toLowerCase() === 'superadmin@buoyantmedia.com'
                              ? 'Root Super Administrator account cannot be deleted'
                              : currentUser?.id === user.id
                              ? 'You cannot delete your own account'
                              : `Delete user account for ${user.name}`
                          }
                          aria-label={`Delete user ${user.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Footer */}
        <TablePagination
          currentPage={currentPage}
          totalItems={totalUsers}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={(newSize) => {
            setPageSize(newSize);
            setCurrentPage(1);
          }}
          itemLabel={activeTab === 'ALL' ? 'users' : `${activeTab.toLowerCase()} accounts`}
        />
      </div>

      {/* 4. COMPLETE USER DETAILS MODAL */}
      <Modal
        isOpen={!!viewDetailsUserId}
        onClose={handleCloseDetails}
        title={viewDetailsUser ? `User Governance Detail: ${viewDetailsUser.name}` : 'Loading User Details...'}
      >
        {loadingDetails ? (
          <div className="py-16 text-center text-xs text-slate-500">
            <RefreshCw className="w-6 h-6 animate-spin mx-auto text-blue-600 mb-2" />
            Fetching authorized user profile and activity records...
          </div>
        ) : detailsError ? (
          <div className="p-4 bg-rose-50 text-rose-800 border border-rose-200 rounded-xl text-xs space-y-3">
            <div className="flex items-center gap-2 font-bold">
              <AlertCircle className="w-4 h-4 text-rose-600" />
              <span>Failed to load user details: {detailsError}</span>
            </div>
            <Button variant="outline" size="sm" onClick={() => handleOpenDetails(viewDetailsUserId!)}>
              Retry
            </Button>
          </div>
        ) : viewDetailsUser ? (
          <div className="space-y-4 text-xs max-h-[75vh] overflow-y-auto pr-1">
            {/* User Profile Header Banner */}
            <div className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div
                  className={`w-12 h-12 rounded-2xl font-black text-base flex items-center justify-center shrink-0 ${
                    viewDetailsUser.role === 'SUPERADMIN'
                      ? 'bg-amber-100 text-amber-800 border border-amber-300'
                      : viewDetailsUser.role === 'ADMIN'
                      ? 'bg-purple-100 text-purple-700 border border-purple-300'
                      : viewDetailsUser.role === 'STAFF'
                      ? 'bg-emerald-100 text-emerald-700 border border-emerald-300'
                      : 'bg-blue-100 text-blue-700 border border-blue-300'
                  }`}
                >
                  {viewDetailsUser.name.charAt(0).toUpperCase()}
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-black text-base text-slate-900 dark:text-slate-100">
                      {viewDetailsUser.name}
                    </h3>
                    {getRoleBadge(viewDetailsUser.role)}
                    {viewDetailsUser.isActive ? (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        Active Account
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                        Deactivated
                      </span>
                    )}
                  </div>
                  <p className="text-slate-500 dark:text-slate-400 text-xs mt-0.5 flex items-center gap-2">
                    <span>{viewDetailsUser.email}</span>
                    {viewDetailsUser.phone && <span>• {viewDetailsUser.phone}</span>}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {viewDetailsUser.spcode && (
                  <div className="px-3 py-1.5 bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 rounded-xl">
                    <p className="text-[9px] font-bold text-indigo-500 uppercase">Sales SP Code</p>
                    <p className="font-mono font-black text-sm text-indigo-700 dark:text-indigo-300">
                      {viewDetailsUser.spcode}
                    </p>
                  </div>
                )}
                <Link to={`/workspace/users/${viewDetailsUser.id}`}>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    rightIcon={<ExternalLink className="w-3.5 h-3.5" />}
                    className="bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs shadow-xs"
                  >
                    Open Dedicated Work Audit Page
                  </Button>
                </Link>
              </div>
            </div>

            {/* Navigation Tabs Inside Modal */}
            <div className="flex items-center gap-1 border-b border-slate-200 dark:border-slate-800 pb-2 overflow-x-auto text-xs font-bold">
              <button
                onClick={() => setDetailsSection('profile')}
                className={`px-3 py-1.5 rounded-lg transition-all ${
                  detailsSection === 'profile'
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                1. Profile
              </button>
              <button
                onClick={() => setDetailsSection('access')}
                className={`px-3 py-1.5 rounded-lg transition-all ${
                  detailsSection === 'access'
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                2. Access & Permissions
              </button>
              <button
                onClick={() => setDetailsSection('organization')}
                className={`px-3 py-1.5 rounded-lg transition-all ${
                  detailsSection === 'organization'
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                3. Organization
              </button>
              <button
                onClick={() => setDetailsSection('events')}
                className={`px-3 py-1.5 rounded-lg transition-all ${
                  detailsSection === 'events'
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                4. Event Assignments
              </button>
              <button
                onClick={() => setDetailsSection('activity')}
                className={`px-3 py-1.5 rounded-lg transition-all ${
                  detailsSection === 'activity'
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                5. Activity History
              </button>
            </div>

            {/* TAB 1: Profile */}
            {detailsSection === 'profile' && (
              <div className="space-y-3 p-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
                <h4 className="font-extrabold text-slate-900 dark:text-slate-100 text-xs">
                  User Profile Information
                </h4>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-[10px] font-bold uppercase text-slate-400 block">Full Name</span>
                    <span className="font-bold text-slate-800 dark:text-slate-200">{viewDetailsUser.name}</span>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold uppercase text-slate-400 block">Email Address</span>
                    <span className="font-mono text-slate-800 dark:text-slate-200">{viewDetailsUser.email}</span>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold uppercase text-slate-400 block">Phone</span>
                    <span className="text-slate-800 dark:text-slate-200">
                      {viewDetailsUser.phone || <em className="text-slate-400">Not provided</em>}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold uppercase text-slate-400 block">Account Status</span>
                    <span className={viewDetailsUser.isActive ? 'text-emerald-600 font-bold' : 'text-rose-600 font-bold'}>
                      {viewDetailsUser.isActive ? 'Active (Full Platform Login)' : 'Deactivated'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold uppercase text-slate-400 block">Created On</span>
                    <span className="text-slate-600 dark:text-slate-400">{formatDisplayDate(viewDetailsUser.createdAt)}</span>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold uppercase text-slate-400 block">Last Updated</span>
                    <span className="text-slate-600 dark:text-slate-400">{formatDisplayDate(viewDetailsUser.updatedAt)}</span>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: Access & Permissions */}
            {detailsSection === 'access' && (
              <div className="space-y-4 p-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
                <h4 className="font-extrabold text-slate-900 dark:text-slate-100 text-xs flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-purple-600" />
                  Authorization Level & Configured Page Access
                </h4>
                <div className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-xl space-y-1">
                  <p className="font-bold text-slate-800 dark:text-slate-200">
                    Role: {viewDetailsUser.role}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {viewDetailsUser.role === 'SUPERADMIN'
                      ? 'Highest platform level access. Can govern all accounts, manage exhibitions, create administrators, and view executive financial analytics.'
                      : viewDetailsUser.role === 'ADMIN'
                      ? 'Exhibition administrator. Can configure visual floor plans, pricing tiers, and audit reservations across assigned events.'
                      : viewDetailsUser.role === 'STAFF'
                      ? 'Operations staff. Can submit event proposals (Draft state), manage bookings, and coordinate registered exhibitors.'
                      : 'Client exhibitor. Can reserve floor plan stalls and manage organization bookings.'}
                  </p>
                </div>

                {/* Page Access Rights Matrix */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <h5 className="font-bold text-[11px] text-slate-700 dark:text-slate-300">
                      Platform Page Access Rights ({getUserEffectivePageAccess(viewDetailsUser).length} of {PAGE_ACCESS_ITEMS.length} Pages Granted)
                    </h5>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {PAGE_ACCESS_ITEMS.map((page) => {
                      const isGranted = getUserEffectivePageAccess(viewDetailsUser).includes(page.id);
                      return (
                        <div
                          key={page.id}
                          className={`p-2.5 rounded-xl border text-xs flex items-start gap-2.5 transition-all ${
                            isGranted
                              ? 'bg-emerald-50/50 border-emerald-200 dark:bg-emerald-950/20 dark:border-emerald-800/60'
                              : 'bg-slate-50/60 border-slate-200 dark:bg-slate-800/40 dark:border-slate-700 opacity-60'
                          }`}
                        >
                          <div className="mt-0.5 shrink-0">
                            {isGranted ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                            ) : (
                              <XCircle className="w-4 h-4 text-slate-400" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-bold text-slate-900 dark:text-slate-100 truncate">
                                {page.label}
                              </span>
                              <span
                                className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded ${
                                  isGranted
                                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300'
                                    : 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-400'
                                }`}
                              >
                                {isGranted ? 'Granted' : 'Restricted'}
                              </span>
                            </div>
                            <p className="text-[10px] text-slate-400 truncate mt-0.5">{page.description}</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <h5 className="font-bold text-[11px] text-slate-700 dark:text-slate-300 mb-2">
                    Server Permissions Enforced For This Account ({viewDetailsUser.rolePermissions?.length || 0})
                  </h5>
                  {viewDetailsUser.rolePermissions && viewDetailsUser.rolePermissions.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {viewDetailsUser.rolePermissions.map((perm) => (
                        <span
                          key={perm}
                          className="px-2 py-0.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono text-[10px] rounded border border-slate-200 dark:border-slate-700"
                        >
                          {perm}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-slate-400 italic text-[11px]">No specific permissions attributed.</p>
                  )}
                </div>
              </div>
            )}

            {/* TAB 3: Organization */}
            {detailsSection === 'organization' && (
              <div className="space-y-3 p-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
                <h4 className="font-extrabold text-slate-900 dark:text-slate-100 text-xs flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-blue-600" />
                  Organization & Entity Affiliation
                </h4>

                {viewDetailsUser.company ? (
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">Company Name</span>
                      <span className="font-bold text-slate-800 dark:text-slate-200">{viewDetailsUser.company.name}</span>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">Company Code</span>
                      <span className="font-mono text-slate-800 dark:text-slate-200">{viewDetailsUser.company.companyCode}</span>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">Contact Person</span>
                      <span className="text-slate-800 dark:text-slate-200">{viewDetailsUser.company.contactPerson || '—'}</span>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">Industry</span>
                      <span className="text-slate-800 dark:text-slate-200">{viewDetailsUser.company.industry || '—'}</span>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">GST Number</span>
                      <span className="font-mono text-slate-800 dark:text-slate-200">{viewDetailsUser.company.gstNumber || 'Not provided'}</span>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">PAN Number</span>
                      <span className="font-mono text-slate-800 dark:text-slate-200">
                        {viewDetailsUser.company.panNumber ||
                          (viewDetailsUser.company.gstNumber && viewDetailsUser.company.gstNumber.length === 15
                            ? viewDetailsUser.company.gstNumber.substring(2, 12).toUpperCase()
                            : null) ||
                          'Not provided'}
                      </span>
                    </div>
                    <div className="col-span-2">
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">Address</span>
                      <span className="text-slate-800 dark:text-slate-200">
                        {viewDetailsUser.company.address}, {viewDetailsUser.company.city}, {viewDetailsUser.company.state} {viewDetailsUser.company.pinCode}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 bg-slate-50 dark:bg-slate-800/40 rounded-xl text-center text-slate-500">
                    <Briefcase className="w-6 h-6 mx-auto mb-1 text-slate-400" />
                    <p className="font-bold text-slate-700 dark:text-slate-300">Internal Platform Account</p>
                    <p className="text-[11px] mt-0.5">
                      This user belongs directly to the internal Buoyant Media operations team and is not linked to an external exhibitor company entity.
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* TAB 4: Event Assignments */}
            {detailsSection === 'events' && (
              <div className="space-y-3 p-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
                <h4 className="font-extrabold text-slate-900 dark:text-slate-100 text-xs flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-purple-600" />
                  Exhibitions Created & Managed ({viewDetailsUser.createdExhibitions?.length || 0})
                </h4>

                {!viewDetailsUser.createdExhibitions || viewDetailsUser.createdExhibitions.length === 0 ? (
                  <p className="text-[11px] text-slate-400 italic p-3 bg-slate-50 dark:bg-slate-800/40 rounded-xl">
                    No exhibitions registered under this account.
                  </p>
                ) : (
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500 font-bold uppercase border-b border-slate-200 dark:border-slate-800">
                        <tr>
                          <th className="w-10 px-2.5 py-2 text-center">S.No</th>
                          <th className="px-3 py-2">Event Title</th>
                          <th className="px-3 py-2">Status</th>
                          <th className="px-3 py-2">Total Stalls</th>
                          <th className="px-3 py-2">Created Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {viewDetailsUser.createdExhibitions.map((ex: any, idx: number) => (
                          <tr key={ex.id} className="hover:bg-slate-50/50">
                            <td className="w-10 px-2.5 py-2 text-center font-mono text-slate-400 font-bold">
                              {idx + 1}
                            </td>
                            <td className="px-3 py-2 font-bold text-slate-800 dark:text-slate-200">
                              {ex.title} {ex.edition ? `(Ed. ${ex.edition})` : ''}
                            </td>
                            <td className="px-3 py-2">
                              <span className="px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono font-bold rounded text-[10px]">
                                {ex.status}
                              </span>
                            </td>
                            <td className="px-3 py-2 font-semibold">{ex.totalStalls || 0} Stalls</td>
                            <td className="px-3 py-2 text-slate-400">{formatDisplayDate(ex.createdAt)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* TAB 5: Activity History */}
            {detailsSection === 'activity' && (() => {
              const attributedList = (viewDetailsUser.attributedBookings || []).filter((bk: any) => {
                if (bk.bookedByUserId) return bk.bookedByUserId === viewDetailsUser.id;
                if (bk.userId) return bk.userId === viewDetailsUser.id;
                return true;
              });
              return (
              <div className="space-y-4 p-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
                {/* 1. Attributed Bookings */}
                <div>
                  <h4 className="font-extrabold text-slate-900 dark:text-slate-100 text-xs flex items-center gap-1.5 mb-2">
                    <TrendingUp className="w-3.5 h-3.5 text-blue-600" />
                    Sales & Bookings Attributed ({attributedList.length})
                  </h4>
                  {attributedList.length === 0 ? (
                    <p className="text-[11px] text-slate-400 italic p-3 bg-slate-50 dark:bg-slate-800/40 rounded-xl">
                      No sales or bookings attributed to this account.
                    </p>
                  ) : (
                    <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                      <table className="w-full text-left text-[11px]">
                        <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500 font-bold uppercase border-b border-slate-200 dark:border-slate-800">
                          <tr>
                            <th className="w-10 px-2.5 py-2 text-center">S.No</th>
                            <th className="px-3 py-2">Booking Ref</th>
                            <th className="px-3 py-2">Company / Client</th>
                            <th className="px-3 py-2">Grand Total</th>
                            <th className="px-3 py-2">Payment</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {attributedList.map((bk: any, idx: number) => (
                            <tr key={bk.id} className="hover:bg-slate-50/50">
                              <td className="w-10 px-2.5 py-2 text-center font-mono text-slate-400 font-bold">
                                {idx + 1}
                              </td>
                              <td className="px-3 py-2 font-mono font-bold text-blue-700 dark:text-blue-300">
                                {bk.bookingReference}
                              </td>
                              <td className="px-3 py-2 font-medium">{bk.company?.name || 'Guest'}</td>
                              <td className="px-3 py-2 font-bold font-mono">
                                ₹{Number(bk.grandTotal || 0).toLocaleString()}
                              </td>
                              <td className="px-3 py-2">
                                <PaymentStatusBadge status={bk.paymentStatus} />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* 2. Client Reservations (If client user) */}
                {viewDetailsUser.companyBookings && viewDetailsUser.companyBookings.length > 0 && (
                  <div>
                    <h4 className="font-extrabold text-slate-900 dark:text-slate-100 text-xs flex items-center gap-1.5 mb-2">
                      <Building2 className="w-3.5 h-3.5 text-emerald-600" />
                      Client Organization Reservations ({viewDetailsUser.companyBookings.length})
                    </h4>
                    <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                      <table className="w-full text-left text-[11px]">
                        <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500 font-bold uppercase border-b border-slate-200 dark:border-slate-800">
                          <tr>
                            <th className="w-10 px-2.5 py-2 text-center">S.No</th>
                            <th className="px-3 py-2">Booking Ref</th>
                            <th className="px-3 py-2">Exhibition</th>
                            <th className="px-3 py-2">Grand Total</th>
                            <th className="px-3 py-2">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {viewDetailsUser.companyBookings.map((cb: any, idx: number) => (
                            <tr key={cb.id} className="hover:bg-slate-50/50">
                              <td className="w-10 px-2.5 py-2 text-center font-mono text-slate-400 font-bold">
                                {idx + 1}
                              </td>
                              <td className="px-3 py-2 font-mono font-bold text-blue-700 dark:text-blue-300">
                                {cb.bookingReference}
                              </td>
                              <td className="px-3 py-2 font-medium">{cb.exhibition?.title}</td>
                              <td className="px-3 py-2 font-bold font-mono">
                                ₹{Number(cb.grandTotal || 0).toLocaleString()}
                              </td>
                              <td className="px-3 py-2">
                                <BookingStatusBadge status={cb.status} />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
              );
            })()}

            <div className="flex justify-end pt-3 border-t border-slate-100 dark:border-slate-800">
              <Button variant="secondary" size="sm" onClick={handleCloseDetails}>
                Close User Details
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* 5. ADD USER MODAL */}
      <Modal
        isOpen={createModalOpen}
        onClose={() => {
          setCreateModalOpen(false);
          setCreateModalError(null);
          setCreateFieldErrors({});
          setShowCreatePassword(false);
        }}
        title="Add New Platform User"
        maxWidth="7xl"
      >
        <form onSubmit={handleCreateSubmit} autoComplete="off" className="space-y-4 text-xs sm:text-[13px] max-h-[86vh] overflow-y-auto pr-1">
          {/* In-Modal Alert Banner */}
          {createModalError && (
            <div className="p-3 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 rounded-xl text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2.5 shadow-xs animate-fadeIn">
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <p className="font-bold text-rose-900 dark:text-rose-100">Action Required</p>
                <p className="text-[11px] text-rose-700 dark:text-rose-300 mt-0.5 leading-relaxed">{createModalError}</p>
              </div>
              <button
                type="button"
                onClick={() => setCreateModalError(null)}
                className="text-rose-400 hover:text-rose-600 dark:hover:text-rose-200 p-0.5 rounded transition-colors"
                title="Dismiss"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Horizontal 2-Column Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* LEFT COLUMN: Role & Profile Fields (5 cols) */}
            <div className="lg:col-span-5 space-y-4">
              {/* Role Selection */}
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  User Role *
                </label>
                <div className={`grid gap-2.5 ${allowedCreateRoles.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
                  {allowedCreateRoles.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => handleCreateRoleChange(r)}
                      className={`p-3.5 rounded-xl border text-left transition-all ${
                        createUserRole === r
                          ? 'border-[#09539b] bg-blue-50/70 text-[#09539b] dark:bg-blue-950/40 dark:text-blue-300 ring-2 ring-blue-500/30 font-bold'
                          : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 font-bold">
                        {r === 'SUPERADMIN' ? (
                          <Shield className="w-4 h-4 text-amber-500" />
                        ) : r === 'ADMIN' ? (
                          <ShieldCheck className="w-4 h-4 text-purple-500" />
                        ) : (
                          <Users className="w-4 h-4 text-emerald-500" />
                        )}
                        <span className="text-xs sm:text-[13px]">{r === 'SUPERADMIN' ? 'Super Admin' : r === 'ADMIN' ? 'Admin' : 'Staff'}</span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 truncate font-normal">
                        {r === 'SUPERADMIN' ? 'Full Control' : r === 'ADMIN' ? 'Events & Stalls' : 'Operations'}
                      </p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-3.5 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-xs leading-relaxed">
                {createUserRole === 'SUPERADMIN' ? (
                  <p>
                    <strong>Super Admin:</strong> Full platform authority. Granted access to all 8 areas by default including User Governance and Reports.
                  </p>
                ) : createUserRole === 'ADMIN' ? (
                  <p>
                    <strong>Admin:</strong> Manages exhibitions, floor plans, bookings, payments, and exhibitors. Reports and Governance are restricted by default.
                  </p>
                ) : (
                  <p>
                    <strong>Staff:</strong> Operational desk. Default access to Dashboard, Registration Hub, Exhibitors, Bookings, and Payments.
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Full Name *
                  </label>
                  <Input
                    type="text"
                    placeholder="e.g. John Doe"
                    value={createForm.name}
                    error={createFieldErrors.name}
                    onBlur={() => {
                      const err = validateCreateField('name', createForm.name);
                      setCreateFieldErrors((prev) => ({ ...prev, name: err }));
                    }}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCreateForm((prev) => ({ ...prev, name: val }));
                      if (createFieldErrors.name) {
                        const err = validateCreateField('name', val);
                        setCreateFieldErrors((prev) => ({ ...prev, name: err }));
                      }
                      if (createModalError) setCreateModalError(null);
                    }}
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Corporate Email Address *
                  </label>
                  <Input
                    type="email"
                    placeholder="name@buoyantmedia.com"
                    value={createForm.email}
                    error={createFieldErrors.email}
                    onBlur={() => {
                      const err = validateCreateField('email', createForm.email);
                      setCreateFieldErrors((prev) => ({ ...prev, email: err }));
                    }}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCreateForm((prev) => ({ ...prev, email: val }));
                      if (createFieldErrors.email) {
                        const err = validateCreateField('email', val);
                        setCreateFieldErrors((prev) => ({ ...prev, email: err }));
                      }
                      if (createModalError) setCreateModalError(null);
                    }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Portal Username *
                  </label>
                  <Input
                    type="text"
                    placeholder="e.g. john_buoyant"
                    value={createForm.username || ''}
                    error={createFieldErrors.username}
                    onBlur={() => {
                      const err = validateCreateField('username', createForm.username || '');
                      setCreateFieldErrors((prev) => ({ ...prev, username: err }));
                    }}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCreateForm((prev) => ({ ...prev, username: val }));
                      if (createFieldErrors.username) {
                        const err = validateCreateField('username', val);
                        setCreateFieldErrors((prev) => ({ ...prev, username: err }));
                      }
                      if (createModalError) setCreateModalError(null);
                    }}
                  />
                  <p className="text-[10px] text-slate-400 mt-0.5">Primary login identifier (must be unique)</p>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Phone Number *
                  </label>
                  <Input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    placeholder="10-digit mobile number"
                    value={createForm.phone || ''}
                    error={createFieldErrors.phone}
                    onBlur={() => {
                      const err = validateCreateField('phone', createForm.phone || '');
                      setCreateFieldErrors((prev) => ({ ...prev, phone: err }));
                    }}
                    onChange={(e) => {
                      const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 10);
                      setCreateForm((prev) => ({ ...prev, phone: digitsOnly }));
                      if (createFieldErrors.phone) {
                        const err = validateCreateField('phone', digitsOnly);
                        setCreateFieldErrors((prev) => ({ ...prev, phone: err }));
                      }
                      if (createModalError) setCreateModalError(null);
                    }}
                  />
                  <p className="text-[10px] text-slate-400 mt-0.5">10 digits only</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    SP Code *
                  </label>
                  <Input
                    type="text"
                    placeholder={createUserRole === 'ADMIN' ? 'e.g. B005' : 'e.g. ST05'}
                    value={createForm.spcode || ''}
                    error={createFieldErrors.spcode}
                    onBlur={() => {
                      const err = validateCreateField('spcode', createForm.spcode || '');
                      setCreateFieldErrors((prev) => ({ ...prev, spcode: err }));
                    }}
                    onChange={(e) => {
                      const val = e.target.value.toUpperCase();
                      setCreateForm((prev) => ({ ...prev, spcode: val }));
                      if (createFieldErrors.spcode) {
                        const err = validateCreateField('spcode', val);
                        setCreateFieldErrors((prev) => ({ ...prev, spcode: err }));
                      }
                      if (createModalError) setCreateModalError(null);
                    }}
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Initial Password *
                  </label>
                  <Input
                    type={showCreatePassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    name="create-user-password"
                    placeholder="••••••••••••"
                    value={createForm.password}
                    error={createFieldErrors.password}
                    onBlur={() => {
                      const err = validateCreateField('password', createForm.password);
                      setCreateFieldErrors((prev) => ({ ...prev, password: err }));
                    }}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCreateForm((prev) => ({ ...prev, password: val }));
                      if (createFieldErrors.password) {
                        const err = validateCreateField('password', val);
                        setCreateFieldErrors((prev) => ({ ...prev, password: err }));
                      }
                      if (createModalError) setCreateModalError(null);
                    }}
                    rightIcon={
                      <button
                        type="button"
                        onClick={() => setShowCreatePassword((prev) => !prev)}
                        className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors cursor-pointer"
                        title={showCreatePassword ? 'Hide password' : 'Show password'}
                        tabIndex={-1}
                      >
                        {showCreatePassword ? <Eye className="w-4 h-4" />: <EyeOff className="w-4 h-4" /> }
                      </button>
                    }
                  />
                  <p className="text-[10px] text-slate-400 mt-0.5">Min 8 characters</p>
                </div>
              </div>
            </div>

            {/* RIGHT COLUMN: Granular Page Access Rights (7 cols, 2-column grid with clean images/icons) */}
            <div className="lg:col-span-7 flex flex-col space-y-3.5 bg-slate-50/70 dark:bg-slate-800/30 p-5 rounded-2xl border border-slate-200/80 dark:border-slate-700/80">
              <div className="flex items-center justify-between pb-2.5 border-b border-slate-200 dark:border-slate-700">
                <div>
                  <div className="flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-[#09539b] dark:text-blue-400" />
                    <span className="font-extrabold text-slate-900 dark:text-slate-100 text-xs sm:text-[13px]">
                      Page Permissions *
                    </span>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                      {sanitizeRolePageAccess(createUserRole, createUserPages).length}/{getAllowedPageAccessItems(createUserRole).length}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Select granted platform areas. At least one permission required.
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCreateUserPages(sanitizeRolePageAccess(createUserRole, [...DEFAULT_ROLE_PAGE_ACCESS[createUserRole]]))}
                    className="px-2.5 py-1 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700 rounded-lg border border-slate-200 dark:border-slate-700 transition-colors shadow-2xs"
                  >
                    Reset
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreateUserPages(getAllowedPageAccessItems(createUserRole).map((p) => p.id))}
                    className="px-2.5 py-1 text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 rounded-lg border border-blue-200 dark:border-blue-800 transition-colors shadow-2xs"
                  >
                    All
                  </button>
                </div>
              </div>

              {createFieldErrors.pageAccess && (
                <div className="p-2.5 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 rounded-lg text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{createFieldErrors.pageAccess}</span>
                </div>
              )}

              {/* 2-Column Permissions Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 max-h-[490px] overflow-y-auto pr-1">
                {getAllowedPageAccessItems(createUserRole).map((page) => {
                  const isSelected = createUserPages.includes(page.id);
                  const config = PAGE_ICON_CONFIG[page.id] || {
                    icon: Layers,
                    color: 'text-blue-600 dark:text-blue-400',
                    bg: 'bg-blue-50 dark:bg-blue-950/60',
                    border: 'border-blue-200 dark:border-blue-800/80',
                  };
                  const IconComp = config.icon;

                  return (
                    <div
                      key={page.id}
                      onClick={() => handleToggleCreatePage(page.id)}
                      className={`p-3.5 rounded-xl border cursor-pointer transition-all flex flex-col justify-between gap-2.5 select-none group hover:shadow-xs ${
                        isSelected
                          ? 'border-[#09539b] bg-blue-50/70 dark:bg-blue-950/40 text-slate-900 dark:text-slate-100 ring-1 ring-blue-500/25 shadow-xs'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 text-slate-500 hover:border-slate-300 dark:hover:border-slate-600'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-1.5">
                        <div className="flex items-center gap-2 min-w-0">
                          <div
                            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border ${config.bg} ${config.color} ${config.border} transition-transform group-hover:scale-105`}
                          >
                            <IconComp className="w-3.5 h-3.5" />
                          </div>
                          {page.id === 'governance' && (
                            <span className="text-[7.5px] font-black uppercase px-1.5 py-0.2 rounded bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 border border-rose-200 dark:border-rose-800 shrink-0">
                              Super Admin
                            </span>
                          )}
                          {page.id === 'reports' && (
                            <span className="text-[7.5px] font-black uppercase px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border border-amber-200 dark:border-amber-800 shrink-0">
                              Reports
                            </span>
                          )}
                        </div>
                        <div className="shrink-0 mt-0.5">
                          {isSelected ? (
                            <CheckSquare className="w-4 h-4 text-[#09539b] dark:text-blue-400" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-300 dark:text-slate-600 group-hover:text-slate-400" />
                          )}
                        </div>
                      </div>

                      <div className="min-w-0">
                        <span className="font-bold text-[11px] text-slate-900 dark:text-slate-100 block truncate group-hover:text-[#09539b] dark:group-hover:text-blue-300 transition-colors">
                          {page.label}
                        </span>
                        <p className="text-[9.5px] text-slate-400 line-clamp-2 mt-0.5 leading-tight">
                          {page.description}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
            <span className="text-[11px] text-slate-400">* Required fields</span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setCreateModalOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                isLoading={actionLoading}
                className="bg-[#09539b] hover:bg-[#07427d] text-white font-bold"
              >
                Add User
              </Button>
            </div>
          </div>
        </form>
      </Modal>

      {/* 6. EDIT USER MODAL */}
      <Modal
        isOpen={!!editUser}
        onClose={() => {
          setEditUser(null);
          setEditModalError(null);
          setEditFieldErrors({});
        }}
        title={editUserRole === 'CLIENT' ? `Edit Client Account: ${editUser?.name}` : `Edit User: ${editUser?.name}`}
        maxWidth={editUserRole === 'CLIENT' ? 'xl' : '7xl'}
      >
        <form onSubmit={handleEditSubmit} autoComplete="off" className="space-y-4 text-xs sm:text-[13px] max-h-[86vh] overflow-y-auto pr-1">
          {/* In-Modal Alert Banner */}
          {editModalError && (
            <div className="p-3 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 rounded-xl text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2.5 shadow-xs animate-fadeIn">
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <p className="font-bold text-rose-900 dark:text-rose-100">Update Failed</p>
                <p className="text-[11px] text-rose-700 dark:text-rose-300 mt-0.5 leading-relaxed">{editModalError}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditModalError(null)}
                className="text-rose-400 hover:text-rose-600 dark:hover:text-rose-200 p-0.5 rounded transition-colors"
                title="Dismiss"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Form Layout: Single column for Client, 2-column grid for Admin/Staff */}
          <div className={editUserRole === 'CLIENT' ? 'space-y-3.5' : 'grid grid-cols-1 lg:grid-cols-12 gap-7 items-start'}>
            {/* LEFT COLUMN: Role & Profile Fields */}
            <div className={editUserRole === 'CLIENT' ? 'space-y-3.5' : 'lg:col-span-5 space-y-3.5'}>
              {/* Role Selection / Client Account Card */}
              {editUserRole === 'CLIENT' ? (
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Account Classification
                  </label>
                  <div className="p-3.5 rounded-xl border border-blue-200/90 dark:border-blue-800/80 bg-blue-50/70 dark:bg-blue-950/40 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#09539b] to-blue-600 text-white flex items-center justify-center font-bold text-xs shadow-xs shrink-0">
                        <Users className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-extrabold text-blue-950 dark:text-blue-100 text-xs sm:text-sm">
                            Exhibitor / Client
                          </span>
                          <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-blue-100 dark:bg-blue-900/70 text-[#09539b] dark:text-blue-300 border border-blue-200 dark:border-blue-700">
                            External Portal
                          </span>
                        </div>
                        <p className="text-[11px] text-blue-700/80 dark:text-blue-300/80 mt-0.5">
                          Exhibitor customer account for stall booking & invoice tracking
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    User Role *
                  </label>
                  <div className={`grid gap-2 ${allowedEditRoles.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
                    {allowedEditRoles.map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => handleEditRoleChange(r)}
                        className={`p-3 rounded-xl border text-left transition-all ${
                          editUserRole === r
                            ? 'border-[#09539b] bg-blue-50/70 text-[#09539b] dark:bg-blue-950/40 dark:text-blue-300 ring-2 ring-blue-500/30 font-bold'
                            : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 font-bold">
                          {r === 'SUPERADMIN' ? (
                            <Shield className="w-3.5 h-3.5 text-amber-500" />
                          ) : r === 'ADMIN' ? (
                            <ShieldCheck className="w-3.5 h-3.5 text-purple-500" />
                          ) : (
                            <Users className="w-3.5 h-3.5 text-emerald-500" />
                          )}
                          <span>{r === 'SUPERADMIN' ? 'Super Admin' : r === 'ADMIN' ? 'Admin' : 'Staff'}</span>
                        </div>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 truncate font-normal">
                          {r === 'SUPERADMIN' ? 'Full Control' : r === 'ADMIN' ? 'Events & Stalls' : 'Operations'}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Full Name *
                  </label>
                  <Input
                    type="text"
                    value={editForm.name || ''}
                    error={editFieldErrors.name}
                    onChange={(e) => {
                      setEditForm({ ...editForm, name: e.target.value });
                      if (editFieldErrors.name) setEditFieldErrors((prev) => ({ ...prev, name: undefined }));
                      if (editModalError) setEditModalError(null);
                    }}
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Email Address *
                  </label>
                  <Input
                    type="email"
                    value={editForm.email || ''}
                    error={editFieldErrors.email}
                    onChange={(e) => {
                      setEditForm({ ...editForm, email: e.target.value });
                      if (editFieldErrors.email) setEditFieldErrors((prev) => ({ ...prev, email: undefined }));
                      if (editModalError) setEditModalError(null);
                    }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Portal Username *
                  </label>
                  <Input
                    type="text"
                    placeholder="e.g. client_username"
                    value={editForm.username || ''}
                    error={editFieldErrors.username}
                    onChange={(e) => {
                      setEditForm({ ...editForm, username: e.target.value });
                      if (editFieldErrors.username) setEditFieldErrors((prev) => ({ ...prev, username: undefined }));
                      if (editModalError) setEditModalError(null);
                    }}
                  />
                  <p className="text-[10px] text-slate-400 mt-0.5">Primary login identifier</p>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Phone Number *
                  </label>
                  <Input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    placeholder="10-digit mobile number"
                    value={editForm.phone || ''}
                    error={editFieldErrors.phone}
                    onChange={(e) => {
                      const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 10);
                      setEditForm((prev) => ({ ...prev, phone: digitsOnly }));
                      if (editFieldErrors.phone) setEditFieldErrors((prev) => ({ ...prev, phone: undefined }));
                      if (editModalError) setEditModalError(null);
                    }}
                  />
                  <p className="text-[10px] text-slate-400 mt-0.5">10 digits only</p>
                </div>
              </div>

              {editUserRole !== 'CLIENT' && (
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    SP Code *
                  </label>
                  <Input
                    type="text"
                    placeholder="e.g. B001, ST01"
                    value={editForm.spcode || ''}
                    error={editFieldErrors.spcode}
                    onChange={(e) => {
                      setEditForm({ ...editForm, spcode: e.target.value.toUpperCase() });
                      if (editFieldErrors.spcode) setEditFieldErrors((prev) => ({ ...prev, spcode: undefined }));
                      if (editModalError) setEditModalError(null);
                    }}
                  />
                  <p className="text-[10px] text-slate-400 mt-0.5">Internal salesperson identifier</p>
                </div>
              )}

              {/* Password Change Field (Explicit opt-in prevents browser autofill) */}
              <div className="p-3.5 rounded-xl border border-slate-200/90 dark:border-slate-700/90 bg-slate-50/70 dark:bg-slate-800/40 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 font-bold text-slate-700 dark:text-slate-300 text-xs cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={changeEditPassword}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setChangeEditPassword(checked);
                        if (!checked) {
                          setEditPassword('');
                          setShowEditPassword(false);
                          if (editFieldErrors.password) setEditFieldErrors((prev) => ({ ...prev, password: undefined }));
                        }
                      }}
                      className="w-4 h-4 text-blue-600 rounded border-slate-300 dark:border-slate-600 focus:ring-blue-500 cursor-pointer"
                    />
                    <span>
                      Change Password <span className="text-slate-400 font-normal text-[11px]">(Optional)</span>
                    </span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const chars = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%';
                      let pwd = 'Buoy@';
                      for (let i = 0; i < 6; i++) {
                        pwd += chars.charAt(Math.floor(Math.random() * chars.length));
                      }
                      setChangeEditPassword(true);
                      setEditPassword(pwd);
                      setShowEditPassword(true);
                      if (editFieldErrors.password) setEditFieldErrors((prev) => ({ ...prev, password: undefined }));
                      if (editModalError) setEditModalError(null);
                    }}
                    className="text-[11px] font-bold text-[#09539b] dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    Generate Random
                  </button>
                </div>
                {changeEditPassword ? (
                  <>
                    <div className="relative">
                      <Input
                        type={showEditPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        name="edit-user-new-password"
                        placeholder="Enter new password (min 8 chars)"
                        value={editPassword}
                        error={editFieldErrors.password}
                        onChange={(e) => {
                          setEditPassword(e.target.value);
                          if (editFieldErrors.password) setEditFieldErrors((prev) => ({ ...prev, password: undefined }));
                          if (editModalError) setEditModalError(null);
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => setShowEditPassword(!showEditPassword)}
                        className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                        title={showEditPassword ? 'Hide password' : 'Show password'}
                      >
                        {showEditPassword ? <Eye className="w-4 h-4" /> :<EyeOff className="w-4 h-4" />}
                      </button>
                    </div>
                    <p className="text-[10px] text-slate-400">
                      Minimum 8 characters. Uncheck above to keep the existing password unchanged.
                    </p>
                    {editPassword && (
                      <label className="flex items-center gap-2 cursor-pointer select-none pt-1">
                        <input
                          type="checkbox"
                          checked={editSendNotificationEmail}
                          onChange={(e) => setEditSendNotificationEmail(e.target.checked)}
                          className="w-4 h-4 text-blue-600 rounded border-slate-300 dark:border-slate-600 focus:ring-blue-500"
                        />
                        <span className="text-[11px] text-slate-600 dark:text-slate-300">
                          Send password update notification email to user
                        </span>
                      </label>
                    )}
                  </>
                ) : (
                  <p className="text-[10px] text-slate-400">
                    Existing password will remain unchanged. Check &quot;Change Password&quot; only if you want to set a new password.
                  </p>
                )}
              </div>
            </div>

            {/* RIGHT COLUMN: Page Permissions (only for Admin/Staff, not for Client) */}
            {editUserRole !== 'CLIENT' && (
              <div className="lg:col-span-7 flex flex-col space-y-3.5 bg-slate-50/70 dark:bg-slate-800/30 p-5 rounded-2xl border border-slate-200/80 dark:border-slate-700/80">
                <div className="flex items-center justify-between pb-2.5 border-b border-slate-200 dark:border-slate-700">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-[#09539b] dark:text-blue-400" />
                      <span className="font-extrabold text-slate-900 dark:text-slate-100 text-xs sm:text-[13px]">
                        Page Permissions *
                      </span>
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                        {sanitizeRolePageAccess(editUserRole, editUserPages).length}/{getAllowedPageAccessItems(editUserRole).length}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Select granted platform areas. At least one permission required.
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditUserPages(sanitizeRolePageAccess(editUserRole, [...(DEFAULT_ROLE_PAGE_ACCESS[editUserRole] || ['dashboard'])]))}
                      className="px-2.5 py-1 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700 rounded-lg border border-slate-200 dark:border-slate-700 transition-colors shadow-2xs"
                    >
                      Reset
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditUserPages(getAllowedPageAccessItems(editUserRole).map((p) => p.id))}
                      className="px-2.5 py-1 text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 rounded-lg border border-blue-200 dark:border-blue-800 transition-colors shadow-2xs"
                    >
                      All
                    </button>
                  </div>
                </div>

                {editFieldErrors.pageAccess && (
                  <div className="p-2.5 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 rounded-lg text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>{editFieldErrors.pageAccess}</span>
                  </div>
                )}

                {/* 2-Column Permissions Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 max-h-[490px] overflow-y-auto pr-1">
                  {getAllowedPageAccessItems(editUserRole).map((page) => {
                    const isSelected = editUserPages.includes(page.id);
                    const config = PAGE_ICON_CONFIG[page.id] || {
                      icon: Layers,
                      color: 'text-blue-600 dark:text-blue-400',
                      bg: 'bg-blue-50 dark:bg-blue-950/60',
                      border: 'border-blue-200 dark:border-blue-800/80',
                    };
                    const IconComp = config.icon;

                    return (
                      <div
                        key={page.id}
                        onClick={() => handleToggleEditPage(page.id)}
                        className={`p-3.5 rounded-xl border cursor-pointer transition-all flex flex-col justify-between gap-2.5 select-none group hover:shadow-xs ${
                          isSelected
                            ? 'border-[#09539b] bg-blue-50/70 dark:bg-blue-950/40 text-slate-900 dark:text-slate-100 ring-1 ring-blue-500/25 shadow-xs'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 text-slate-500 hover:border-slate-300 dark:hover:border-slate-600'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-1.5">
                          <div className="flex items-center gap-2 min-w-0">
                            <div
                              className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border ${config.bg} ${config.color} ${config.border} transition-transform group-hover:scale-105`}
                            >
                              <IconComp className="w-3.5 h-3.5" />
                            </div>
                            {page.id === 'governance' && (
                              <span className="text-[7.5px] font-black uppercase px-1.5 py-0.2 rounded bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 border border-rose-200 dark:border-rose-800 shrink-0">
                                Super Admin
                              </span>
                            )}
                            {page.id === 'reports' && (
                              <span className="text-[7.5px] font-black uppercase px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border border-amber-200 dark:border-amber-800 shrink-0">
                                Reports
                              </span>
                            )}
                          </div>
                          <div className="shrink-0 mt-0.5">
                            {isSelected ? (
                              <CheckCircle2 className="w-4 h-4 text-[#09539b] dark:text-blue-400" />
                            ) : (
                              <Square className="w-4 h-4 text-slate-300 dark:text-slate-600 group-hover:text-slate-400" />
                            )}
                          </div>
                        </div>

                        <div className="min-w-0">
                          <span className="font-bold text-[11px] text-slate-900 dark:text-slate-100 block truncate group-hover:text-[#09539b] dark:group-hover:text-blue-300 transition-colors">
                            {page.label}
                          </span>
                          <p className="text-[9.5px] text-slate-400 line-clamp-2 mt-0.5 leading-tight">
                            {page.description}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
            <span className="text-[11px] text-slate-400">* Required fields</span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setEditUser(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                isLoading={actionLoading}
                className="bg-[#09539b] hover:bg-[#07427d] text-white font-bold"
              >
                Save Changes
              </Button>
            </div>
          </div>
        </form>
      </Modal>

      {/* 7. TOGGLE STATUS MODAL */}
      <Modal
        isOpen={!!statusTargetUser}
        onClose={() => setStatusTargetUser(null)}
        title={statusTargetUser?.isActive ? 'Deactivate User Account' : 'Activate User Account'}
      >
        <div className="space-y-4 text-xs">
          <p className="text-slate-600 dark:text-slate-300">
            Are you sure you want to {statusTargetUser?.isActive ? 'deactivate' : 'activate'}{' '}
            <strong>{statusTargetUser?.name}</strong> ({statusTargetUser?.email})?
          </p>

          {statusTargetUser?.isActive ? (
            <p className="p-3 bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 rounded-xl border border-amber-200 text-[11px]">
              Deactivated users are immediately prevented from logging into the platform. Existing exhibitions and historical bookings attributed to this user will remain preserved.
            </p>
          ) : (
            <p className="p-3 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 rounded-xl border border-emerald-200 text-[11px]">
              Re-activating this account will immediately restore login capabilities and platform access according to their role.
            </p>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setStatusTargetUser(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant={statusTargetUser?.isActive ? 'danger' : 'primary'}
              size="sm"
              isLoading={actionLoading}
              disabled={statusTargetUser?.role === 'SUPERADMIN' && !isSuperAdmin}
              onClick={handleToggleStatusConfirm}
            >
              Confirm {statusTargetUser?.isActive ? 'Deactivation' : 'Activation'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* 8. RESET PASSWORD MODAL */}
      <Modal
        isOpen={!!resetTargetUser}
        onClose={() => {
          setResetTargetUser(null);
          setResetModalError(null);
          setNewPassword('');
          setResetUsername('');
          setShowResetPassword(false);
          setSendNotificationEmail(true);
        }}
        title={`Reset Password & Credentials: ${resetTargetUser?.name}`}
        maxWidth="lg"
      >
        <form onSubmit={handleResetPasswordSubmit} autoComplete="off" className="space-y-4 text-xs">
          {/* In-Modal Alert Banner */}
          {resetModalError && (
            <div className="p-3 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 rounded-xl text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2.5 shadow-xs animate-fadeIn">
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <p className="font-bold text-rose-900 dark:text-rose-100">Reset Failed</p>
                <p className="text-[11px] text-rose-700 dark:text-rose-300 mt-0.5 leading-relaxed">{resetModalError}</p>
              </div>
              <button
                type="button"
                onClick={() => setResetModalError(null)}
                className="text-rose-400 hover:text-rose-600 dark:hover:text-rose-200 p-0.5 rounded transition-colors"
                title="Dismiss"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* User & Company Summary Card */}
          {resetTargetUser && (
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300 font-bold flex items-center justify-center text-xs">
                    {resetTargetUser.name.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <h4 className="font-bold text-slate-900 dark:text-slate-100 text-xs">
                      {resetTargetUser.name}
                    </h4>
                    <span className="text-[11px] text-slate-500 font-mono">
                      {resetTargetUser.email}
                    </span>
                  </div>
                </div>
                {getRoleBadge(resetTargetUser.role)}
              </div>

              {resetTargetUser.company && (
                <div className="pt-2 border-t border-slate-200/80 dark:border-slate-700/80 flex items-center justify-between text-[11px]">
                  <span className="text-slate-500 flex items-center gap-1 font-medium">
                    <Building2 className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                    <strong>{resetTargetUser.company.name}</strong>
                  </span>
                  <span className="font-mono text-slate-400">
                    Code: {resetTargetUser.company.companyCode}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Username Change / Inspection Field */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block font-bold text-slate-700 dark:text-slate-300">
                Portal Username / Login Identifier
              </label>
              <span className="text-[10px] text-purple-600 dark:text-purple-400 font-semibold">
                Can be updated alongside password
              </span>
            </div>
            <Input
              type="text"
              placeholder="e.g. client_username"
              value={resetUsername}
              onChange={(e) => setResetUsername(e.target.value)}
            />
            <p className="text-[10px] text-slate-400 mt-1">
              Users can sign in using either this username or their registered email address.
            </p>
          </div>

          {/* New Password Field */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block font-bold text-slate-700 dark:text-slate-300">
                New Password * <span className="font-normal text-slate-400">(min 8 characters)</span>
              </label>
              <button
                type="button"
                onClick={generateRandomPassword}
                className="text-[11px] font-bold text-[#09539b] dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                Generate Secure Password
              </button>
            </div>
            <div className="relative">
              <Input
                type={showResetPassword ? 'text' : 'password'}
                autoComplete="new-password"
                name="reset-user-new-password"
                required
                minLength={8}
                placeholder="Enter or generate temporary password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="pr-10"
              />
              <button
                type="button"
                onClick={() => setShowResetPassword(!showResetPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                title={showResetPassword ? 'Hide password' : 'Show password'}
              >
                {showResetPassword ? <Eye className="w-4 h-4" /> :<EyeOff className="w-4 h-4" /> }
              </button>
            </div>
          </div>

          {/* Email Notification Option */}
          <div className="pt-1">
            <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors">
              <input
                type="checkbox"
                checked={sendNotificationEmail}
                onChange={(e) => setSendNotificationEmail(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
              />
              <div className="flex-1">
                <span className="font-bold text-slate-800 dark:text-slate-200 block text-xs">
                  Email new login credentials to user ({resetTargetUser?.email})
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block mt-0.5">
                  {sendNotificationEmail
                    ? `An automated secure notification containing their username, registered email, and updated password will be sent directly to ${resetTargetUser?.email}.`
                    : 'No email will be sent. The user password will be silently updated in the system.'}
                </span>
              </div>
            </label>
          </div>

          {sendNotificationEmail && (
            <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-xl text-[11px] text-amber-800 dark:text-amber-300 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                <strong>Safety Notice:</strong> The new password and login credentials will be transmitted securely to the user's registered email address.
              </span>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setResetTargetUser(null);
                setNewPassword('');
                setResetUsername('');
                setShowResetPassword(false);
                setSendNotificationEmail(true);
              }}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              isLoading={actionLoading}
              className="bg-amber-600 hover:bg-amber-700 text-white font-bold"
            >
              Set New Password & Save
            </Button>
          </div>
        </form>
      </Modal>

      {/* 9. DELETE USER CONFIRMATION MODAL */}
      <Modal
        isOpen={!!deleteTargetUser}
        onClose={() => setDeleteTargetUser(null)}
        title="Delete User Account"
      >
        <div className="space-y-4 text-xs">
          <div className="p-3 bg-rose-50 dark:bg-rose-950/60 rounded-xl border border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-200 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-sm">Permanent Action Warning</p>
              <p className="mt-1 text-[11px] leading-relaxed">
                Are you sure you want to permanently delete the account for{' '}
                <strong>{deleteTargetUser?.name}</strong> ({deleteTargetUser?.email})? This action cannot be reversed.
              </p>
            </div>
          </div>

          <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 space-y-1.5 text-[11px]">
            <p><strong>Account Role:</strong> {deleteTargetUser?.role}</p>
            {deleteTargetUser?.spcode && <p><strong>SP Code:</strong> {deleteTargetUser?.spcode}</p>}
            <p className="pt-1 text-slate-500 dark:text-slate-400">
              Historical bookings and created exhibitions will remain preserved with user reference unlinked, and any active stall holds placed by this user will be immediately released.
            </p>
          </div>

          {deleteTargetUser?.role === 'SUPERADMIN' && !isSuperAdmin && (
            <p className="p-2.5 bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 rounded-lg border border-amber-200 text-[11px] font-semibold">
              Only Super Administrators have permission to delete Super Admin accounts.
            </p>
          )}

          {deleteTargetUser?.email?.toLowerCase() === 'superadmin@buoyantmedia.com' && (
            <p className="p-2.5 bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 rounded-lg border border-amber-200 text-[11px] font-semibold">
              The root Super Administrator account is protected and cannot be deleted.
            </p>
          )}

          {currentUser?.id === deleteTargetUser?.id && (
            <p className="p-2.5 bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 rounded-lg border border-amber-200 text-[11px] font-semibold">
              You cannot delete your own currently logged-in account.
            </p>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setDeleteTargetUser(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              size="sm"
              isLoading={actionLoading}
              disabled={
                (deleteTargetUser?.role === 'SUPERADMIN' && !isSuperAdmin) ||
                deleteTargetUser?.email?.toLowerCase() === 'superadmin@buoyantmedia.com' ||
                currentUser?.id === deleteTargetUser?.id
              }
              onClick={handleDeleteUserConfirm}
            >
              Delete User Account
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
