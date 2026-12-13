import { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import {
  Search, Plus, Box, CheckCircle2, Clock, LogOut,
  ArrowRightLeft, FileText, Building2, Calendar,
  Eye, EyeOff, X, ChevronRight, FolderOpen, Pencil, Trash2, Users,
  UserCheck, UserPlus, ShieldCheck, Sun, Moon, Bell, HelpCircle,
  Database, HardDrive, CheckCheck, BookOpen, Keyboard, Info,
  AlertTriangle, Settings, RotateCcw, Save, Sliders, Lock, ArrowLeft,
  ClipboardList, BarChart3, Download, Upload, Check, Ban, History, Send, MoveRight,
  Menu, Inbox, Layers, ArrowUpRight
} from 'lucide-react';
import LandingPage from './components/LandingPage';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/+$/, '');

const COMMON_RELEASE_OFFICES = [
  'Accounting Office',
  'Budget Office',
  'BAC / Procurement',
  'End-User Unit',
  'COA / Audit',
  'Cashier / Finance',
];

const DESK_QUICK_PRESETS = [
  { zone_label: 'Receiving Table', shelf_no: 'Incoming PR / PO', description: 'Newly received active PR/PO documents' },
  { zone_label: 'Supply Officer Desk', shelf_no: 'Active Processing', description: 'Documents currently being processed or signed' },
  { zone_label: 'For Release Counter', shelf_no: 'For Release Tray', description: 'Ready for pickup or routing to other offices' },
];

const getLocationType = (loc) => (loc?.location_type === 'file_rack' ? 'file_rack' : 'desk_tray');
const isActiveSurfaceLocation = () => true;
const isDocAvailable = (status) => status === 'in_archive' || status === 'on_desk';

const getLocationTypeLabel = (type) => {
  if (type === 'file_rack') return 'Open Rack';
  return 'Table / Desk';
};

const getStatusMeta = (status) => {
  if (status === 'on_desk' || status === 'in_archive') {
    return {
      label: 'On Desk',
      pillClass:
        'bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-500/40',
      dotClass: 'bg-sky-500',
    };
  }
  if (status === 'released') {
    return {
      label: 'Released',
      pillClass:
        'bg-violet-50 dark:bg-violet-500/15 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-500/40',
      dotClass: 'bg-violet-500',
    };
  }
  return {
    label: 'Borrowed',
    pillClass:
      'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-500/40',
    dotClass: 'bg-amber-500',
  };
};

const DEFAULT_SETTINGS = {
  institution_name: 'Zamboanga Peninsula Polytechnic State University',
  office_name: 'ZPPSU Supply Section',
  system_subtitle: 'PR & PO Desk & Release Tracking System',
  archive_heading: 'PR & PO Desk & Release Locator',
  archive_description: 'Locate and track active PR & PO documents across Supply Section tables, trays, and official releases.',
  fiscal_year: '2026',
  default_box_capacity: 50,
  default_folder_capacity: 10,
  box_warning_threshold: 80,
  cabinet_prefix: 'CAB-',
  shelf_prefix: 'SHL-',
  box_prefix: 'BOX-',
  enforce_box_format: true,
  pr_prefix: 'PR-2026-',
  po_prefix: 'PO-2026-',
  folder_prefix: 'FLD-',
  enforce_pr_po_format: true,
  default_borrow_days: 7,
  time_format: '12h',
  show_seconds: true,
  compact_table: false,
  require_admin_approval: true,
  allow_self_registration: true,
  last_backup_at: '',
  last_backup_by: '',
};

const loadStoredSettings = () => {
  try {
    const raw = localStorage.getItem('docutrack_settings');
    return raw ? { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
};

const formatRoleLabel = (role) => {
  if (role === 'admin') return 'Supply Head (System Admin)';
  if (role === 'supply_officer') return 'Supply Officer';
  if (role === 'supply_staff') return 'Supply Staff';
  return role || 'Supply Staff';
};

const formatRoleShort = (role) => {
  if (role === 'admin') return 'Supply Head';
  if (role === 'supply_officer') return 'Supply Officer';
  if (role === 'supply_staff') return 'Supply Staff';
  return role || 'Supply Staff';
};

export default function App() {
  const [token, setToken] = useState(localStorage.getItem('docutrack_token') || '');
  const [user, setUser] = useState(JSON.parse(localStorage.getItem('docutrack_user') || 'null'));
  const [activeTab, setActiveTab] = useState('documents');

  // Role-Based Access Control Flags
  const isAdmin = user?.role === 'admin'; // Supply Head (System Admin)
  const isOfficer = user?.role === 'supply_officer'; // Supply Officer
  const isStaff = user?.role === 'supply_staff'; // Supply Staff
  const canManageRecords = isAdmin || isOfficer;
  const canViewReports = isAdmin || isOfficer;
  const canDeletePermanent = isAdmin;

  // General Settings State
  const [settings, setSettings] = useState(loadStoredSettings);
  const [settingsForm, setSettingsForm] = useState(loadStoredSettings);
  const [settingsSection, setSettingsSection] = useState('institution'); // 'institution' | 'archival' | 'display' | 'security'
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [settingsResetting, setSettingsResetting] = useState(false);

  // Theme, Real-Time Clock & Right-Side Utility Bar State
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem('docutrack_theme') === 'dark');
  const [currentTime, setCurrentTime] = useState(() => new Date());
  const [openUtilityMenu, setOpenUtilityMenu] = useState(null); // null | 'status' | 'notifications' | 'help'
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [helpModal, setHelpModal] = useState(null); // null | 'guide' | 'shortcuts' | 'about'
  const utilityBarRef = useRef(null);
  const searchInputRef = useRef(null);
  const tabContentRef = useRef(null);
  const pendingScrollRef = useRef(false);

  const scrollToActiveTabContent = () => {
    const el = tabContentRef.current;
    if (!el) return;
    const headerEl = document.querySelector('header');
    const headerHeight = headerEl ? headerEl.getBoundingClientRect().height : 64;
    const targetTop = Math.max(0, el.getBoundingClientRect().top + window.scrollY - headerHeight - 12);
    window.scrollTo({ top: targetTop, behavior: 'smooth' });
  };

  const navigateFromMobileMenu = (tabId, onAfterSelect = null) => {
    pendingScrollRef.current = true;
    setActiveTab(tabId);
    if (onAfterSelect) onAfterSelect();
    setMobileMenuOpen(false);
  };

  useEffect(() => {
    if (!pendingScrollRef.current || mobileMenuOpen) return undefined;
    pendingScrollRef.current = false;

    let timer2 = null;
    const raf1 = requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        scrollToActiveTabContent();
        timer2 = setTimeout(() => {
          scrollToActiveTabContent();
        }, 280);
      });
    });

    return () => {
      cancelAnimationFrame(raf1);
      if (timer2) clearTimeout(timer2);
    };
  }, [activeTab, mobileMenuOpen]);
  const [activityNotifications, setActivityNotifications] = useState(() => {
    try {
      const raw = localStorage.getItem('docutrack_activity_notifs');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [readNotifIds, setReadNotifIds] = useState(() => {
    try {
      const raw = localStorage.getItem('docutrack_read_notifs');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  // Public View, Auth & Registration State
  const [publicView, setPublicView] = useState('landing'); // 'landing' | 'auth'
  const [authMode, setAuthMode] = useState('login'); // 'login' | 'register'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [regForm, setRegForm] = useState({
    name: '',
    email: '',
    role: 'supply_officer',
    password: '',
  });
  const [authError, setAuthError] = useState('');
  const [authSuccess, setAuthSuccess] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  // Data State
  const [documents, setDocuments] = useState([]);
  const [locations, setLocations] = useState([]);
  const [usersList, setUsersList] = useState([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [docCabinetFilter, setDocCabinetFilter] = useState('');
  const [loading, setLoading] = useState(false);

  // Storage Locations Organizer & Filter State
  const [selectedLocationType, setSelectedLocationType] = useState(''); // '' | 'desk_tray' | 'file_rack' | 'archive_box'
  const [selectedCabinet, setSelectedCabinet] = useState('');
  const [selectedShelf, setSelectedShelf] = useState('');
  const [boxSearch, setBoxSearch] = useState('');
  const [boxOccupancyFilter, setBoxOccupancyFilter] = useState('');

  // Modals & Inspector State
  const [showDocModal, setShowDocModal] = useState(false);
  const [editingDoc, setEditingDoc] = useState(null);
  const [showLocModal, setShowLocModal] = useState(false);
  const [editingLoc, setEditingLoc] = useState(null);
  const [showUserModal, setShowUserModal] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [userForm, setUserForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'supply_officer',
    is_active: false,
  });
  const [deleteTarget, setDeleteTarget] = useState(null); // { type: 'box' | 'document' | 'user', item }
  const [forceDeleteBox, setForceDeleteBox] = useState(false);
  const [selectedDocForLog, setSelectedDocForLog] = useState(null);
  const [inspectedDoc, setInspectedDoc] = useState(null);
  const [inspectedBox, setInspectedBox] = useState(null);
  const [boxLoading, setBoxLoading] = useState(false);

  // Requests & Approvals Workflow State (Check-Out, Relocation, New Location)
  const [requestsList, setRequestsList] = useState([]);
  const [requestsLoading, setRequestsLoading] = useState(false);
  const [requestStatusFilter, setRequestStatusFilter] = useState('');
  const [requestTypeFilter, setRequestTypeFilter] = useState('');
  const [checkoutRequestDoc, setCheckoutRequestDoc] = useState(null);
  const [checkoutReqForm, setCheckoutReqForm] = useState({
    request_type: 'checkout',
    borrower_name: '',
    released_office: '',
    purpose: '',
  });
  const [showRelocReqModal, setShowRelocReqModal] = useState(false);
  const [relocReqForm, setRelocReqForm] = useState({
    document_id: '',
    target_storage_location_id: '',
    target_folder_no: '',
    purpose: '',
  });
  const [showNewLocReqModal, setShowNewLocReqModal] = useState(false);
  const [newLocReqForm, setNewLocReqForm] = useState({
    location_type: 'desk_tray',
    location_code: '',
    zone_label: '',
    cabinet_no: '',
    shelf_no: '',
    box_no: '',
    description: '',
    max_capacity: 50,
    purpose: '',
  });
  const [reviewTarget, setReviewTarget] = useState(null); // { req, mode: 'approve' | 'reject' }
  const [reviewNotes, setReviewNotes] = useState('');

  // Reports, Borrowed Oversight & Audit Log State
  const [reportData, setReportData] = useState(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [reportSubTab, setReportSubTab] = useState('overview'); // 'overview' | 'borrowed' | 'audit'
  const [auditSearch, setAuditSearch] = useState('');
  const [auditModuleFilter, setAuditModuleFilter] = useState('');

  // Backup & Restore State (Supply Head / System Admin ONLY)
  const [backupStatus, setBackupStatus] = useState(null);
  const [backupLoading, setBackupLoading] = useState(false);
  const [backupExporting, setBackupExporting] = useState(false);
  const [backupRestoring, setBackupRestoring] = useState(false);
  const [restoreFile, setRestoreFile] = useState(null);
  const [confirmRestore, setConfirmRestore] = useState(false);

  // Feedback & Error State
  const [formError, setFormError] = useState('');
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [notification, setNotification] = useState(null);
  const [apiOffline, setApiOffline] = useState(false);

  // Self-Service Password Update State (All Stakeholder Roles)
  const [passwordForm, setPasswordForm] = useState({
    current_password: '',
    new_password: '',
    new_password_confirmation: '',
  });
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState('');

  const showToast = (type, message) => {
    setNotification({ type, message });
    setTimeout(() => {
      setNotification((prev) => (prev?.message === message ? null : prev));
    }, 5000);
  };

  const [docForm, setDocForm] = useState({
    pr_number: '',
    po_number: '',
    title_particulars: '',
    supplier_name: '',
    end_user_unit: '',
    quantity: 1,
    unit_price: '',
    total_amount: '',
    date_completed: '',
    storage_location_id: '',
    folder_no: '',
  });

  const [locForm, setLocForm] = useState({
    location_type: 'desk_tray',
    location_code: '',
    zone_label: '',
    cabinet_no: '',
    shelf_no: '',
    box_no: '',
    description: '',
    max_capacity: 50,
  });

  const [logForm, setLogForm] = useState({
    borrower_name: '',
    action: 'checked_out',
    released_office: '',
    purpose: '',
  });

  const api = axios.create({
    baseURL: API_BASE,
    timeout: 8000,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    },
  });

  const handleApiError = (err, fallbackMsg) => {
    if (err.response?.status === 401) {
      localStorage.removeItem('docutrack_token');
      localStorage.removeItem('docutrack_user');
      setToken('');
      setUser(null);
      setAuthError('Your session expired. Please sign in again.');
      return 'Session expired. Please sign in again.';
    }
    if (err.code === 'ECONNABORTED' || !err.response) {
      setApiOffline(true);
      return `Request timed out or cannot connect to ${API_BASE}. Please check that XAMPP (Apache & MySQL) and "php artisan serve" are running.`;
    }
    setApiOffline(false);
    if (err.response?.data?.errors) {
      const firstErr = Object.values(err.response.data.errors).flat()[0];
      if (firstErr) return firstErr;
    }
    return err.response?.data?.message || fallbackMsg;
  };

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
      localStorage.setItem('docutrack_theme', 'dark');
    } else {
      root.classList.remove('dark');
      localStorage.setItem('docutrack_theme', 'light');
    }
  }, [darkMode]);

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const formattedClockTime = currentTime.toLocaleTimeString('en-PH', {
    hour: '2-digit',
    minute: '2-digit',
    ...(settings.show_seconds ? { second: '2-digit' } : {}),
    hour12: settings.time_format !== '24h',
  });

  const formattedClockDate = currentTime.toLocaleDateString('en-PH', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  const parseServerTimestamp = (raw) => {
    if (!raw) return null;
    const str = String(raw).trim();
    // Handle legacy MySQL datetime format ("YYYY-MM-DD HH:MM:SS") stored in UTC
    const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(str)
      ? `${str.replace(' ', 'T')}Z`
      : str;
    const d = new Date(normalized);
    return Number.isNaN(d.getTime()) ? null : d;
  };

  const formatArchivedTimestamp = (isoString, mode = 'full') => {
    if (!isoString) return 'N/A';
    const d = parseServerTimestamp(isoString);
    if (!d) return isoString;
    const timePart = d.toLocaleTimeString('en-PH', {
      hour: '2-digit',
      minute: '2-digit',
      ...(mode === 'full' && settings.show_seconds ? { second: '2-digit' } : {}),
      hour12: settings.time_format !== '24h',
    });
    if (mode === 'time') return timePart;
    const datePart = d.toLocaleDateString('en-PH', {
      month: 'short',
      day: 'numeric',
      ...(mode === 'full' ? { year: 'numeric' } : {}),
    });
    return `${datePart} • ${timePart}`;
  };

  const formatRelativeTime = (isoString) => {
    if (!isoString) return 'Just now';
    const d = parseServerTimestamp(isoString);
    if (!d) return String(isoString);
    const diffSec = Math.max(0, Math.floor((currentTime.getTime() - d.getTime()) / 1000));
    if (diffSec < 60) return 'Just now';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin} ${diffMin === 1 ? 'min' : 'mins'} ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr} ${diffHr === 1 ? 'hr' : 'hrs'} ago`;
    return formatArchivedTimestamp(isoString, 'short');
  };

  const pushActivityNotification = ({ title, type = 'success', category = 'Activity', actionType = null, targetId = null }) => {
    const newItem = {
      id: `activity-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title,
      type,
      category,
      actionType,
      targetId,
      createdAt: new Date().toISOString(),
    };
    setActivityNotifications((prev) => {
      const next = [newItem, ...prev].slice(0, 15);
      localStorage.setItem('docutrack_activity_notifs', JSON.stringify(next));
      return next;
    });
  };

  const clearActivityNotifications = () => {
    setActivityNotifications([]);
    localStorage.removeItem('docutrack_activity_notifs');
  };

  // Build real live notifications from database state + real-time actions
  const liveNotifications = (() => {
    const items = [];
    const warningThreshold = Number(settings.box_warning_threshold) || 80;

    // 1. Live Pending Role Account Approvals (Supply Head only)
    if (isAdmin) {
      usersList
        .filter((u) => !u.is_active)
        .forEach((u) => {
          items.push({
            id: `pending-user-${u.id}`,
            title: `${u.name} (${formatRoleLabel(u.role)}) is awaiting Supply Head approval.`,
            type: 'warning',
            category: 'Approval',
            actionType: 'users',
            targetId: u.id,
            createdAt: u.created_at,
          });
        });
    }

    // 1b. Live Pending Check-Out / Relocation / New Location Requests
    if (canManageRecords) {
      requestsList
        .filter((r) => r.status === 'pending')
        .slice(0, 8)
        .forEach((r) => {
          const typeLabel =
            r.type === 'checkout'
              ? `Check-Out Request (${r.document?.pr_number || 'Doc'})`
              : r.type === 'relocation'
              ? `Relocation Request (${r.document?.pr_number || 'Doc'})`
              : `New Location Request (${r.payload?.location_code || 'Box'})`;
          items.push({
            id: `pending-req-${r.id}`,
            title: `${r.requester?.name || 'Staff'} submitted ${typeLabel}.`,
            type: 'warning',
            category: 'Request',
            actionType: 'requests',
            targetId: r.id,
            createdAt: r.created_at,
          });
        });
    } else if (isStaff) {
      requestsList
        .filter((r) => r.status !== 'pending')
        .slice(0, 5)
        .forEach((r) => {
          items.push({
            id: `staff-req-${r.id}-${r.status}`,
            title: `Your check-out request for PR ${r.document?.pr_number || ''} was ${r.status}.`,
            type: r.status === 'approved' ? 'success' : 'alert',
            category: 'My Request',
            actionType: 'requests',
            targetId: r.id,
            createdAt: r.reviewed_at || r.updated_at,
          });
        });
    }

    // 2. Live Near-Full / Full Storage Box Alerts
    locations.forEach((loc) => {
      const used = loc.documents_count || 0;
      const max = loc.max_capacity || 50;
      const percent = Math.round((used / max) * 100);
      if (percent >= warningThreshold) {
        items.push({
          id: `box-warn-${loc.id}-${used}`,
          title: `Location ${loc.location_code}${loc.zone_label ? ` (${loc.zone_label})` : ''} is ${percent >= 100 ? 'full' : 'nearly full'} (${used}/${max} docs).`,
          type: 'alert',
          category: 'Storage',
          actionType: 'box',
          targetId: loc.id,
          createdAt: loc.updated_at || loc.created_at,
        });
      }
    });

    // 3. Live Checked-Out (Borrowed) Documents
    documents
      .filter((d) => d.physical_status === 'checked_out')
      .slice(0, 5)
      .forEach((doc) => {
        items.push({
          id: `doc-out-${doc.id}`,
          title: `PR ${doc.pr_number} / PO ${doc.po_number} is currently checked out.`,
          type: 'warning',
          category: 'Borrowed',
          actionType: 'document',
          targetId: doc.id,
          createdAt: doc.updated_at || doc.created_at,
        });
      });

    // 4. Real-Time Session Activity Notifications
    activityNotifications.forEach((act) => {
      items.push(act);
    });

    // 5. Recent Archived Documents from DB (up to 3, avoiding duplicates with recent activity)
    const activityDocIds = new Set(
      activityNotifications.filter((a) => a.actionType === 'document' && a.targetId).map((a) => a.targetId)
    );
    documents
      .filter((d) => !activityDocIds.has(d.id))
      .slice(0, 3)
      .forEach((doc) => {
        items.push({
          id: `doc-archived-${doc.id}`,
          title: `PR ${doc.pr_number} / PO ${doc.po_number} was archived in ${doc.storage_location?.location_code || 'archive'}.`,
          type: 'success',
          category: 'Archived',
          actionType: 'document',
          targetId: doc.id,
          createdAt: doc.created_at,
        });
      });

    return items
      .sort((a, b) => {
        const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        const safeA = Number.isNaN(timeA) ? 0 : timeA;
        const safeB = Number.isNaN(timeB) ? 0 : timeB;
        return safeB - safeA;
      })
      .map((item) => ({
        ...item,
        read: readNotifIds.includes(item.id),
        time: formatRelativeTime(item.createdAt),
      }));
  })();

  const unreadNotificationsCount = liveNotifications.filter((n) => !n.read).length;

  const markNotificationRead = (id) => {
    setReadNotifIds((prev) => {
      if (prev.includes(id)) return prev;
      const next = [...prev, id].slice(-200);
      localStorage.setItem('docutrack_read_notifs', JSON.stringify(next));
      return next;
    });
  };

  const markAllNotificationsRead = () => {
    const allIds = Array.from(new Set([...readNotifIds, ...liveNotifications.map((n) => n.id)])).slice(-200);
    setReadNotifIds(allIds);
    localStorage.setItem('docutrack_read_notifs', JSON.stringify(allIds));
  };

  const handleNotificationClick = (item) => {
    markNotificationRead(item.id);
    setOpenUtilityMenu(null);
    if (item.actionType === 'document' && item.targetId) {
      setActiveTab('documents');
      handleInspectDocument(item.targetId);
    } else if (item.actionType === 'box' && item.targetId) {
      setActiveTab('locations');
      handleInspectBox(item.targetId);
    } else if (item.actionType === 'users' && isAdmin) {
      setActiveTab('users');
      fetchUsers();
    } else if (item.actionType === 'requests') {
      setActiveTab('requests');
      fetchRequests();
    } else if (item.actionType === 'reports' && canViewReports) {
      setActiveTab('reports');
      fetchReports();
    } else if (item.actionType === 'settings') {
      setActiveTab('settings');
    }
  };

  useEffect(() => {
    axios
      .get(`${API_BASE}/settings/public`, { timeout: 6000, headers: { Accept: 'application/json' } })
      .then((res) => {
        if (res.data) {
          setSettings((prev) => {
            const merged = { ...prev, ...res.data };
            localStorage.setItem('docutrack_settings', JSON.stringify(merged));
            return merged;
          });
          setSettingsForm((prev) => ({ ...prev, ...res.data }));
        }
      })
      .catch(() => {});
  }, []);

  const fetchSettings = async () => {
    try {
      const res = await api.get('/settings');
      if (res.data) {
        const merged = { ...DEFAULT_SETTINGS, ...res.data };
        setSettings(merged);
        setSettingsForm(merged);
        localStorage.setItem('docutrack_settings', JSON.stringify(merged));
      }
    } catch {
      // Keep cached/default settings if backend is unreachable
    }
  };

  const handleUpdateMyPassword = async () => {
    setPasswordError('');
    setPasswordSuccess('');
    if (!passwordForm.current_password) {
      setPasswordError('Please enter your current password.');
      return;
    }
    if (!passwordForm.new_password || passwordForm.new_password.length < 6) {
      setPasswordError('New password must be at least 6 characters.');
      return;
    }
    if (passwordForm.new_password !== passwordForm.new_password_confirmation) {
      setPasswordError('New password and confirmation do not match.');
      return;
    }
    setPasswordSaving(true);
    try {
      const res = await api.put('/account/password', passwordForm);
      setPasswordForm({
        current_password: '',
        new_password: '',
        new_password_confirmation: '',
      });
      const successMsg = res.data?.message || 'Password changed successfully!';
      setPasswordSuccess(`${successMsg} Your new password is now active.`);
      showToast('success', successMsg);
      pushActivityNotification({
        title: 'Your account password was changed successfully.',
        type: 'success',
        category: 'Security',
        actionType: 'settings',
      });
    } catch (err) {
      const msg = handleApiError(err, 'Could not update password.');
      setPasswordError(msg);
      showToast('error', msg);
    } finally {
      setPasswordSaving(false);
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setSettingsSaving(true);
    try {
      if (user?.role === 'admin') {
        const cleanSettingsPayload = {
          ...settingsForm,
          default_box_capacity: Math.max(1, parseInt(String(settingsForm.default_box_capacity), 10) || 50),
          default_folder_capacity: Math.max(1, parseInt(String(settingsForm.default_folder_capacity), 10) || 10),
          box_warning_threshold: Math.min(100, Math.max(50, parseInt(String(settingsForm.box_warning_threshold), 10) || 80)),
          default_borrow_days: Math.max(1, parseInt(String(settingsForm.default_borrow_days), 10) || 7),
        };
        const res = await api.put('/settings', cleanSettingsPayload);
        const updated = { ...DEFAULT_SETTINGS, ...(res.data?.settings || cleanSettingsPayload) };
        setSettings(updated);
        setSettingsForm(updated);
        localStorage.setItem('docutrack_settings', JSON.stringify(updated));
        showToast('success', res.data?.message || 'General settings saved successfully!');
        pushActivityNotification({
          title: 'General system settings were updated.',
          type: 'success',
          category: 'Settings',
          actionType: 'settings',
        });
      } else {
        const updated = {
          ...settings,
          time_format: settingsForm.time_format,
          show_seconds: settingsForm.show_seconds,
          compact_table: settingsForm.compact_table,
        };
        setSettings(updated);
        setSettingsForm(updated);
        localStorage.setItem('docutrack_settings', JSON.stringify(updated));
        showToast('success', 'Display & clock preferences saved for this device.');
      }
    } catch (err) {
      showToast('error', handleApiError(err, 'Could not save general settings.'));
    } finally {
      setSettingsSaving(false);
    }
  };

  const handleResetSettings = async () => {
    setSettingsResetting(true);
    try {
      if (user?.role === 'admin') {
        const res = await api.post('/settings/reset');
        const restored = { ...DEFAULT_SETTINGS, ...(res.data?.settings || {}) };
        setSettings(restored);
        setSettingsForm(restored);
        localStorage.setItem('docutrack_settings', JSON.stringify(restored));
        showToast('success', res.data?.message || 'General settings restored to ZPPSU defaults.');
      } else {
        const restored = {
          ...settings,
          time_format: DEFAULT_SETTINGS.time_format,
          show_seconds: DEFAULT_SETTINGS.show_seconds,
          compact_table: DEFAULT_SETTINGS.compact_table,
        };
        setSettings(restored);
        setSettingsForm(restored);
        localStorage.setItem('docutrack_settings', JSON.stringify(restored));
        showToast('success', 'Display preferences reset to defaults.');
      }
    } catch (err) {
      showToast('error', handleApiError(err, 'Could not reset settings.'));
    } finally {
      setSettingsResetting(false);
    }
  };

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (utilityBarRef.current && !utilityBarRef.current.contains(e.target)) {
        setOpenUtilityMenu(null);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setOpenUtilityMenu(null);
        setHelpModal(null);
        return;
      }
      const tag = e.target?.tagName?.toLowerCase();
      const isTyping = tag === 'input' || tag === 'textarea' || tag === 'select';
      if (isTyping) return;

      if (e.key === '/' && token) {
        e.preventDefault();
        setActiveTab('documents');
        setTimeout(() => searchInputRef.current?.focus(), 0);
      } else if (e.altKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        setDarkMode((prev) => !prev);
      } else if (e.altKey && e.key.toLowerCase() === 's' && token) {
        e.preventDefault();
        setActiveTab('settings');
      } else if (e.altKey && e.key === '1' && token) {
        e.preventDefault();
        setActiveTab('documents');
      } else if (e.altKey && e.key === '2' && token) {
        e.preventDefault();
        setActiveTab('locations');
      } else if (e.altKey && e.key === '3' && token && user?.role === 'admin') {
        e.preventDefault();
        setActiveTab('users');
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [token, user?.role]);

  useEffect(() => {
    if (token) {
      fetchLocations();
      fetchDocuments();
      fetchSettings();
      fetchRequests();
      if (user?.role === 'admin' || user?.role === 'supply_officer') {
        fetchReports();
      }
      if (user?.role === 'admin') {
        fetchUsers();
        fetchBackupStatus();
      }
    }
  }, [token, statusFilter, user?.role]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setAuthError('');
    setAuthSuccess('');
    setAuthLoading(true);
    try {
      const res = await axios.post(`${API_BASE}/login`, { email, password }, {
        timeout: 8000,
        headers: { Accept: 'application/json' },
      });
      localStorage.setItem('docutrack_token', res.data.token);
      localStorage.setItem('docutrack_user', JSON.stringify(res.data.user));
      setToken(res.data.token);
      setUser(res.data.user);
      setApiOffline(false);
    } catch (err) {
      if (!err.response) {
        setAuthError(`Cannot reach API server at ${API_BASE}. Please make sure XAMPP (MySQL) and "php artisan serve" are running.`);
      } else {
        setAuthError(err.response?.data?.message || 'Unable to sign in.');
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    setAuthError('');
    setAuthSuccess('');
    setAuthLoading(true);
    try {
      const res = await axios.post(`${API_BASE}/register`, regForm, {
        timeout: 8000,
        headers: { Accept: 'application/json' },
      });
      setAuthSuccess(
        res.data?.message ||
          `Account created for ${formatRoleLabel(regForm.role)}! Please wait for the System Administrator to verify and approve your account before signing in.`
      );
      setEmail(regForm.email);
      setPassword(regForm.password);
      setRegForm({ name: '', email: '', role: 'supply_officer', password: '' });
      setAuthMode('login');
    } catch (err) {
      if (!err.response) {
        setAuthError(`Cannot reach API server at ${API_BASE}. Please make sure XAMPP (MySQL) and "php artisan serve" are running.`);
      } else if (err.response?.data?.errors) {
        const firstErr = Object.values(err.response.data.errors).flat()[0];
        setAuthError(firstErr || 'Registration failed.');
      } else {
        setAuthError(err.response?.data?.message || 'Registration failed.');
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await api.post('/logout');
    } catch (e) {}
    localStorage.removeItem('docutrack_token');
    localStorage.removeItem('docutrack_user');
    setToken('');
    setUser(null);
    setEmail('');
    setPassword('');
    setActiveTab('documents');
    setPublicView('landing');
  };

  const fetchUsers = async () => {
    setUsersLoading(true);
    try {
      const res = await api.get('/users');
      setApiOffline(false);
      setUsersList(res.data || []);
    } catch (err) {
      handleApiError(err, 'Failed to load user accounts.');
    } finally {
      setUsersLoading(false);
    }
  };

  // ==========================================
  // REQUESTS & APPROVALS HANDLERS
  // ==========================================
  const fetchRequests = async () => {
    setRequestsLoading(true);
    try {
      const res = await api.get('/requests');
      setApiOffline(false);
      setRequestsList(res.data || []);
    } catch (err) {
      handleApiError(err, 'Failed to load approval requests.');
    } finally {
      setRequestsLoading(false);
    }
  };

  const openCheckoutRequestModal = (doc) => {
    setFormError('');
    setCheckoutRequestDoc(doc);
    setCheckoutReqForm({
      request_type: 'checkout',
      borrower_name: user?.name || '',
      released_office: '',
      purpose: '',
    });
  };

  const handleSubmitCheckoutRequest = async (e) => {
    e.preventDefault();
    if (!checkoutRequestDoc) return;
    setFormError('');
    setFormSubmitting(true);
    const reqType = checkoutReqForm.request_type === 'release' ? 'release' : 'checkout';
    try {
      await api.post('/requests', {
        type: reqType,
        document_id: checkoutRequestDoc.id,
        borrower_name: checkoutReqForm.borrower_name,
        released_office: reqType === 'release' ? checkoutReqForm.released_office : undefined,
        purpose: checkoutReqForm.purpose,
      });
      showToast(
        'success',
        `${reqType === 'release' ? 'Release' : 'Check-out'} request submitted for PR ${checkoutRequestDoc.pr_number}. Awaiting Supply Officer approval.`
      );
      pushActivityNotification({
        title: `Submitted ${reqType === 'release' ? 'release' : 'check-out'} request for PR ${checkoutRequestDoc.pr_number}.`,
        type: 'warning',
        category: 'Request',
        actionType: 'requests',
      });
      setCheckoutRequestDoc(null);
      setCheckoutReqForm({ request_type: 'checkout', borrower_name: '', released_office: '', purpose: '' });
      fetchRequests();
    } catch (err) {
      setFormError(handleApiError(err, `Could not submit ${reqType === 'release' ? 'release' : 'check-out'} request.`));
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleSubmitRelocationRequest = async (e) => {
    e.preventDefault();
    setFormError('');
    setFormSubmitting(true);
    try {
      await api.post('/requests', {
        type: 'relocation',
        document_id: Number(relocReqForm.document_id),
        target_storage_location_id: Number(relocReqForm.target_storage_location_id),
        target_folder_no: '',
        purpose: relocReqForm.purpose,
      });
      showToast('success', 'Relocation request queued for approval.');
      setShowRelocReqModal(false);
      setRelocReqForm({ document_id: '', target_storage_location_id: '', target_folder_no: '', purpose: '' });
      fetchRequests();
    } catch (err) {
      setFormError(handleApiError(err, 'Could not submit relocation request.'));
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleSubmitNewLocationRequest = async (e) => {
    e.preventDefault();
    setFormError('');
    const parsedReqCap = parseInt(String(newLocReqForm.max_capacity).trim(), 10);
    if (!Number.isFinite(parsedReqCap) || parsedReqCap < 1 || parsedReqCap > 1000) {
      setFormError('Please enter a valid capacity number between 1 and 1000.');
      return;
    }
    const locType = newLocReqForm.location_type || 'archive_box';
    const payload =
      locType === 'archive_box'
        ? {
            type: 'new_location',
            location_type: 'archive_box',
            cabinet_no: newLocReqForm.cabinet_no.trim().toUpperCase(),
            shelf_no: newLocReqForm.shelf_no.trim().toUpperCase(),
            box_no: newLocReqForm.box_no.trim().toUpperCase(),
            description: newLocReqForm.description,
            max_capacity: parsedReqCap,
            purpose: newLocReqForm.purpose,
          }
        : {
            type: 'new_location',
            location_type: locType,
            location_code: newLocReqForm.location_code.trim().toUpperCase().replace(/\s+/g, '-'),
            zone_label: newLocReqForm.zone_label.trim(),
            shelf_no: newLocReqForm.shelf_no.trim(),
            description: newLocReqForm.description,
            max_capacity: parsedReqCap,
            purpose: newLocReqForm.purpose,
          };

    setFormSubmitting(true);
    try {
      await api.post('/requests', payload);
      showToast('success', `New ${getLocationTypeLabel(locType)} request queued for approval.`);
      setShowNewLocReqModal(false);
      setNewLocReqForm({
        location_type: 'desk_tray',
        location_code: '',
        zone_label: '',
        cabinet_no: '',
        shelf_no: '',
        box_no: '',
        description: '',
        max_capacity: Number(settings.default_box_capacity) || 50,
        purpose: '',
      });
      fetchRequests();
    } catch (err) {
      setFormError(handleApiError(err, 'Could not submit new location request.'));
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleProcessApproval = async (e) => {
    e.preventDefault();
    if (!reviewTarget) return;
    setFormError('');
    setFormSubmitting(true);
    try {
      const endpoint = `/requests/${reviewTarget.req.id}/${reviewTarget.mode}`;
      const res = await api.post(endpoint, { review_notes: reviewNotes });
      showToast('success', res.data?.message || `Request ${reviewTarget.mode === 'approve' ? 'approved' : 'rejected'}!`);
      pushActivityNotification({
        title: `${reviewTarget.mode === 'approve' ? 'Approved' : 'Rejected'} ${reviewTarget.req.type.replace('_', ' ')} request #${reviewTarget.req.id}.`,
        type: reviewTarget.mode === 'approve' ? 'success' : 'alert',
        category: 'Approval',
        actionType: 'requests',
      });
      setReviewTarget(null);
      setReviewNotes('');
      fetchRequests();
      fetchDocuments();
      fetchLocations();
      if (canViewReports) fetchReports();
    } catch (err) {
      setFormError(handleApiError(err, 'Could not process approval decision.'));
    } finally {
      setFormSubmitting(false);
    }
  };

  // ==========================================
  // REPORTS, AUDIT LOG & BACKUP HANDLERS
  // ==========================================
  const fetchReports = async () => {
    setReportLoading(true);
    try {
      const res = await api.get('/reports/overview');
      setApiOffline(false);
      setReportData(res.data || null);
    } catch (err) {
      if (err.response?.status !== 403) {
        handleApiError(err, 'Failed to load reports and audit log.');
      }
    } finally {
      setReportLoading(false);
    }
  };

  const downloadCsv = (filename, headers, rows) => {
    const escapeCell = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const csv = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const exportAuditCsv = () => {
    const logs = reportData?.audit_logs || [];
    downloadCsv(
      `docutrack-audit-log-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Date/Time', 'User', 'Role', 'Module', 'Action', 'Description'],
      logs.map((l) => [
        formatArchivedTimestamp(l.created_at, 'full'),
        l.user_name,
        formatRoleLabel(l.user_role),
        l.module,
        l.action,
        l.description,
      ])
    );
    showToast('success', 'Audit Log exported as CSV.');
  };

  const exportBorrowedCsv = () => {
    const borrowed = reportData?.borrowed_documents || [];
    downloadCsv(
      `docutrack-borrowed-documents-${new Date().toISOString().slice(0, 10)}.csv`,
      ['PR Number', 'PO Number', 'Particulars', 'Location', 'Borrower', 'Borrowed At', 'Days Out', 'Status', 'Purpose'],
      borrowed.map((b) => [
        b.pr_number,
        b.po_number,
        b.title_particulars,
        b.zone_label ? `${b.location_code} (${b.zone_label})` : b.location_code,
        b.borrower_name,
        formatArchivedTimestamp(b.borrowed_at, 'full'),
        b.days_out,
        b.is_overdue ? 'OVERDUE' : 'Active Borrow',
        b.purpose,
      ])
    );
    showToast('success', 'Borrowed Documents report exported as CSV.');
  };

  const exportReleasedCsv = () => {
    const released = reportData?.released_documents || [];
    downloadCsv(
      `docutrack-released-documents-${new Date().toISOString().slice(0, 10)}.csv`,
      ['PR Number', 'PO Number', 'Particulars', 'Last Location', 'Received By', 'Receiving Office', 'Released At', 'Remarks'],
      released.map((r) => [
        r.pr_number,
        r.po_number,
        r.title_particulars,
        r.zone_label ? `${r.location_code} (${r.zone_label})` : r.location_code,
        r.released_to,
        r.released_office || 'Unspecified',
        formatArchivedTimestamp(r.released_at, 'full'),
        r.release_remarks || '',
      ])
    );
    showToast('success', 'Released Documents report exported as CSV.');
  };

  const fetchBackupStatus = async () => {
    setBackupLoading(true);
    try {
      const res = await api.get('/backup/status');
      setBackupStatus(res.data || null);
    } catch {
      // Ignore for non-admins
    } finally {
      setBackupLoading(false);
    }
  };

  const handleExportBackup = async () => {
    setBackupExporting(true);
    try {
      const res = await api.get('/backup/export');
      const snapshot = res.data;
      const jsonStr = JSON.stringify(snapshot, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const a = document.createElement('a');
      a.href = url;
      a.download = `zppsu-docutrack-backup-${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      showToast('success', 'Full DocuTrack database backup downloaded successfully!');
      pushActivityNotification({
        title: 'Full database backup snapshot exported.',
        type: 'success',
        category: 'Backup',
        actionType: 'settings',
      });
      fetchSettings();
      fetchBackupStatus();
      fetchReports();
    } catch (err) {
      showToast('error', handleApiError(err, 'Failed to export database backup.'));
    } finally {
      setBackupExporting(false);
    }
  };

  const handleRestoreBackup = async (e) => {
    e.preventDefault();
    if (!restoreFile || !confirmRestore) return;
    setBackupRestoring(true);
    try {
      const fd = new FormData();
      fd.append('backup_file', restoreFile);
      const res = await api.post('/backup/restore', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      showToast('success', res.data?.message || 'Database restored successfully!');
      pushActivityNotification({
        title: 'Database was restored from a backup snapshot.',
        type: 'warning',
        category: 'Restore',
        actionType: 'reports',
      });
      setRestoreFile(null);
      setConfirmRestore(false);
      await Promise.all([fetchLocations(), fetchDocuments(), fetchSettings(), fetchUsers(), fetchRequests(), fetchReports(), fetchBackupStatus()]);
    } catch (err) {
      showToast('error', handleApiError(err, 'Failed to restore backup file.'));
    } finally {
      setBackupRestoring(false);
    }
  };

  const openAddUserModal = (defaultRole = 'supply_officer') => {
    setFormError('');
    setEditingUser(null);
    setUserForm({
      name: '',
      email: '',
      password: '',
      role: defaultRole,
      is_active: false,
    });
    setShowUserModal(true);
  };

  const openEditUserModal = (u) => {
    setFormError('');
    setEditingUser(u);
    setUserForm({
      name: u.name || '',
      email: u.email || '',
      password: '',
      role: u.role || 'supply_staff',
      is_active: Boolean(u.is_active),
    });
    setShowUserModal(true);
  };

  const handleSaveUser = async (e) => {
    e.preventDefault();
    setFormError('');
    setFormSubmitting(true);
    try {
      if (editingUser) {
        const payload = {
          name: userForm.name,
          email: userForm.email,
          role: userForm.role,
          is_active: userForm.is_active,
        };
        if (userForm.password.trim()) {
          payload.password = userForm.password;
        }
        await api.put(`/users/${editingUser.id}`, payload);
        showToast('success', `Account for ${userForm.name} (${formatRoleLabel(userForm.role)}) updated!`);
      } else {
        await api.post('/users', userForm);
        showToast(
          'success',
          userForm.is_active
            ? `Created & approved ${formatRoleLabel(userForm.role)} account (${userForm.name})!`
            : `Created ${formatRoleLabel(userForm.role)} account (${userForm.name}) pending verification.`
        );
      }
      setShowUserModal(false);
      setEditingUser(null);
      fetchUsers();
    } catch (err) {
      setFormError(handleApiError(err, 'Could not save user account.'));
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleToggleUserApproval = async (targetUser) => {
    try {
      const nextStatus = !targetUser.is_active;
      await api.put(`/users/${targetUser.id}`, { is_active: nextStatus });
      showToast(
        'success',
        nextStatus
          ? `Approved & verified ${targetUser.name} (${formatRoleLabel(targetUser.role)})! They can now sign in.`
          : `Deactivated ${targetUser.name}'s account.`
      );
      pushActivityNotification({
        title: nextStatus
          ? `Approved ${targetUser.name} (${formatRoleLabel(targetUser.role)}) account.`
          : `Revoked access for ${targetUser.name} (${formatRoleLabel(targetUser.role)}).`,
        type: nextStatus ? 'success' : 'warning',
        category: 'Accounts',
        actionType: 'users',
      });
      fetchUsers();
    } catch (err) {
      showToast('error', handleApiError(err, 'Could not update account approval status.'));
    }
  };

  const fetchLocations = async () => {
    try {
      const res = await api.get('/locations');
      setApiOffline(false);
      setLocations(res.data);
      if (res.data.length > 0) {
        setDocForm((prev) =>
          prev.storage_location_id ? prev : { ...prev, storage_location_id: res.data[0].id }
        );
      }
    } catch (err) {
      handleApiError(err, 'Failed to load storage boxes.');
    }
  };

  const fetchDocuments = async (searchQuery = search) => {
    setLoading(true);
    try {
      const res = await api.get('/documents', {
        params: { search: searchQuery, physical_status: statusFilter },
      });
      setApiOffline(false);
      setDocuments(res.data.data || []);
    } catch (err) {
      handleApiError(err, 'Failed to load documents.');
    } finally {
      setLoading(false);
    }
  };

  const handleInspectDocument = async (docId) => {
    try {
      const res = await api.get(`/documents/${docId}`);
      setInspectedDoc(res.data);
    } catch (err) {
      showToast('error', handleApiError(err, 'Could not load document details.'));
    }
  };

  const handleInspectBox = async (boxId) => {
    setBoxLoading(true);
    try {
      const res = await api.get(`/locations/${boxId}`);
      setInspectedBox(res.data);
    } catch (err) {
      showToast('error', handleApiError(err, 'Could not load box contents.'));
    } finally {
      setBoxLoading(false);
    }
  };

  const getNextSuggestedCode = (prefix) => {
    const existingSet = new Set(locations.map((l) => String(l.location_code || '').toUpperCase()));
    let num = 1;
    while (num < 1000) {
      const candidate = `${prefix}${String(num).padStart(2, '0')}`;
      if (!existingSet.has(candidate)) return candidate;
      num += 1;
    }
    return `${prefix}${num}`;
  };

  const openAddLocationModal = (defaultCabinet = '', defaultShelf = '', preferredType = '') => {
    setFormError('');
    setEditingLoc(null);
    const inferredType =
      preferredType === 'file_rack' || defaultCabinet === 'OPEN RACKS'
        ? 'file_rack'
        : selectedLocationType === 'file_rack'
          ? 'file_rack'
          : 'desk_tray';

    setLocForm({
      location_type: inferredType,
      location_code: getNextSuggestedCode(inferredType === 'file_rack' ? 'RCK-' : 'TBL-'),
      zone_label: '',
      cabinet_no: inferredType === 'file_rack' ? 'OPEN RACKS' : 'TABLES & DESKS',
      shelf_no: '',
      box_no: '',
      description: '',
      max_capacity: Number(settings.default_box_capacity) || 50,
    });
    setShowLocModal(true);
  };

  const openEditLocationModal = (loc) => {
    setFormError('');
    setEditingLoc(loc);
    const locType = getLocationType(loc);
    setLocForm({
      location_type: locType,
      location_code: loc.location_code || '',
      zone_label: loc.zone_label || '',
      cabinet_no: loc.cabinet_no || '',
      shelf_no: loc.shelf_no || '',
      box_no: loc.box_no || '',
      description: loc.description || '',
      max_capacity: loc.max_capacity || 50,
    });
    setShowLocModal(true);
  };

  const openAddDocumentModal = (defaultBoxId = null) => {
    setFormError('');
    setEditingDoc(null);
    setDocForm({
      pr_number: '',
      po_number: '',
      title_particulars: '',
      supplier_name: '',
      end_user_unit: '',
      quantity: 1,
      unit_price: '',
      total_amount: '',
      date_completed: '',
      storage_location_id: defaultBoxId || docForm.storage_location_id || locations[0]?.id || '',
      folder_no: '',
    });
    setShowDocModal(true);
    fetchLocations();
  };

  const openEditDocumentModal = (doc) => {
    setFormError('');
    setEditingDoc(doc);
    const qty = Math.max(1, Number(doc.quantity) || 1);
    const derivedUnitPrice =
      doc.unit_price !== null && doc.unit_price !== undefined && doc.unit_price !== ''
        ? doc.unit_price
        : doc.total_amount !== null && doc.total_amount !== undefined && doc.total_amount !== ''
        ? (Number(doc.total_amount) / qty).toFixed(2)
        : '';
    setDocForm({
      pr_number: doc.pr_number || '',
      po_number: doc.po_number || '',
      title_particulars: doc.title_particulars || '',
      supplier_name: doc.supplier_name || '',
      end_user_unit: doc.end_user_unit || '',
      quantity: qty,
      unit_price: derivedUnitPrice,
      total_amount: doc.total_amount ?? '',
      date_completed: doc.date_completed ? String(doc.date_completed).slice(0, 10) : '',
      storage_location_id: doc.storage_location_id || locations[0]?.id || '',
      folder_no: '',
    });
    setShowDocModal(true);
  };

  const updateDocPricing = (nextQuantityRaw, nextUnitPriceRaw) => {
    const qtyNum = Math.max(1, parseInt(nextQuantityRaw, 10) || 1);
    const hasUnitPrice = nextUnitPriceRaw !== '' && nextUnitPriceRaw !== null && !Number.isNaN(Number(nextUnitPriceRaw));
    const computedTotal = hasUnitPrice ? (qtyNum * Number(nextUnitPriceRaw)).toFixed(2) : '';
    setDocForm((prev) => ({
      ...prev,
      quantity: nextQuantityRaw === '' ? '' : qtyNum,
      unit_price: nextUnitPriceRaw,
      total_amount: computedTotal,
    }));
  };

  const escapeRegExp = (str) => String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  // Admin-Configurable Required Code Format Settings
  const enforceBoxFormat = settings.enforce_box_format !== false;
  const reqCabPrefix = (settings.cabinet_prefix || 'CAB-').trim().toUpperCase();
  const reqShlPrefix = (settings.shelf_prefix || 'SHL-').trim().toUpperCase();
  const reqBoxPrefix = (settings.box_prefix || 'BOX-').trim().toUpperCase();

  const enforcePrPoFormat = settings.enforce_pr_po_format !== false;
  const reqPrPrefix = (settings.pr_prefix || '').trim().toUpperCase();
  const reqPoPrefix = (settings.po_prefix || '').trim().toUpperCase();

  // Live Validation Checks for Tables, Desks & Open Racks
  const activeLocType = locForm.location_type === 'file_rack' ? 'file_rack' : 'desk_tray';
  const normalizedCab = activeLocType === 'file_rack' ? 'OPEN RACKS' : 'TABLES & DESKS';
  const normalizedShl = locForm.shelf_no.trim();
  const normalizedBox = (locForm.location_code || '').trim().toUpperCase().replace(/\s+/g, '-');
  const normalizedSimpleCode = normalizedBox;
  const trimmedZoneLabel = (locForm.zone_label || '').trim();

  const isCabValid = true;
  const isShlValid = true;
  const isBoxValid = true;
  const isSimpleCodeValid = /^[A-Z0-9_-]+$/.test(normalizedSimpleCode);
  const previewLocationCode = normalizedSimpleCode;

  const isDuplicateBoxCode = Boolean(
    previewLocationCode &&
      locations.some(
        (l) =>
          l.location_code?.toUpperCase() === previewLocationCode &&
          (!editingLoc || l.id !== editingLoc.id)
      )
  );
  const isLocFormValid = isSimpleCodeValid && trimmedZoneLabel.length > 0 && !isDuplicateBoxCode;

  const targetDocLocationId = Number(docForm.storage_location_id || locations[0]?.id || 0);
  const selectedDocBox = locations.find((l) => Number(l.id) === targetDocLocationId) || null;
  const isSelectedDocLocationActiveSurface = isActiveSurfaceLocation(selectedDocBox);
  const trimmedPr = docForm.pr_number.trim();
  const trimmedPo = docForm.po_number.trim();

  const isPrFormatValid =
    !enforcePrPoFormat ||
    !reqPrPrefix ||
    !trimmedPr ||
    new RegExp(`^${escapeRegExp(reqPrPrefix)}[A-Z0-9-]*\\d[A-Z0-9-]*$`).test(trimmedPr.toUpperCase());
  const isPoFormatValid =
    !enforcePrPoFormat ||
    !reqPoPrefix ||
    !trimmedPo ||
    new RegExp(`^${escapeRegExp(reqPoPrefix)}[A-Z0-9-]*\\d[A-Z0-9-]*$`).test(trimmedPo.toUpperCase());

  const isDuplicatePr = Boolean(
    trimmedPr &&
      documents.some(
        (d) =>
          d.pr_number?.trim().toLowerCase() === trimmedPr.toLowerCase() &&
          (!editingDoc || d.id !== editingDoc.id)
      )
  );
  const isDuplicatePo = Boolean(
    trimmedPo &&
      documents.some(
        (d) =>
          d.po_number?.trim().toLowerCase() === trimmedPo.toLowerCase() &&
          (!editingDoc || d.id !== editingDoc.id)
      )
  );

  const hasDocDuplicate = isDuplicatePr || isDuplicatePo;
  const hasDocFormatError = !isPrFormatValid || !isPoFormatValid;

  const handleCreateDocument = async (e) => {
    e.preventDefault();
    setFormError('');
    const targetLocationId = docForm.storage_location_id || locations[0]?.id;
    if (!targetLocationId) {
      setFormError('Please create a Table, Desk Tray, or Rack first before logging a document.');
      return;
    }

    if (!isPrFormatValid) {
      setFormError(`PR Number must follow the Admin-required code format starting with "${reqPrPrefix}" (e.g., ${reqPrPrefix}0142).`);
      return;
    }
    if (!isPoFormatValid) {
      setFormError(`PO Number must follow the Admin-required code format starting with "${reqPoPrefix}" (e.g., ${reqPoPrefix}0098).`);
      return;
    }

    if (isDuplicatePr) {
      setFormError(`Cannot save: PR Number "${trimmedPr}" already exists in the system.`);
      return;
    }
    if (isDuplicatePo) {
      setFormError(`Cannot save: PO Number "${trimmedPo}" already exists in the system.`);
      return;
    }

    setFormSubmitting(true);
    const cleanQty = Math.max(1, parseInt(docForm.quantity, 10) || 1);
    const computedTotal =
      docForm.unit_price !== '' && docForm.unit_price !== null && !Number.isNaN(Number(docForm.unit_price))
        ? (cleanQty * Number(docForm.unit_price)).toFixed(2)
        : docForm.total_amount;

    const payload = {
      pr_number: trimmedPr,
      po_number: trimmedPo,
      title_particulars: docForm.title_particulars,
      supplier_name: docForm.supplier_name,
      end_user_unit: docForm.end_user_unit,
      quantity: cleanQty,
      unit_price: docForm.unit_price !== '' && docForm.unit_price !== null ? docForm.unit_price : null,
      total_amount: computedTotal !== '' && computedTotal !== null ? computedTotal : null,
      date_completed: docForm.date_completed,
      storage_location_id: targetLocationId,
      folder_no: '',
    };

    try {
      if (editingDoc) {
        await api.put(`/documents/${editingDoc.id}`, payload);
        showToast('success', `Updated PR ${docForm.pr_number} / PO ${docForm.po_number} successfully!`);
        pushActivityNotification({
          title: `PR ${docForm.pr_number} / PO ${docForm.po_number} record was updated.`,
          type: 'success',
          category: 'Updated',
          actionType: 'document',
          targetId: editingDoc.id,
        });
      } else {
        const res = await api.post('/documents', payload);
        if (res.data) {
          setDocuments((prev) => [res.data, ...prev.filter((d) => d.id !== res.data.id)]);
        }
        setActiveTab('documents');
        showToast('success', `Recorded PR ${docForm.pr_number} / PO ${docForm.po_number} successfully!`);
        pushActivityNotification({
          title: `PR ${docForm.pr_number} / PO ${docForm.po_number} was recorded.`,
          type: 'success',
          category: 'Recorded',
          actionType: 'document',
          targetId: res.data?.id || null,
        });
      }

      setShowDocModal(false);
      setEditingDoc(null);
      setDocForm({
        pr_number: '', po_number: '', title_particulars: '', supplier_name: '',
        end_user_unit: '', quantity: 1, unit_price: '', total_amount: '', date_completed: '',
        storage_location_id: targetLocationId, folder_no: '',
      });
      fetchDocuments();
      fetchLocations();
      if (inspectedDoc && editingDoc && inspectedDoc.id === editingDoc.id) {
        handleInspectDocument(editingDoc.id);
      }
      if (inspectedBox) {
        handleInspectBox(inspectedBox.id);
      }
    } catch (err) {
      setFormError(handleApiError(err, editingDoc ? 'Error updating document.' : 'Error archiving document.'));
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleCreateLocation = async (e) => {
    e.preventDefault();
    setFormError('');

    if (activeLocType === 'archive_box') {
      if (!isCabValid) {
        setFormError(`Cabinet No. must strictly follow the Admin-required format "${reqCabPrefix}01" (prefix: ${reqCabPrefix}).`);
        return;
      }
      if (!isShlValid) {
        setFormError(`Shelf No. must strictly follow the Admin-required format "${reqShlPrefix}01" (prefix: ${reqShlPrefix}).`);
        return;
      }
      if (!isBoxValid) {
        setFormError(`Box No. must strictly follow the Admin-required format "${reqBoxPrefix}01" (prefix: ${reqBoxPrefix}).`);
        return;
      }
    } else {
      if (!isSimpleCodeValid) {
        setFormError('Location Code is required and must use letters, numbers, or dashes (e.g., TBL-01 or RCK-01).');
        return;
      }
      if (!trimmedZoneLabel) {
        setFormError(
          activeLocType === 'desk_tray'
            ? 'Please enter a Table / Desk Name (e.g., Supply Officer Table).'
            : 'Please enter a Rack / Organizer Name (e.g., Active FY 2026 Rack).'
        );
        return;
      }
    }

    if (isDuplicateBoxCode) {
      setFormError(`Cannot save location: Code ${previewLocationCode} already exists.`);
      return;
    }

    const parsedMaxCapacity = parseInt(String(locForm.max_capacity).trim(), 10);
    if (!Number.isFinite(parsedMaxCapacity) || parsedMaxCapacity < 1 || parsedMaxCapacity > 1000) {
      setFormError('Please enter a valid capacity number between 1 and 1000.');
      return;
    }

    const cleanLocPayload =
      activeLocType === 'archive_box'
        ? {
            location_type: 'archive_box',
            cabinet_no: normalizedCab,
            shelf_no: normalizedShl,
            box_no: normalizedBox,
            zone_label: trimmedZoneLabel || null,
            description: locForm.description,
            max_capacity: parsedMaxCapacity,
          }
        : {
            location_type: activeLocType,
            location_code: normalizedSimpleCode,
            zone_label: trimmedZoneLabel,
            shelf_no: locForm.shelf_no.trim(),
            description: locForm.description,
            max_capacity: parsedMaxCapacity,
          };

    setFormSubmitting(true);
    try {
      if (editingLoc) {
        const res = await api.put(`/locations/${editingLoc.id}`, cleanLocPayload);
        const updatedBox = res.data;
        setShowLocModal(false);
        setEditingLoc(null);
        setLocForm({
          location_type: 'desk_tray',
          location_code: '',
          zone_label: '',
          cabinet_no: '',
          shelf_no: '',
          box_no: '',
          description: '',
          max_capacity: 50,
        });
        setLocations((prev) => prev.map((l) => (l.id === updatedBox.id ? updatedBox : l)));
        showToast('success', `${getLocationTypeLabel(getLocationType(updatedBox))} ${updatedBox.location_code} updated successfully!`);
        pushActivityNotification({
          title: `Location ${updatedBox.location_code} was updated.`,
          type: 'success',
          category: 'Storage',
          actionType: 'box',
          targetId: updatedBox.id,
        });
        fetchLocations();
        fetchDocuments();
        if (inspectedBox && inspectedBox.id === updatedBox.id) {
          handleInspectBox(updatedBox.id);
        }
      } else {
        const res = await api.post('/locations', cleanLocPayload);
        const createdBox = res.data;
        setShowLocModal(false);
        setLocForm({
          location_type: 'desk_tray',
          location_code: '',
          zone_label: '',
          cabinet_no: '',
          shelf_no: '',
          box_no: '',
          description: '',
          max_capacity: 50,
        });
        setLocations((prev) => [...prev, createdBox]);
        setDocForm((prev) => ({
          ...prev,
          storage_location_id: prev.storage_location_id || createdBox.id,
        }));
        setActiveTab('locations');
        showToast('success', `${getLocationTypeLabel(getLocationType(createdBox))} ${createdBox.location_code} created successfully!`);
        pushActivityNotification({
          title: `New ${getLocationTypeLabel(getLocationType(createdBox))} ${createdBox.location_code} was added.`,
          type: 'success',
          category: 'Storage',
          actionType: 'box',
          targetId: createdBox.id,
        });
        fetchLocations();
      }
    } catch (err) {
      setFormError(handleApiError(err, editingLoc ? 'Error updating location.' : 'Error creating location.'));
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setFormError('');
    setFormSubmitting(true);
    try {
      if (deleteTarget.type === 'box') {
        const deletedBox = deleteTarget.item;
        await api.delete(`/locations/${deletedBox.id}`, {
          params: forceDeleteBox ? { force: 1 } : {},
        });
        const remainingLocations = locations.filter((l) => l.id !== deletedBox.id);
        setLocations(remainingLocations);

        if (selectedCabinet && !remainingLocations.some((l) => l.cabinet_no === selectedCabinet)) {
          setSelectedCabinet('');
          setSelectedShelf('');
        } else if (selectedShelf && !remainingLocations.some((l) => l.shelf_no === selectedShelf)) {
          setSelectedShelf('');
        }
        if (docCabinetFilter && !remainingLocations.some((l) => l.cabinet_no === docCabinetFilter)) {
          setDocCabinetFilter('');
        }
        if (Number(docForm.storage_location_id) === Number(deletedBox.id)) {
          setDocForm((prev) => ({ ...prev, storage_location_id: remainingLocations[0]?.id || '' }));
        }

        showToast('success', `Storage Box ${deletedBox.location_code} deleted permanently.`);
        pushActivityNotification({
          title: `Storage Box ${deletedBox.location_code} was deleted.`,
          type: 'alert',
          category: 'Storage',
        });
        if (inspectedBox && inspectedBox.id === deletedBox.id) {
          setInspectedBox(null);
        }
        setDeleteTarget(null);
        setForceDeleteBox(false);
        await fetchLocations();
        if (forceDeleteBox) {
          await fetchDocuments();
        }
      } else if (deleteTarget.type === 'document') {
        await api.delete(`/documents/${deleteTarget.item.id}`);
        showToast('success', `Deleted PR ${deleteTarget.item.pr_number} / PO ${deleteTarget.item.po_number}.`);
        pushActivityNotification({
          title: `Deleted PR ${deleteTarget.item.pr_number} / PO ${deleteTarget.item.po_number}.`,
          type: 'alert',
          category: 'Deleted',
        });
        if (inspectedDoc && inspectedDoc.id === deleteTarget.item.id) {
          setInspectedDoc(null);
        }
        setDeleteTarget(null);
        fetchDocuments();
        fetchLocations();
        if (inspectedBox) {
          handleInspectBox(inspectedBox.id);
        }
      } else if (deleteTarget.type === 'user') {
        await api.delete(`/users/${deleteTarget.item.id}`);
        showToast('success', `Removed account for ${deleteTarget.item.name} (${formatRoleLabel(deleteTarget.item.role)}).`);
        pushActivityNotification({
          title: `Removed account for ${deleteTarget.item.name} (${formatRoleLabel(deleteTarget.item.role)}).`,
          type: 'alert',
          category: 'Accounts',
          actionType: 'users',
        });
        setDeleteTarget(null);
        fetchUsers();
      }
    } catch (err) {
      setFormError(handleApiError(err, 'Could not complete delete operation.'));
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleCreateLog = async (e) => {
    e.preventDefault();
    setFormError('');
    setFormSubmitting(true);
    try {
      await api.post(`/documents/${selectedDocForLog.id}/logs`, {
        ...logForm,
        logged_at: new Date().toISOString(),
      });
      const updatedDocId = selectedDocForLog.id;
      const loggedPr = selectedDocForLog.pr_number;
      const loggedBorrower = logForm.borrower_name;
      const isCheckout = logForm.action === 'checked_out';
      const isRelease = logForm.action === 'released';
      const actionLabel = isRelease
        ? `Released to ${loggedBorrower}${logForm.released_office ? ` (${logForm.released_office})` : ''}`
        : isCheckout
          ? 'Checked Out'
          : isActiveSurfaceLocation(selectedDocForLog.storage_location)
            ? 'Returned to Desk / Table'
            : 'Returned to Archive';
      setSelectedDocForLog(null);
      setLogForm({ borrower_name: '', action: 'checked_out', released_office: '', purpose: '' });
      showToast('success', `PR ${loggedPr} marked as ${actionLabel}.`);
      pushActivityNotification({
        title: isRelease
          ? `PR ${loggedPr} was officially released to ${loggedBorrower}${logForm.released_office ? ` (${logForm.released_office})` : ''}.`
          : isCheckout
            ? `PR ${loggedPr} was checked out by ${loggedBorrower}.`
            : `PR ${loggedPr} was returned / received back (${loggedBorrower}).`,
        type: isCheckout ? 'warning' : 'success',
        category: isRelease ? 'Released' : isCheckout ? 'Borrowed' : 'Returned',
        actionType: 'document',
        targetId: updatedDocId,
      });
      fetchDocuments();
      if (canViewReports) fetchReports();
      if (inspectedDoc && inspectedDoc.id === updatedDocId) {
        handleInspectDocument(updatedDocId);
      }
      if (inspectedBox) {
        handleInspectBox(inspectedBox.id);
      }
    } catch (err) {
      setFormError(handleApiError(err, 'Error logging movement.'));
    } finally {
      setFormSubmitting(false);
    }
  };

  const onDeskCount = documents.filter((d) => d.physical_status === 'on_desk' || d.physical_status === 'in_archive').length;
  const inArchiveCount = 0;
  const checkedOutCount = documents.filter((d) => d.physical_status === 'checked_out').length;
  const releasedCount = documents.filter((d) => d.physical_status === 'released').length;
  const deskLocationsCount = locations.filter((l) => getLocationType(l) === 'desk_tray').length;
  const rackLocationsCount = locations.filter((l) => getLocationType(l) === 'file_rack').length;
  const boxLocationsCount = 0;
  const pendingUsersCount = usersList.filter((u) => !u.is_active).length;
  const pendingRequestsCount = requestsList.filter((r) => r.status === 'pending').length;
  const hasPendingCheckoutForDoc = (docId) =>
    requestsList.some(
      (r) =>
        (r.type === 'checkout' || r.type === 'release') &&
        r.status === 'pending' &&
        Number(r.document_id) === Number(docId)
    );
  const filteredRequests = requestsList.filter((r) => {
    if (requestStatusFilter && r.status !== requestStatusFilter) return false;
    if (requestTypeFilter && r.type !== requestTypeFilter) return false;
    return true;
  });

  // Derived Cabinets/Zones, Shelves/Trays & Grouped Holding Locations
  const uniqueCabinets = Array.from(new Set(locations.map((l) => l.cabinet_no).filter(Boolean))).sort((a, b) => {
    const rank = (name) => (name === 'TABLES & DESKS' ? 0 : name === 'OPEN RACKS' ? 1 : 2);
    if (rank(a) !== rank(b)) return rank(a) - rank(b);
    return a.localeCompare(b, undefined, { numeric: true });
  });

  const availableShelves = Array.from(
    new Set(
      locations
        .filter((l) => (!selectedLocationType || getLocationType(l) === selectedLocationType) && (!selectedCabinet || l.cabinet_no === selectedCabinet))
        .map((l) => l.shelf_no)
        .filter(Boolean)
    )
  ).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  const filteredLocations = locations.filter((loc) => {
    if (selectedLocationType && getLocationType(loc) !== selectedLocationType) return false;
    if (selectedCabinet && loc.cabinet_no !== selectedCabinet) return false;
    if (selectedShelf && loc.shelf_no !== selectedShelf) return false;
    const used = loc.documents_count || 0;
    const max = loc.max_capacity || 50;
    if (boxOccupancyFilter === 'available' && used >= max) return false;
    if (boxOccupancyFilter === 'empty' && used > 0) return false;
    if (boxOccupancyFilter === 'full' && used < max) return false;
    if (boxSearch.trim()) {
      const q = boxSearch.toLowerCase();
      const matchCode = loc.location_code?.toLowerCase().includes(q);
      const matchDesc = loc.description?.toLowerCase().includes(q);
      const matchBox = loc.box_no?.toLowerCase().includes(q);
      const matchZone = loc.zone_label?.toLowerCase().includes(q);
      const matchShelf = loc.shelf_no?.toLowerCase().includes(q);
      if (!matchCode && !matchDesc && !matchBox && !matchZone && !matchShelf) return false;
    }
    return true;
  });

  const groupedByCabinet = uniqueCabinets
    .filter((cab) => !selectedCabinet || cab === selectedCabinet)
    .map((cab) => {
      const cabBoxes = filteredLocations.filter((l) => l.cabinet_no === cab);
      const shelves = Array.from(new Set(cabBoxes.map((l) => l.shelf_no))).sort((a, b) =>
        a.localeCompare(b, undefined, { numeric: true })
      );
      const totalFolders = cabBoxes.reduce((sum, b) => sum + (b.documents_count || 0), 0);
      const sortedItems = [...cabBoxes].sort((a, b) =>
        String(a.location_code || a.box_no || '').localeCompare(
          String(b.location_code || b.box_no || ''),
          undefined,
          { numeric: true }
        )
      );
      return {
        cabinet_no: cab,
        totalBoxes: cabBoxes.length,
        totalFolders,
        items: sortedItems,
        shelves: shelves.map((sh) => ({
          shelf_no: sh,
          boxes: cabBoxes
            .filter((b) => b.shelf_no === sh)
            .sort((a, b) => a.box_no.localeCompare(b.box_no, undefined, { numeric: true })),
        })),
      };
    })
    .filter((group) => group.totalBoxes > 0);

  const displayedDocuments = docCabinetFilter
    ? documents.filter((d) => String(d.storage_location_id) === String(docCabinetFilter))
    : documents;

  // ==========================================
  // ZPPSU SUPPLY SECTION LANDING & AUTH VIEWS
  // ==========================================
  if (!token && publicView === 'landing') {
    return (
      <LandingPage
        settings={settings}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((prev) => !prev)}
        onOpenLogin={() => {
          setEmail('');
          setPassword('');
          setAuthError('');
          setAuthSuccess('');
          setAuthMode('login');
          setPublicView('auth');
        }}
        onOpenRegister={() => {
          setAuthError('');
          setAuthSuccess('');
          setAuthMode('register');
          setPublicView('auth');
        }}
        onSelectRoleLogin={() => {
          setEmail('');
          setPassword('');
          setAuthError('');
          setAuthSuccess('');
          setAuthMode('login');
          setPublicView('auth');
        }}
      />
    );
  }

  if (!token) {
    return (
      <div className="min-h-screen w-full bg-gradient-to-br from-[#3b0202] via-[#5c0606] to-[#2a0101] dark:from-[#120404] dark:via-[#220505] dark:to-[#0c0a0a] flex flex-col items-center justify-center p-4 gap-3 transition-colors">
        <div className="w-full max-w-md flex items-center justify-start">
          <button
            type="button"
            onClick={() => {
              setAuthError('');
              setPublicView('landing');
            }}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-200 hover:text-amber-300 transition cursor-pointer"
          >
            <ArrowLeft size={14} /> Back to Home
          </button>
        </div>
        <div className="bg-white dark:bg-[#1c1919] rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border-2 border-amber-500/80 transition-colors">
          {/* Top Maroon & Gold Institutional Banner */}
          <div className="bg-gradient-to-r from-[#5c0606] via-[#7a0000] to-[#5c0606] px-6 py-5 text-center border-b-4 border-amber-500">
            <img
              src="/zppsu-logo.png"
              alt="ZPPSU Official Seal"
              className="w-20 h-20 mx-auto object-contain drop-shadow-md mb-2"
            />
            <div className="text-[11px] font-bold uppercase tracking-widest text-amber-300">
              Zamboanga Peninsula Polytechnic State University
            </div>
            <div className="text-xl font-extrabold text-white mt-0.5 tracking-tight">
              ZPPSU Supply Section
            </div>
            <div className="inline-block bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[11px] font-semibold px-3 py-0.5 rounded-full mt-1.5">
              DocuTrack • PR & PO Archival Locator
            </div>
          </div>

          {/* Auth Mode Switcher */}
          <div className="grid grid-cols-2 bg-stone-100 dark:bg-[#252020] p-1.5 border-b border-stone-200 dark:border-stone-700">
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                setAuthError('');
              }}
              className={`py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                authMode === 'login'
                  ? 'bg-[#7a0000] text-amber-300 shadow-xs'
                  : 'text-slate-600 dark:text-stone-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('register');
                setAuthError('');
                setAuthSuccess('');
              }}
              className={`py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                authMode === 'register'
                  ? 'bg-[#7a0000] text-amber-300 shadow-xs'
                  : 'text-slate-600 dark:text-stone-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Create Role Account
            </button>
          </div>

          <div className="p-6">
            {authError && (
              <div className="bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs p-3 rounded-lg mb-4 font-medium">
                {authError}
              </div>
            )}

            {authSuccess && (
              <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-600/60 text-amber-900 dark:text-amber-200 text-xs p-3.5 rounded-lg mb-4 font-medium">
                <div className="font-bold text-[#7a0000] dark:text-amber-300 mb-0.5">Pending Admin Verification</div>
                {authSuccess}
              </div>
            )}

            {authMode === 'login' ? (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-stone-300 mb-1">Email Address</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full border border-slate-300 dark:border-stone-600 rounded-lg px-3.5 py-2.5 text-sm text-slate-900 dark:text-stone-100 bg-white dark:bg-[#151212] focus:outline-none focus:ring-2 focus:ring-[#7a0000] dark:focus:ring-amber-500 focus:border-[#7a0000]"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-stone-300 mb-1">Password</label>
                  <div className="relative">
                    <input
                      type={showLoginPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full border border-slate-300 dark:border-stone-600 rounded-lg pl-3.5 pr-10 py-2.5 text-sm text-slate-900 dark:text-stone-100 bg-white dark:bg-[#151212] focus:outline-none focus:ring-2 focus:ring-[#7a0000] dark:focus:ring-amber-500 focus:border-[#7a0000]"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowLoginPassword((prev) => !prev)}
                      aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                      title={showLoginPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:text-stone-400 dark:hover:text-stone-200 transition cursor-pointer"
                    >
                      {showLoginPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={authLoading}
                  className="w-full bg-[#7a0000] hover:bg-[#5c0606] text-amber-300 border border-amber-500/60 font-bold py-2.5 rounded-lg text-sm shadow-md transition cursor-pointer"
                >
                  {authLoading ? 'Signing in...' : 'Sign In to ZPPSU Supply Portal'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleRegister} className="space-y-3.5">
                <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-600/50 rounded-lg p-2.5 text-[11px] text-amber-900 dark:text-amber-200">
                  <strong>Admin Verification Required:</strong> New accounts for <strong>Supply Officer</strong> and{' '}
                  <strong>Supply Staff</strong> require approval by the System Administrator before sign-in is enabled.
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-stone-300 mb-1">Full Name *</label>
                  <input
                    type="text"
                    placeholder="e.g., Maria Santos"
                    value={regForm.name}
                    onChange={(e) => setRegForm({ ...regForm, name: e.target.value })}
                    className="w-full border border-slate-300 dark:border-stone-600 rounded-lg px-3.5 py-2 text-sm text-slate-900 dark:text-stone-100 bg-white dark:bg-[#151212] focus:outline-none focus:ring-2 focus:ring-[#7a0000] dark:focus:ring-amber-500"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-stone-300 mb-1">Specific Role *</label>
                  <select
                    value={regForm.role}
                    onChange={(e) => setRegForm({ ...regForm, role: e.target.value })}
                    className="w-full border border-slate-300 dark:border-stone-600 rounded-lg px-3.5 py-2 text-sm text-slate-900 dark:text-stone-100 bg-white dark:bg-[#151212] focus:outline-none focus:ring-2 focus:ring-[#7a0000] dark:focus:ring-amber-500"
                  >
                    <option value="supply_officer">Supply Officer</option>
                    <option value="supply_staff">Supply Staff</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-stone-300 mb-1">Email Address *</label>
                  <input
                    type="email"
                    placeholder="e.g., officer2@docutrack.local"
                    value={regForm.email}
                    onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                    className="w-full border border-slate-300 dark:border-stone-600 rounded-lg px-3.5 py-2 text-sm text-slate-900 dark:text-stone-100 bg-white dark:bg-[#151212] focus:outline-none focus:ring-2 focus:ring-[#7a0000] dark:focus:ring-amber-500"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-stone-300 mb-1">Password (min. 6 characters) *</label>
                  <input
                    type="password"
                    minLength={6}
                    placeholder="••••••••"
                    value={regForm.password}
                    onChange={(e) => setRegForm({ ...regForm, password: e.target.value })}
                    className="w-full border border-slate-300 dark:border-stone-600 rounded-lg px-3.5 py-2 text-sm text-slate-900 dark:text-stone-100 bg-white dark:bg-[#151212] focus:outline-none focus:ring-2 focus:ring-[#7a0000] dark:focus:ring-amber-500"
                    required
                  />
                </div>

                <button
                  type="submit"
                  disabled={authLoading}
                  className="w-full bg-[#7a0000] hover:bg-[#5c0606] text-amber-300 border border-amber-500/60 font-bold py-2.5 rounded-lg text-sm shadow-md transition cursor-pointer"
                >
                  {authLoading ? 'Submitting Request...' : 'Submit Account for Admin Approval'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ==========================================
  // FULL-WIDTH RESPONSIVE WORKSPACE
  // ==========================================
  return (
    <div className="min-h-screen w-full bg-stone-50 dark:bg-[#121010] text-slate-900 dark:text-stone-100 flex flex-col transition-colors">
      {/* Full-Width Top Navigation Bar (ZPPSU Maroon & Gold) */}
      <header className="sticky top-0 z-30 w-full bg-gradient-to-r from-[#4a0404] via-[#6b0808] to-[#4a0404] dark:from-[#260303] dark:via-[#3e0505] dark:to-[#260303] text-white px-4 sm:px-6 xl:px-8 py-2.5 sm:py-3 shadow-md border-b-4 border-amber-500">
        <div className="w-full flex items-center justify-between gap-3 xl:gap-4">
          {/* Left: Brand Identity + Desktop Nav */}
          <div className="flex items-center gap-5 min-w-0">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <img
                src="/zppsu-logo.png"
                alt="ZPPSU Logo"
                className="w-9 h-9 sm:w-11 sm:h-11 object-contain drop-shadow shrink-0"
              />
              <div className="min-w-0">
                <div className="text-[8.5px] sm:text-[10px] font-bold uppercase tracking-tight sm:tracking-wider text-amber-300 leading-snug">
                  {settings.institution_name}
                </div>
                <div className="font-extrabold text-sm sm:text-lg leading-tight text-white flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5 sm:mt-0">
                  <span>{settings.office_name}</span>
                  <span className="inline-block text-[10px] sm:text-[11px] font-bold bg-amber-500 text-[#4a0404] px-1.5 sm:px-2 py-0.5 rounded shrink-0">
                    DocuTrack
                  </span>
                </div>
                <div className="hidden sm:block text-[11px] text-amber-100/80 truncate">{settings.system_subtitle}</div>
              </div>
            </div>

            {/* Desktop Inline Navigation (xl+) */}
            <nav className="hidden xl:flex items-center gap-1 bg-[#380202]/80 border border-amber-500/30 p-1 rounded-lg">
              <button
                onClick={() => setActiveTab('documents')}
                className={`px-2.5 py-1.5 rounded-md text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                  activeTab === 'documents'
                    ? 'bg-amber-500 text-[#3b0202] shadow-xs'
                    : 'text-amber-100/80 hover:text-white'
                }`}
              >
                PR & PO Locator
              </button>
              <button
                onClick={() => setActiveTab('locations')}
                className={`px-2.5 py-1.5 rounded-md text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                  activeTab === 'locations'
                    ? 'bg-amber-500 text-[#3b0202] shadow-xs'
                    : 'text-amber-100/80 hover:text-white'
                }`}
              >
                Tables &amp; Trays ({locations.length})
              </button>
              <button
                onClick={() => {
                  setActiveTab('requests');
                  fetchRequests();
                }}
                className={`px-2.5 py-1.5 rounded-md text-xs font-bold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  activeTab === 'requests'
                    ? 'bg-amber-500 text-[#3b0202] shadow-xs'
                    : 'text-amber-100/80 hover:text-white'
                }`}
              >
                <ClipboardList size={13} />
                <span>{isStaff ? 'My Requests' : isOfficer ? 'Approvals' : 'Requests'}</span>
                {pendingRequestsCount > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                      activeTab === 'requests'
                        ? 'bg-[#7a0000] text-amber-300'
                        : 'bg-amber-400 text-[#3b0202]'
                    }`}
                  >
                    {pendingRequestsCount}
                  </span>
                )}
              </button>
              {canViewReports && (
                <button
                  onClick={() => {
                    setActiveTab('reports');
                    fetchReports();
                  }}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-bold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                    activeTab === 'reports'
                      ? 'bg-amber-500 text-[#3b0202] shadow-xs'
                      : 'text-amber-100/80 hover:text-white'
                  }`}
                >
                  <BarChart3 size={13} />
                  <span>Reports &amp; Audit</span>
                </button>
              )}
              {isAdmin && (
                <button
                  onClick={() => {
                    setActiveTab('users');
                    fetchUsers();
                  }}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-bold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                    activeTab === 'users'
                      ? 'bg-amber-500 text-[#3b0202] shadow-xs'
                      : 'text-amber-100/80 hover:text-white'
                  }`}
                >
                  <Users size={13} />
                  <span>Accounts</span>
                  {pendingUsersCount > 0 && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                        activeTab === 'users'
                          ? 'bg-[#7a0000] text-amber-300'
                          : 'bg-amber-400 text-[#3b0202]'
                      }`}
                    >
                      {pendingUsersCount}
                    </span>
                  )}
                </button>
              )}
            </nav>
          </div>

          {/* Right: Desktop Actions + User OR Mobile Hamburger Button */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Desktop Action Controls (xl+) */}
            <div className="hidden xl:flex items-center gap-2">
              {canManageRecords ? (
                <>
                  <button
                    onClick={() => openAddLocationModal()}
                    className="flex items-center justify-center gap-1.5 bg-[#380202] hover:bg-[#2a0101] text-amber-200 px-3 py-2 rounded-lg text-xs font-semibold border border-amber-500/40 transition cursor-pointer whitespace-nowrap"
                  >
                    <Layers size={14} className="text-amber-400" /> + Location
                  </button>
                  <button
                    onClick={() => openAddDocumentModal()}
                    className="flex items-center justify-center gap-1.5 bg-amber-500 hover:bg-amber-400 text-[#3b0202] px-3 py-2 rounded-lg text-xs font-extrabold shadow-xs transition cursor-pointer whitespace-nowrap"
                  >
                    <Plus size={15} strokeWidth={2.5} /> Record PR / PO
                  </button>
                </>
              ) : (
                <span className="inline-flex items-center gap-1.5 bg-[#380202] text-amber-200 border border-amber-500/40 px-3 py-1.5 rounded-lg text-[11px] font-bold">
                  <Eye size={13} className="text-amber-400" /> Search &amp; Request Access
                </span>
              )}
              <div className="h-5 w-px bg-amber-500/30 mx-0.5" />
              <div className="flex flex-col items-end leading-tight">
                <span className="text-xs font-bold text-white">{user?.name}</span>
                <span className="text-[10px] font-bold text-amber-300 uppercase tracking-wider">
                  {formatRoleShort(user?.role)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPasswordError('');
                  setSettingsSection('password');
                  setActiveTab('settings');
                }}
                title="Change My Password"
                className="inline-flex p-2 rounded-lg bg-[#380202] hover:bg-amber-500 text-amber-200 hover:text-[#3b0202] border border-amber-500/30 transition cursor-pointer"
              >
                <Lock size={15} />
              </button>
              <button
                onClick={handleLogout}
                title="Logout"
                className="inline-flex p-2 rounded-lg bg-[#380202] hover:bg-red-700 text-amber-200 hover:text-white border border-amber-500/30 transition cursor-pointer"
              >
                <LogOut size={15} />
              </button>
            </div>

            {/* Mobile & Tablet Hamburger Menu Button (< xl) */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label="Toggle navigation menu"
              aria-expanded={mobileMenuOpen}
              className="xl:hidden relative inline-flex items-center justify-center p-2 rounded-lg bg-[#380202] hover:bg-[#2a0101] text-amber-300 border border-amber-500/40 transition cursor-pointer"
            >
              {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
              {!mobileMenuOpen && (pendingRequestsCount > 0 || (isAdmin && pendingUsersCount > 0)) && (
                <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-400 ring-2 ring-[#5c0606]" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile & Tablet Collapsible Hamburger Drawer (< xl) */}
        {mobileMenuOpen && (
          <div className="xl:hidden utility-popover-enter mt-3 pt-3 border-t border-amber-500/30 space-y-3">
            {/* Signed-In User Card */}
            <div className="flex items-center justify-between gap-2 bg-[#380202]/90 border border-amber-500/30 rounded-xl px-3.5 py-2.5">
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-white truncate">{user?.name}</div>
                <div className="text-[10px] font-bold text-amber-300 uppercase tracking-wider">
                  {formatRoleLabel(user?.role)}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setPasswordError('');
                    setSettingsSection('password');
                    navigateFromMobileMenu('settings');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-[#3b0202] text-xs font-bold cursor-pointer"
                >
                  <Lock size={12} /> Password
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    handleLogout();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-700/90 hover:bg-red-600 text-white text-xs font-bold cursor-pointer"
                >
                  <LogOut size={13} /> Logout
                </button>
              </div>
            </div>

            {/* Navigation Links */}
            <nav className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => navigateFromMobileMenu('documents')}
                className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  activeTab === 'documents'
                    ? 'bg-amber-500 text-[#3b0202]'
                    : 'bg-[#380202]/70 text-amber-100 hover:bg-[#380202]'
                }`}
              >
                <span className="flex items-center gap-2">
                  <FileText size={14} /> PR &amp; PO Locator
                </span>
                <ChevronRight size={14} className="opacity-70" />
              </button>

              <button
                type="button"
                onClick={() => navigateFromMobileMenu('locations')}
                className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  activeTab === 'locations'
                    ? 'bg-amber-500 text-[#3b0202]'
                    : 'bg-[#380202]/70 text-amber-100 hover:bg-[#380202]'
                }`}
              >
                <span className="flex items-center gap-2">
                  <Layers size={14} /> Tables &amp; Trays ({locations.length})
                </span>
                <ChevronRight size={14} className="opacity-70" />
              </button>

              <button
                type="button"
                onClick={() => navigateFromMobileMenu('requests', fetchRequests)}
                className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  activeTab === 'requests'
                    ? 'bg-amber-500 text-[#3b0202]'
                    : 'bg-[#380202]/70 text-amber-100 hover:bg-[#380202]'
                }`}
              >
                <span className="flex items-center gap-2">
                  <ClipboardList size={14} />
                  {isStaff ? 'My Requests' : isOfficer ? 'Approvals' : 'Requests'}
                </span>
                {pendingRequestsCount > 0 ? (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                      activeTab === 'requests' ? 'bg-[#7a0000] text-amber-300' : 'bg-amber-400 text-[#3b0202]'
                    }`}
                  >
                    {pendingRequestsCount} Pending
                  </span>
                ) : (
                  <ChevronRight size={14} className="opacity-70" />
                )}
              </button>

              {canViewReports && (
                <button
                  type="button"
                  onClick={() => navigateFromMobileMenu('reports', fetchReports)}
                  className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                    activeTab === 'reports'
                      ? 'bg-amber-500 text-[#3b0202]'
                      : 'bg-[#380202]/70 text-amber-100 hover:bg-[#380202]'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <BarChart3 size={14} /> Reports &amp; Audit
                  </span>
                  <ChevronRight size={14} className="opacity-70" />
                </button>
              )}

              {isAdmin && (
                <button
                  type="button"
                  onClick={() => navigateFromMobileMenu('users', fetchUsers)}
                  className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                    activeTab === 'users'
                      ? 'bg-amber-500 text-[#3b0202]'
                      : 'bg-[#380202]/70 text-amber-100 hover:bg-[#380202]'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <Users size={14} /> Accounts &amp; Roles
                  </span>
                  {pendingUsersCount > 0 ? (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                        activeTab === 'users' ? 'bg-[#7a0000] text-amber-300' : 'bg-amber-400 text-[#3b0202]'
                      }`}
                    >
                      {pendingUsersCount} Pending
                    </span>
                  ) : (
                    <ChevronRight size={14} className="opacity-70" />
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => navigateFromMobileMenu('settings', () => setSettingsForm(settings))}
                className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  activeTab === 'settings'
                    ? 'bg-amber-500 text-[#3b0202]'
                    : 'bg-[#380202]/70 text-amber-100 hover:bg-[#380202]'
                }`}
              >
                <span className="flex items-center gap-2">
                  <Settings size={14} /> General Settings
                </span>
                <ChevronRight size={14} className="opacity-70" />
              </button>
            </nav>

            {/* Quick Action Buttons inside Hamburger Menu */}
            {canManageRecords && (
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    openAddLocationModal();
                  }}
                  className="flex items-center justify-center gap-1.5 bg-[#380202] hover:bg-[#2a0101] text-amber-200 py-2.5 rounded-xl text-xs font-bold border border-amber-500/40 cursor-pointer"
                >
                  <Layers size={14} className="text-amber-400" /> + Location
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    openAddDocumentModal();
                  }}
                  className="flex items-center justify-center gap-1.5 bg-amber-500 hover:bg-amber-400 text-[#3b0202] py-2.5 rounded-xl text-xs font-extrabold cursor-pointer"
                >
                  <Plus size={15} strokeWidth={2.5} /> Record PR / PO
                </button>
              </div>
            )}
          </div>
        )}
      </header>

      {/* Main Edge-to-Edge Content Container */}
      <main className="w-full flex-1 px-3 sm:px-6 xl:px-8 py-4 sm:py-5 space-y-4 sm:space-y-5">
        {/* Page Title & Right-Aligned Utility Bar: Scan QR • System Status • Notifications • Time • Date • Dark Mode • Settings • Help */}
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-extrabold tracking-tight text-[#7a0000] dark:text-amber-400 leading-tight">
              {activeTab === 'settings'
                ? 'General Settings & Maintenance'
                : activeTab === 'requests'
                ? isStaff
                  ? 'My Requests (Check-Out, Relocation & New Boxes)'
                  : 'Requests & Approvals Queue'
                : activeTab === 'reports'
                ? 'Reports, Borrowed Oversight & Audit Log'
                : activeTab === 'users'
                ? 'User Accounts & Role Management'
                : settings.archive_heading}
            </h1>
            <p className="text-xs text-slate-500 dark:text-stone-400 mt-0.5">
              {activeTab === 'settings'
                ? 'Configure system identity, archival defaults, display preferences, security policies, and database backups.'
                : activeTab === 'requests'
                ? isStaff
                  ? 'Submit and track your check-out, document relocation, and new storage box requests.'
                  : 'Review and approve or reject Supply Staff check-out requests, document relocations, and new storage box requests.'
                : activeTab === 'reports'
                ? 'Monitor borrowed documents, cabinet utilization, and complete system audit trails.'
                : activeTab === 'users'
                ? 'Manage Supply Head, Supply Officer, and Supply Staff accounts and approvals.'
                : settings.archive_description}
            </p>
          </div>

          <div
            ref={utilityBarRef}
            className="w-full lg:w-auto flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center sm:justify-end gap-2 bg-white dark:bg-[#1c1919] border border-stone-200 dark:border-stone-700/80 px-2.5 py-2 sm:py-1.5 rounded-xl shadow-2xs transition-colors"
          >
            {/* Mobile Row 1 / Flattened on sm+ */}
            <div className="flex items-center justify-between gap-2 sm:contents">
              <div className="flex items-center gap-1.5 sm:contents">
                {/* 1. System Status Indicator + Popover */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setOpenUtilityMenu((prev) => (prev === 'status' ? null : 'status'))}
                title="View system health and service status"
                aria-expanded={openUtilityMenu === 'status'}
                aria-haspopup="true"
                className={`inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  apiOffline
                    ? 'bg-red-50 dark:bg-red-500/15 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-500/25'
                    : 'bg-emerald-50/80 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100/80 dark:hover:bg-emerald-500/20'
                }`}
              >
                <span className="relative flex h-2 w-2 shrink-0">
                  {!apiOffline && (
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-60" />
                  )}
                  <span
                    className={`relative inline-flex rounded-full h-2 w-2 ${
                      apiOffline ? 'bg-red-500' : 'bg-emerald-500'
                    }`}
                  />
                </span>
                <span className="whitespace-nowrap">
                  <span className="hidden sm:inline">System </span>
                  {apiOffline ? 'Offline' : 'Online'}
                </span>
              </button>

              {openUtilityMenu === 'status' && (
                <div className="utility-popover-enter fixed left-3 right-3 sm:absolute sm:left-0 sm:right-auto mt-2 sm:w-72 bg-white dark:bg-[#1c1919] rounded-xl border border-stone-200 dark:border-stone-700 shadow-xl z-40 overflow-hidden">
                  <div className="bg-gradient-to-r from-[#5c0606] to-[#7a0000] dark:from-[#2f0303] dark:to-[#4a0505] px-3.5 py-2.5 border-b-2 border-amber-500 flex items-center justify-between">
                    <span className="text-xs font-bold text-amber-200">System Health &amp; Diagnostics</span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        apiOffline
                          ? 'bg-red-500/20 text-red-200 border border-red-400/40'
                          : 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
                      }`}
                    >
                      {apiOffline ? 'Offline' : 'Operational'}
                    </span>
                  </div>
                  <div className="p-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between py-1 border-b border-stone-100 dark:border-stone-800">
                      <span className="text-slate-500 dark:text-stone-400 flex items-center gap-1.5">
                        <Database size={13} className="text-[#7a0000] dark:text-amber-400" />
                        Database
                      </span>
                      <span
                        className={`font-bold ${
                          apiOffline ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {apiOffline ? 'Disconnected' : 'Connected'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-1 border-b border-stone-100 dark:border-stone-800">
                      <span className="text-slate-500 dark:text-stone-400 flex items-center gap-1.5">
                        <HardDrive size={13} className="text-[#7a0000] dark:text-amber-400" />
                        Storage
                      </span>
                      <span className="font-bold text-emerald-600 dark:text-emerald-400">
                        Available ({locations.length} {locations.length === 1 ? 'Box' : 'Boxes'})
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-1 border-b border-stone-100 dark:border-stone-800">
                      <span className="text-slate-500 dark:text-stone-400 flex items-center gap-1.5">
                        <Clock size={13} className="text-[#7a0000] dark:text-amber-400" />
                        Last Backup
                      </span>
                      <span className="font-semibold text-slate-800 dark:text-stone-200 text-right">
                        {settings.last_backup_at
                          ? formatArchivedTimestamp(settings.last_backup_at, 'short')
                          : 'Not yet backed up'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-1">
                      <span className="text-slate-500 dark:text-stone-400 flex items-center gap-1.5">
                        <ShieldCheck size={13} className="text-[#7a0000] dark:text-amber-400" />
                        System Status
                      </span>
                      <span
                        className={`font-bold ${
                          apiOffline ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {apiOffline ? 'API Unreachable' : 'All Services Online'}
                      </span>
                    </div>
                  </div>
                </div>
              )}
                </div>
              </div>

              <div className="hidden sm:block h-4 w-px bg-stone-200 dark:bg-stone-700" />

              <div className="flex items-center gap-2 sm:contents">
                {/* 2. Notifications Bell + Unread Badge + Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenUtilityMenu((prev) => (prev === 'notifications' ? null : 'notifications'))}
                title={
                  unreadNotificationsCount > 0
                    ? `Notifications (${unreadNotificationsCount} unread)`
                    : 'Notifications (All read)'
                }
                aria-label="Notifications"
                aria-expanded={openUtilityMenu === 'notifications'}
                aria-haspopup="true"
                className={`relative p-1.5 rounded-lg transition cursor-pointer ${
                  openUtilityMenu === 'notifications'
                    ? 'bg-amber-50 dark:bg-amber-500/20 text-[#7a0000] dark:text-amber-300'
                    : 'text-slate-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 hover:text-[#7a0000] dark:hover:text-amber-300'
                }`}
              >
                <Bell size={15} />
                {unreadNotificationsCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[#7a0000] dark:bg-amber-500 text-amber-200 dark:text-[#3b0202] text-[10px] font-extrabold flex items-center justify-center leading-none shadow-xs ring-2 ring-white dark:ring-[#1c1919]">
                    {unreadNotificationsCount}
                  </span>
                )}
              </button>

              {openUtilityMenu === 'notifications' && (
                <div className="utility-popover-enter fixed left-3 right-3 sm:absolute sm:left-auto sm:right-0 mt-2 sm:w-80 bg-white dark:bg-[#1c1919] rounded-xl border border-stone-200 dark:border-stone-700 shadow-xl z-40 overflow-hidden">
                  <div className="bg-gradient-to-r from-[#5c0606] to-[#7a0000] dark:from-[#2f0303] dark:to-[#4a0505] px-3.5 py-2.5 border-b-2 border-amber-500 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-amber-200">Notifications</span>
                      {unreadNotificationsCount > 0 && (
                        <span className="bg-amber-500 text-[#3b0202] text-[10px] font-extrabold px-1.5 py-0.5 rounded-full">
                          {unreadNotificationsCount} new
                        </span>
                      )}
                    </div>
                    {unreadNotificationsCount > 0 && (
                      <button
                        type="button"
                        onClick={markAllNotificationsRead}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-200 hover:text-white transition cursor-pointer"
                      >
                        <CheckCheck size={12} />
                        Mark all as read
                      </button>
                    )}
                  </div>

                  <div className="max-h-80 overflow-y-auto divide-y divide-stone-100 dark:divide-stone-800">
                    {liveNotifications.length === 0 ? (
                      <div className="px-4 py-8 text-center text-xs text-slate-400 dark:text-stone-400">
                        No notifications yet. Archive a PR/PO or add a storage box to see live updates here.
                      </div>
                    ) : (
                      liveNotifications.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleNotificationClick(item)}
                          className={`w-full text-left px-3.5 py-2.5 flex items-start gap-2.5 transition cursor-pointer ${
                            item.read
                              ? 'bg-white dark:bg-[#1c1919] hover:bg-stone-50 dark:hover:bg-[#252020]'
                              : 'bg-amber-50/50 dark:bg-amber-500/10 hover:bg-amber-50 dark:hover:bg-amber-500/15'
                          }`}
                        >
                          <div
                            className={`mt-0.5 p-1.5 rounded-lg shrink-0 ${
                              item.type === 'success'
                                ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                : item.type === 'alert'
                                ? 'bg-red-50 dark:bg-red-500/15 text-red-600 dark:text-red-400'
                                : 'bg-amber-100 dark:bg-amber-500/20 text-[#7a0000] dark:text-amber-300'
                            }`}
                          >
                            {item.type === 'success' ? (
                              <CheckCircle2 size={13} />
                            ) : item.type === 'alert' ? (
                              <AlertTriangle size={13} />
                            ) : (
                              <FileText size={13} />
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-start justify-between gap-2">
                              <p
                                className={`text-xs leading-snug ${
                                  item.read
                                    ? 'text-slate-600 dark:text-stone-300 font-medium'
                                    : 'text-slate-900 dark:text-stone-100 font-semibold'
                                }`}
                              >
                                {item.title}
                              </p>
                              {!item.read && (
                                <span className="w-2 h-2 rounded-full bg-[#7a0000] dark:bg-amber-400 mt-1 shrink-0" />
                              )}
                            </div>
                            <div className="flex items-center justify-between gap-2 mt-1">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-[#7a0000]/80 dark:text-amber-400/80">
                                {item.category || 'System'}
                              </span>
                              <span className="text-[10px] text-slate-400 dark:text-stone-400 tabular-nums">
                                {item.time}
                              </span>
                            </div>
                          </div>
                        </button>
                      ))
                    )}
                  </div>

                  <div className="px-3.5 py-2 bg-stone-50 dark:bg-[#252020] border-t border-stone-100 dark:border-stone-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-stone-400">
                    <span>
                      {unreadNotificationsCount === 0
                        ? 'All notifications are up to date.'
                        : `${liveNotifications.length} live alert${liveNotifications.length === 1 ? '' : 's'}`}
                    </span>
                    {activityNotifications.length > 0 && (
                      <button
                        type="button"
                        onClick={clearActivityNotifications}
                        className="text-[11px] font-semibold text-[#7a0000] dark:text-amber-400 hover:underline cursor-pointer"
                      >
                        Clear activity
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="hidden sm:block h-4 w-px bg-stone-200 dark:bg-stone-700" />

            {/* 3. Current Time & Date */}
            <div className="flex items-center gap-2.5 px-1">
              <div className="flex items-center gap-1.5" title="Current Local Time">
                <Clock size={14} className="text-[#7a0000] dark:text-amber-400 shrink-0" />
                <span className="text-xs font-extrabold text-[#7a0000] dark:text-amber-300 tabular-nums tracking-wide whitespace-nowrap">
                  {formattedClockTime}
                </span>
              </div>

              <div className="h-3.5 w-px bg-stone-200 dark:bg-stone-700 hidden sm:block" />

                <div className="hidden sm:flex items-center gap-1.5" title="Current Date">
                  <Calendar size={13} className="text-slate-400 dark:text-stone-400 shrink-0" />
                  <span className="text-xs font-medium text-slate-600 dark:text-stone-300 whitespace-nowrap">
                    {formattedClockDate}
                  </span>
                </div>
              </div>
            </div>
          </div>

            <div className="hidden sm:block h-4 w-px bg-stone-200 dark:bg-stone-700" />

            {/* Mobile Row 2 (Balanced Theme + Settings/Help) / Flattened on sm+ */}
            <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-stone-100 dark:border-stone-800 sm:contents sm:pt-0 sm:border-0">
              <div className="flex items-center gap-2 sm:contents">
                {/* 4. Dark Mode Toggle (Simple White/Dark Pill Switch) */}
                <button
                  type="button"
                  role="switch"
                  aria-checked={darkMode}
                  onClick={() => setDarkMode((prev) => !prev)}
                  title={darkMode ? 'Switch to Light Mode (Alt+D)' : 'Switch to Dark Mode (Alt+D)'}
                  aria-label={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full border transition-colors cursor-pointer shrink-0 ${
                    darkMode
                      ? 'bg-stone-800 border-amber-500/60'
                      : 'bg-stone-200 border-stone-300'
                  }`}
                >
                  <span
                    className={`inline-flex h-4 w-4 items-center justify-center rounded-full shadow-xs transition-transform ${
                      darkMode
                        ? 'translate-x-5.5 bg-amber-400 text-[#3b0202]'
                        : 'translate-x-1 bg-white text-amber-600'
                    }`}
                  >
                    {darkMode ? <Moon size={10} /> : <Sun size={10} />}
                  </span>
                </button>
                <span className="sm:hidden text-[11px] font-semibold text-slate-500 dark:text-stone-400">
                  {darkMode ? 'Dark Mode' : 'Light Mode'}
                </span>
              </div>

              <div className="hidden sm:block h-4 w-px bg-stone-200 dark:bg-stone-700" />

              <div className="flex items-center gap-1 sm:contents">
                {/* 5. General Settings Button */}
                <button
                  type="button"
                  onClick={() => {
                    setOpenUtilityMenu(null);
                    if (activeTab === 'settings') {
                      setActiveTab('documents');
                    } else {
                      setSettingsForm(settings);
                      setActiveTab('settings');
                    }
                  }}
                  title="General Settings (Alt+S)"
                  aria-label="General Settings"
                  className={`inline-flex items-center gap-1 px-2 sm:p-1.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                    activeTab === 'settings'
                      ? 'bg-[#7a0000] text-amber-300 shadow-xs'
                      : 'text-slate-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 hover:text-[#7a0000] dark:hover:text-amber-300'
                  }`}
                >
                  <Settings size={14} />
                  <span className="sm:hidden">Settings</span>
                </button>

                {/* 6. Help / Guide Dropdown */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setOpenUtilityMenu((prev) => (prev === 'help' ? null : 'help'))}
                    title="Help, System Guide & Shortcuts"
                    aria-label="Help and System Guide"
                    aria-expanded={openUtilityMenu === 'help'}
                    aria-haspopup="true"
                    className={`inline-flex items-center gap-1 px-2 sm:p-1.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                      openUtilityMenu === 'help'
                        ? 'bg-amber-50 dark:bg-amber-500/20 text-[#7a0000] dark:text-amber-300'
                        : 'text-slate-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 hover:text-[#7a0000] dark:hover:text-amber-300'
                    }`}
                  >
                    <HelpCircle size={14} />
                    <span className="sm:hidden">Help</span>
                  </button>

              {openUtilityMenu === 'help' && (
                <div className="utility-popover-enter fixed left-3 right-3 sm:absolute sm:left-auto sm:right-0 mt-2 sm:w-56 bg-white dark:bg-[#1c1919] rounded-xl border border-stone-200 dark:border-stone-700 shadow-xl z-40 overflow-hidden py-1">
                  <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-stone-500 border-b border-stone-100 dark:border-stone-800">
                    Help &amp; Resources
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenUtilityMenu(null);
                      setHelpModal('guide');
                    }}
                    className="w-full px-3 py-2 text-left text-xs font-semibold text-slate-700 dark:text-stone-200 hover:bg-amber-50 dark:hover:bg-amber-500/15 hover:text-[#7a0000] dark:hover:text-amber-300 flex items-center gap-2.5 transition cursor-pointer"
                  >
                    <BookOpen size={14} className="text-[#7a0000] dark:text-amber-400" />
                    System Guide
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenUtilityMenu(null);
                      setHelpModal('shortcuts');
                    }}
                    className="w-full px-3 py-2 text-left text-xs font-semibold text-slate-700 dark:text-stone-200 hover:bg-amber-50 dark:hover:bg-amber-500/15 hover:text-[#7a0000] dark:hover:text-amber-300 flex items-center gap-2.5 transition cursor-pointer"
                  >
                    <Keyboard size={14} className="text-[#7a0000] dark:text-amber-400" />
                    Keyboard Shortcuts
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenUtilityMenu(null);
                      setHelpModal('about');
                    }}
                    className="w-full px-3 py-2 text-left text-xs font-semibold text-slate-700 dark:text-stone-200 hover:bg-amber-50 dark:hover:bg-amber-500/15 hover:text-[#7a0000] dark:hover:text-amber-300 flex items-center gap-2.5 transition cursor-pointer"
                  >
                    <Info size={14} className="text-[#7a0000] dark:text-amber-400" />
                    About DocuTrack
                  </button>
                </div>
              )}
                </div>
              </div>
            </div>
          </div>
        </div>
        {/* API Offline Warning Banner */}
        {apiOffline && (
          <div className="bg-red-50 dark:bg-red-950/50 border-l-4 border-red-600 p-4 rounded-xl flex flex-wrap items-center justify-between gap-3 shadow-xs">
            <div className="text-xs text-red-800 dark:text-red-200">
              <strong className="font-bold block text-sm text-red-900 dark:text-red-100">Backend API Server Unreachable ({API_BASE})</strong>
              Make sure XAMPP MySQL is running and the Laravel API server is started (<code className="bg-red-100 dark:bg-red-900/60 px-1.5 py-0.5 rounded font-mono">php artisan serve</code> inside <code className="bg-red-100 dark:bg-red-900/60 px-1.5 py-0.5 rounded font-mono">docutrack-api</code>).
            </div>
            <button
              onClick={() => {
                fetchLocations();
                fetchDocuments();
              }}
              className="bg-red-700 hover:bg-red-800 text-white px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer"
            >
              Retry Connection
            </button>
          </div>
        )}

        {/* Toast Notification Banner */}
        {notification && (
          <div
            className={`p-3.5 rounded-xl border flex items-center justify-between text-xs font-semibold shadow-xs ${
              notification.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200'
                : 'bg-red-50 dark:bg-red-950/50 border-red-300 dark:border-red-700 text-red-900 dark:text-red-200'
            }`}
          >
            <span>{notification.message}</span>
            <button onClick={() => setNotification(null)} className="text-slate-500 dark:text-stone-400 hover:text-slate-800 dark:hover:text-white cursor-pointer">
              <X size={15} />
            </button>
          </div>
        )}
        {/* Compact Responsive Summary Bar */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
          <div className="bg-white dark:bg-[#1c1919] px-3.5 py-3 sm:px-5 sm:py-4 rounded-xl border border-stone-200 dark:border-stone-700/80 border-l-4 border-l-[#7a0000] dark:border-l-amber-500 shadow-2xs flex items-center justify-between gap-2 transition-colors">
            <div className="min-w-0">
              <div className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-stone-400 truncate">Total PR &amp; PO</div>
              <div className="text-xl sm:text-2xl font-bold text-[#7a0000] dark:text-amber-400 mt-0.5">{documents.length}</div>
              <div className="text-[10px] text-slate-400 dark:text-stone-400 truncate mt-0.5">
                Logged in DocuTrack
              </div>
            </div>
            <div className="bg-red-50 dark:bg-red-950/60 text-[#7a0000] dark:text-amber-400 p-2 sm:p-2.5 rounded-lg shrink-0">
              <FileText size={18} />
            </div>
          </div>

          <div className="bg-white dark:bg-[#1c1919] px-3.5 py-3 sm:px-5 sm:py-4 rounded-xl border border-stone-200 dark:border-stone-700/80 border-l-4 border-l-sky-600 shadow-2xs flex items-center justify-between gap-2 transition-colors">
            <div className="min-w-0">
              <div className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-stone-400 truncate">On Desk / Ready</div>
              <div className="text-xl sm:text-2xl font-bold text-sky-600 dark:text-sky-400 mt-0.5">{onDeskCount}</div>
              <div className="text-[10px] text-slate-400 dark:text-stone-400 truncate mt-0.5">
                Ready on Table or Rack
              </div>
            </div>
            <div className="bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 p-2 sm:p-2.5 rounded-lg shrink-0">
              <CheckCircle2 size={18} />
            </div>
          </div>

          <div className="bg-white dark:bg-[#1c1919] px-3.5 py-3 sm:px-5 sm:py-4 rounded-xl border border-stone-200 dark:border-stone-700/80 border-l-4 border-l-amber-500 shadow-2xs flex items-center justify-between gap-2 transition-colors">
            <div className="min-w-0">
              <div className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-stone-400 truncate">Borrowed / Released</div>
              <div className="text-xl sm:text-2xl font-bold text-amber-600 dark:text-amber-400 mt-0.5">{checkedOutCount + releasedCount}</div>
              <div className="text-[10px] text-slate-400 dark:text-stone-400 truncate mt-0.5">
                {checkedOutCount} Borrowed • {releasedCount} Released
              </div>
            </div>
            <div className="bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 p-2 sm:p-2.5 rounded-lg shrink-0">
              <Clock size={18} />
            </div>
          </div>

          <div
            onClick={() => navigateFromMobileMenu('locations')}
            className="bg-white dark:bg-[#1c1919] px-3.5 py-3 sm:px-5 sm:py-4 rounded-xl border border-stone-200 dark:border-stone-700/80 border-l-4 border-l-amber-600 shadow-2xs flex items-center justify-between gap-2 cursor-pointer hover:border-[#7a0000] dark:hover:border-amber-400 transition"
          >
            <div className="min-w-0">
              <div className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-stone-400 truncate">Tables &amp; Trays</div>
              <div className="text-xl sm:text-2xl font-bold text-[#7a0000] dark:text-amber-400 mt-0.5">{locations.length}</div>
              <div className="text-[10px] text-slate-400 dark:text-stone-400 truncate mt-0.5">
                {deskLocationsCount} Tables • {rackLocationsCount} Racks
              </div>
            </div>
            <div className="bg-amber-50 dark:bg-amber-950/60 text-[#7a0000] dark:text-amber-400 p-2 sm:p-2.5 rounded-lg shrink-0">
              <Layers size={18} />
            </div>
          </div>
        </div>

        {/* Scroll Anchor so Mobile Hamburger selections jump directly to active section */}
        <div ref={tabContentRef} className="scroll-mt-20 space-y-4 sm:space-y-5 min-h-[78vh] md:min-h-0">
        {/* ========================================== */}
        {/* TAB 1: PR & PO LOCATOR TABLE               */}
        {/* ========================================== */}
        {activeTab === 'documents' && (
          <>
            <div className="bg-white dark:bg-[#1c1919] p-4 sm:p-5 rounded-2xl border border-stone-200 dark:border-stone-700/80 border-t-[3px] border-t-[#7a0000] dark:border-t-amber-500 shadow-xs flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-3 transition-colors">
              <form
                onSubmit={(e) => { e.preventDefault(); fetchDocuments(search); }}
                className="flex-1 flex gap-2"
              >
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-2.5 text-slate-400 dark:text-stone-500" size={16} />
                  <input
                    ref={searchInputRef}
                    type="text"
                    placeholder="Search PR No., PO No., Supplier, Receiver, Office, or Unit..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="w-full pl-9 pr-4 py-2 bg-stone-50 dark:bg-[#151212] border border-stone-200 dark:border-stone-700 rounded-lg text-sm text-slate-900 dark:text-stone-100 placeholder:text-slate-400 dark:placeholder:text-stone-500 focus:bg-white dark:focus:bg-[#151212] focus:outline-none focus:ring-2 focus:ring-[#7a0000] dark:focus:ring-amber-500"
                  />
                </div>
                <button
                  type="submit"
                  className="bg-[#7a0000] hover:bg-[#5c0606] text-amber-300 px-4 py-2 rounded-lg text-xs font-bold transition cursor-pointer"
                >
                  Search
                </button>
              </form>

              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <select
                  value={docCabinetFilter}
                  onChange={(e) => setDocCabinetFilter(e.target.value)}
                  className="w-full sm:w-auto bg-stone-100 dark:bg-[#252020] border border-stone-200 dark:border-stone-700 rounded-lg px-3 py-2 sm:py-1.5 text-xs font-semibold text-slate-700 dark:text-stone-200 focus:outline-none focus:ring-2 focus:ring-[#7a0000] dark:focus:ring-amber-500 cursor-pointer"
                >
                  <option value="">All Tables &amp; Trays ({locations.length})</option>
                  {locations.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {loc.zone_label ? `${loc.location_code} — ${loc.zone_label}` : loc.location_code}
                    </option>
                  ))}
                </select>

                <div className="grid grid-cols-4 sm:flex items-center gap-1 bg-stone-100 dark:bg-[#252020] p-1 rounded-lg w-full sm:w-auto">
                  {[
                    { label: 'All', value: '' },
                    { label: 'On Desk', value: 'on_desk' },
                    { label: 'Borrowed', value: 'checked_out' },
                    { label: 'Released', value: 'released' },
                  ].map((tab) => (
                    <button
                      key={tab.label}
                      onClick={() => setStatusFilter(tab.value)}
                      className={`px-2 sm:px-3 py-1.5 rounded-md text-[11px] sm:text-xs font-semibold transition cursor-pointer whitespace-nowrap truncate ${
                        statusFilter === tab.value
                          ? 'bg-[#7a0000] text-amber-300 shadow-2xs'
                          : 'text-slate-600 dark:text-stone-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="bg-white dark:bg-[#1c1919] rounded-xl border border-stone-200 dark:border-stone-700/80 overflow-hidden shadow-2xs transition-colors">
              {/* Mobile Card View (< md) */}
              <div className="md:hidden divide-y divide-stone-200 dark:divide-stone-800">
                {loading ? (
                  <div className="text-center py-10 text-xs text-slate-400 dark:text-stone-400">
                    Loading PR &amp; PO records...
                  </div>
                ) : displayedDocuments.length === 0 ? (
                  <div className="text-center py-10 px-4 text-xs text-slate-500 dark:text-stone-400">
                    {docCabinetFilter
                      ? `No PR/PO records found in ${docCabinetFilter}.`
                      : 'No PR/PO records found.'}
                  </div>
                ) : (
                  displayedDocuments.map((doc) => {
                    const st = getStatusMeta(doc.physical_status);
                    const loc = doc.storage_location;
                    const locType = getLocationType(loc);
                    const available = isDocAvailable(doc.physical_status);
                    return (
                    <div key={`mobile-doc-${doc.id}`} className="p-3.5 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-extrabold text-[#7a0000] dark:text-amber-400 text-xs">
                            PR: {doc.pr_number}
                          </div>
                          <div className="text-[11px] font-semibold text-slate-600 dark:text-stone-300">
                            PO: {doc.po_number}
                          </div>
                        </div>
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0 whitespace-nowrap ${st.pillClass}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${st.dotClass}`} />
                          {st.label}
                        </span>
                      </div>

                      <div>
                        <div className="font-bold text-sm text-slate-900 dark:text-stone-100 leading-snug">
                          {doc.title_particulars}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-stone-400 flex flex-wrap items-center gap-x-2 gap-y-1 mt-1">
                          <span className="inline-flex items-center gap-1">
                            <Building2 size={11} /> {doc.supplier_name}
                          </span>
                          <span>• {doc.end_user_unit}</span>
                          {doc.total_amount !== null && doc.total_amount !== undefined && doc.total_amount !== '' && (
                            <span className="text-emerald-700 dark:text-emerald-400 font-bold">
                              • ₱{Number(doc.total_amount).toLocaleString('en-PH', { minimumFractionDigits: 2 })}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400 dark:text-stone-400 flex flex-wrap items-center gap-x-2 mt-1">
                          <span className="inline-flex items-center gap-1">
                            <Calendar size={10} /> {doc.date_completed}
                          </span>
                          {doc.created_at && (
                            <span className="text-[#7a0000]/80 dark:text-amber-300/80 inline-flex items-center gap-1">
                              <Clock size={10} /> {formatArchivedTimestamp(doc.created_at, 'short')}
                            </span>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleInspectBox(doc.storage_location_id)}
                        className={`w-full flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer border ${
                          locType === 'file_rack'
                            ? 'bg-teal-50 dark:bg-teal-500/15 border-teal-300 dark:border-teal-500/50 text-teal-900 dark:text-teal-200'
                            : 'bg-sky-50 dark:bg-sky-500/15 border-sky-300 dark:border-sky-500/50 text-sky-900 dark:text-sky-200'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                          <span className="text-[10px] font-mono font-extrabold uppercase px-1.5 py-0.5 rounded bg-white/80 dark:bg-black/30 shrink-0">
                            {loc?.location_code || (locType === 'file_rack' ? 'Rack' : 'Table')}
                          </span>
                          <span className="truncate">
                            {loc?.zone_label || loc?.location_code}
                            {loc?.shelf_no ? ` • ${loc.shelf_no}` : ''}
                          </span>
                        </span>
                        <ChevronRight size={13} className="opacity-60 shrink-0" />
                      </button>

                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <button
                          type="button"
                          onClick={() => handleInspectDocument(doc.id)}
                          className="inline-flex items-center justify-center gap-1 px-2.5 h-8 bg-slate-100 dark:bg-stone-800 text-slate-700 dark:text-stone-200 rounded-lg text-xs font-semibold cursor-pointer"
                        >
                          <Eye size={12} /> Details
                        </button>
                        {canManageRecords && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditDocumentModal(doc)}
                              className="inline-flex items-center justify-center gap-1 px-2.5 h-8 bg-amber-50 dark:bg-amber-500/15 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-500/40 rounded-lg text-xs font-semibold cursor-pointer"
                            >
                              <Pencil size={12} /> Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setFormError('');
                                setDeleteTarget({ type: 'document', item: doc });
                              }}
                              className="inline-flex items-center justify-center w-8 h-8 bg-red-50 dark:bg-red-500/15 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-500/40 rounded-lg cursor-pointer"
                              title="Delete"
                            >
                              <Trash2 size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setFormError('');
                                setSelectedDocForLog(doc);
                                setLogForm({
                                  borrower_name: '',
                                  action: available ? (locType === 'desk_tray' ? 'released' : 'checked_out') : 'returned',
                                  released_office: '',
                                  purpose: '',
                                });
                              }}
                              className={`flex-1 inline-flex items-center justify-center gap-1 h-8 px-3 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap ${
                                available
                                  ? 'bg-[#7a0000] text-amber-300'
                                  : doc.physical_status === 'released'
                                    ? 'bg-violet-600 text-white'
                                    : 'bg-emerald-600 text-white'
                              }`}
                            >
                              <ArrowRightLeft size={12} />
                              {available ? 'Borrow / Release' : doc.physical_status === 'released' ? 'Re-Receive' : 'Return'}
                            </button>
                          </>
                        )}
                        {!canManageRecords && (
                          available ? (
                            hasPendingCheckoutForDoc(doc.id) ? (
                              <span className="flex-1 inline-flex items-center justify-center gap-1 h-8 px-3 rounded-lg text-xs font-bold bg-amber-100 dark:bg-amber-500/20 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-500/40">
                                <Clock size={12} /> Requested
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => openCheckoutRequestModal(doc)}
                                className="flex-1 inline-flex items-center justify-center gap-1 h-8 px-3 rounded-lg text-xs font-bold bg-[#7a0000] text-amber-300 cursor-pointer"
                              >
                                <Send size={12} /> Request Use / Release
                              </button>
                            )
                          ) : (
                            <span className="flex-1 inline-flex items-center justify-center h-8 px-3 rounded-lg text-xs font-semibold bg-stone-100 dark:bg-stone-800 text-slate-400">
                              {doc.physical_status === 'released' ? 'Released' : 'Unavailable'}
                            </span>
                          )
                        )}
                      </div>
                    </div>
                  );
                  })
                )}
              </div>

              {/* Desktop Table View (md+) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#5c0606] dark:bg-[#380303] border-b-2 border-amber-500 text-xs font-semibold text-amber-200">
                      <th className="py-3 px-4">PR &amp; PO No.</th>
                      <th className="py-3 px-4">Particulars &amp; Supplier</th>
                      <th className="py-3 px-4">End-User &amp; Date</th>
                      <th className="py-3 px-4">Current Desk / Table Location</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody
                    className={`divide-y divide-slate-200 dark:divide-stone-700/80 text-sm ${
                      settings.compact_table ? '[&_td]:py-2' : ''
                    }`}
                  >
                    {loading ? (
                      <tr>
                        <td colSpan="6" className="text-center py-10 text-slate-400 dark:text-stone-400">
                          Loading PR &amp; PO records...
                        </td>
                      </tr>
                    ) : displayedDocuments.length === 0 ? (
                      <tr>
                        <td colSpan="6" className="text-center py-12 text-slate-500 dark:text-stone-400">
                          {docCabinetFilter
                            ? `No PR/PO records found in ${docCabinetFilter}.`
                            : 'No PR/PO records found. Click "+ Record PR / PO" in the top bar to add one.'}
                        </td>
                      </tr>
                    ) : (
                      displayedDocuments.map((doc) => {
                        const st = getStatusMeta(doc.physical_status);
                        const loc = doc.storage_location;
                        const locType = getLocationType(loc);
                        const available = isDocAvailable(doc.physical_status);
                        return (
                        <tr key={doc.id} className="hover:bg-amber-50/30 dark:hover:bg-amber-500/10 transition">
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <div className="font-bold text-[#7a0000] dark:text-amber-400 text-xs">PR: {doc.pr_number}</div>
                            <div className="text-xs text-slate-600 dark:text-stone-300 font-medium mt-0.5">PO: {doc.po_number}</div>
                          </td>

                          <td className="py-3.5 px-4">
                            <div className="font-semibold text-slate-900 dark:text-stone-100">{doc.title_particulars}</div>
                            <div className="text-xs text-slate-500 dark:text-stone-400 flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                              <span className="inline-flex items-center gap-1">
                                <Building2 size={12} /> {doc.supplier_name}
                              </span>
                              {doc.quantity && (
                                <span className="text-[11px] font-semibold bg-stone-100 dark:bg-stone-800 text-slate-700 dark:text-stone-300 px-1.5 py-0.5 rounded">
                                  Qty: {doc.quantity}
                                  {doc.unit_price !== null && doc.unit_price !== undefined && (
                                    <> × ₱{Number(doc.unit_price).toLocaleString('en-PH', { minimumFractionDigits: 2 })}</>
                                  )}
                                </span>
                              )}
                              {doc.total_amount !== null && doc.total_amount !== undefined && doc.total_amount !== '' && (
                                <span className="text-emerald-700 dark:text-emerald-400 font-bold">
                                  • ₱{Number(doc.total_amount).toLocaleString('en-PH', { minimumFractionDigits: 2 })}
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <div className="text-xs font-semibold text-slate-800 dark:text-stone-200">{doc.end_user_unit}</div>
                            <div className="text-xs text-slate-500 dark:text-stone-400 flex items-center gap-1 mt-0.5">
                              <Calendar size={11} /> {doc.date_completed}
                            </div>
                            {doc.created_at && (
                              <div className="text-[11px] text-[#7a0000]/80 dark:text-amber-300/80 flex items-center gap-1 mt-0.5 font-medium">
                                <Clock size={10} /> Logged: {formatArchivedTimestamp(doc.created_at, 'short')}
                              </div>
                            )}
                          </td>

                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <button
                              onClick={() => handleInspectBox(doc.storage_location_id)}
                              title="Click to view all documents at this location"
                              className={`inline-flex items-center gap-1.5 border px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                                locType === 'file_rack'
                                  ? 'bg-teal-50 dark:bg-teal-500/15 hover:bg-teal-100 dark:hover:bg-teal-500/25 border-teal-300 dark:border-teal-500/50 text-teal-900 dark:text-teal-200'
                                  : 'bg-sky-50 dark:bg-sky-500/15 hover:bg-sky-100 dark:hover:bg-sky-500/25 border-sky-300 dark:border-sky-500/50 text-sky-900 dark:text-sky-200'
                              }`}
                            >
                              <span className="text-[10px] font-mono font-extrabold uppercase px-1.5 py-0.5 rounded bg-white/80 dark:bg-black/30">
                                {loc?.location_code || (locType === 'file_rack' ? 'Rack' : 'Table')}
                              </span>
                              <span>{loc?.zone_label || loc?.location_code}</span>
                              {loc?.shelf_no && (
                                <>
                                  <ChevronRight size={12} className="opacity-60" />
                                  <span className="font-semibold">{loc.shelf_no}</span>
                                </>
                              )}
                            </button>
                          </td>

                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${st.pillClass}`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${st.dotClass}`} />
                              {st.label}
                            </span>
                          </td>

                          <td className="py-3.5 px-4 text-center whitespace-nowrap">
                            <div className="inline-flex items-center justify-center gap-1.5">
                              <button
                                onClick={() => handleInspectDocument(doc.id)}
                                title="View Details & Movement History"
                                className="inline-flex items-center justify-center gap-1 w-[74px] h-8 bg-slate-100 dark:bg-stone-800 hover:bg-slate-200 dark:hover:bg-stone-700 text-slate-700 dark:text-stone-200 rounded-lg text-xs font-semibold cursor-pointer"
                              >
                                <Eye size={12} /> Details
                              </button>
                              {canManageRecords && (
                                <button
                                  onClick={() => openEditDocumentModal(doc)}
                                  title="Edit Record / Move Location"
                                  className="inline-flex items-center justify-center gap-1 w-[62px] h-8 bg-amber-50 dark:bg-amber-500/15 hover:bg-amber-100 dark:hover:bg-amber-500/25 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-500/40 rounded-lg text-xs font-semibold cursor-pointer"
                                >
                                  <Pencil size={12} /> Edit
                                </button>
                              )}
                              {canManageRecords && (
                                <button
                                  onClick={() => {
                                    setFormError('');
                                    setDeleteTarget({ type: 'document', item: doc });
                                  }}
                                  title="Delete PR / PO Record"
                                  className="inline-flex items-center justify-center w-8 h-8 bg-red-50 dark:bg-red-500/15 hover:bg-red-100 dark:hover:bg-red-500/25 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-500/40 rounded-lg text-xs font-semibold cursor-pointer"
                                >
                                  <Trash2 size={13} />
                                </button>
                              )}
                              {canManageRecords ? (
                                <button
                                  onClick={() => {
                                    setFormError('');
                                    setSelectedDocForLog(doc);
                                    setLogForm({
                                      borrower_name: '',
                                      action: available ? (locType === 'desk_tray' ? 'released' : 'checked_out') : 'returned',
                                      released_office: '',
                                      purpose: '',
                                    });
                                  }}
                                  className={`inline-flex items-center justify-center gap-1 w-[114px] h-8 rounded-lg text-xs font-semibold cursor-pointer ${
                                    available
                                      ? 'bg-[#7a0000] hover:bg-[#5c0606] text-amber-300'
                                      : doc.physical_status === 'released'
                                        ? 'bg-violet-600 hover:bg-violet-700 text-white'
                                        : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                  }`}
                                >
                                  <ArrowRightLeft size={12} />
                                  {available ? 'Issue / Release' : doc.physical_status === 'released' ? 'Re-Receive' : 'Return'}
                                </button>
                              ) : available ? (
                                hasPendingCheckoutForDoc(doc.id) ? (
                                  <span className="inline-flex items-center justify-center gap-1 w-[138px] h-8 rounded-lg text-xs font-bold bg-amber-100 dark:bg-amber-500/20 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-500/40">
                                    <Clock size={12} /> Requested
                                  </span>
                                ) : (
                                  <button
                                    onClick={() => openCheckoutRequestModal(doc)}
                                    className="inline-flex items-center justify-center gap-1 w-[138px] h-8 rounded-lg text-xs font-semibold bg-[#7a0000] hover:bg-[#5c0606] text-amber-300 cursor-pointer"
                                  >
                                    <Send size={12} /> Request Release
                                  </button>
                                )
                              ) : (
                                <span className="inline-flex items-center justify-center gap-1 w-[138px] h-8 rounded-lg text-xs font-semibold bg-stone-100 dark:bg-stone-800 text-slate-400 dark:text-stone-500">
                                  {doc.physical_status === 'released' ? 'Released' : 'Unavailable'}
                                </span>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {/* ========================================== */}
        {/* TAB 2: ORGANIZED CABINET & SHELF NAVIGATOR */}
        {/* ========================================== */}
        {activeTab === 'locations' && (
          <div className="space-y-5">
            {/* Top Organizer Controls: Tables & Desks / Open Racks + Tray Filter + Search */}
            <div className="bg-white dark:bg-[#1c1919] p-4 sm:p-5 rounded-2xl border border-stone-200 dark:border-stone-700/80 border-t-[3px] border-t-[#7a0000] dark:border-t-amber-500 shadow-xs space-y-4 transition-colors">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-100 dark:border-stone-800 pb-4">
                <div className="space-y-0.5 pr-1">
                  <div className="text-sm sm:text-base font-extrabold text-[#7a0000] dark:text-amber-400 leading-snug">
                    Supply Section Tables, Desk Trays &amp; Open Racks
                  </div>
                  <div className="text-xs text-slate-500 dark:text-stone-400 leading-relaxed">
                    Organize where active PR &amp; PO documents sit on desks, counters, trays, or open racks so staff can locate or release them anytime.
                  </div>
                </div>
                <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
                  {canManageRecords ? (
                    <button
                      onClick={() => openAddLocationModal(selectedCabinet, selectedShelf, 'desk_tray')}
                      className="w-full sm:w-auto flex items-center justify-center gap-1.5 bg-[#7a0000] hover:bg-[#5c0606] text-amber-300 px-3.5 py-2.5 sm:py-2 rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap"
                    >
                      <Plus size={14} />
                      Add Table / Tray
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setFormError('');
                        setNewLocReqForm({
                          location_type: 'desk_tray',
                          location_code: getNextSuggestedCode('TBL-'),
                          zone_label: '',
                          cabinet_no: '',
                          shelf_no: '',
                          box_no: '',
                          description: '',
                          max_capacity: Number(settings.default_box_capacity) || 50,
                          purpose: '',
                        });
                        setShowNewLocReqModal(true);
                      }}
                      className="w-full sm:w-auto flex items-center justify-center gap-1.5 bg-[#7a0000] hover:bg-[#5c0606] text-amber-300 px-3.5 py-2.5 sm:py-2 rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap"
                    >
                      <Layers size={14} /> Request Table / Tray
                    </button>
                  )}
                </div>
              </div>

              {/* Quick Location Type Filter */}
              <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-2">
                {[
                  { id: '', label: 'All Spots', count: locations.length },
                  { id: 'desk_tray', label: 'Tables & Desks', count: deskLocationsCount },
                  { id: 'file_rack', label: 'Open Racks', count: rackLocationsCount },
                ].map((lt) => (
                  <button
                    key={lt.label}
                    type="button"
                    onClick={() => {
                      setSelectedLocationType(lt.id);
                      setSelectedCabinet('');
                      setSelectedShelf('');
                    }}
                    className={`px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer flex items-center justify-between sm:justify-start gap-2 ${
                      selectedLocationType === lt.id
                        ? 'bg-[#7a0000] text-amber-300 border-[#7a0000] shadow-xs'
                        : 'bg-stone-50 dark:bg-[#252020] hover:bg-stone-100 dark:hover:bg-stone-800 text-slate-700 dark:text-stone-200 border-stone-200 dark:border-stone-700'
                    }`}
                  >
                    <span className="truncate">{lt.label}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10px] shrink-0 ${
                        selectedLocationType === lt.id
                          ? 'bg-[#4a0404] text-amber-200'
                          : 'bg-stone-200 dark:bg-stone-700 text-slate-700 dark:text-stone-200'
                      }`}
                    >
                      {lt.count}
                    </span>
                  </button>
                ))}
              </div>

              {/* Tray/Stack Filter, Occupancy Filter & Quick Search */}
              <div className="pt-3 border-t border-stone-100 dark:border-stone-800 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
                <div className="space-y-1.5 lg:space-y-0 lg:flex lg:items-center lg:gap-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-stone-400 lg:mr-1">
                    Tray / Stack
                  </div>
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 lg:pb-0">
                    <button
                      onClick={() => setSelectedShelf('')}
                      className={`px-3 py-1.5 sm:py-1 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                        selectedShelf === ''
                          ? 'bg-amber-500 text-[#3b0202] font-bold shadow-2xs'
                          : 'bg-stone-100 dark:bg-[#252020] text-slate-600 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-stone-700'
                      }`}
                    >
                      All Trays
                    </button>
                    {availableShelves.map((sh) => (
                      <button
                        key={sh}
                        onClick={() => setSelectedShelf(sh)}
                        className={`px-3 py-1.5 sm:py-1 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                          selectedShelf === sh
                            ? 'bg-amber-500 text-[#3b0202] font-bold shadow-2xs'
                            : 'bg-stone-100 dark:bg-[#252020] text-slate-600 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-stone-700'
                        }`}
                      >
                        {sh}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <div className="grid grid-cols-4 sm:flex items-center gap-1 bg-stone-100 dark:bg-[#252020] p-1 rounded-lg w-full sm:w-auto">
                    {[
                      { label: 'All', value: '' },
                      { label: 'Has Space', value: 'available' },
                      { label: 'Empty', value: 'empty' },
                      { label: 'Full', value: 'full' },
                    ].map((opt) => (
                      <button
                        key={opt.label}
                        onClick={() => setBoxOccupancyFilter(opt.value)}
                        className={`px-2 sm:px-2.5 py-1.5 sm:py-1 rounded-md text-[11px] sm:text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                          boxOccupancyFilter === opt.value
                            ? 'bg-[#7a0000] text-amber-300'
                            : 'text-slate-600 dark:text-stone-300 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <div className="relative w-full sm:min-w-[220px] sm:flex-initial">
                    <Search className="absolute left-2.5 top-2 text-slate-400 dark:text-stone-500" size={14} />
                    <input
                      type="text"
                      placeholder="Filter table, tray, or rack..."
                      value={boxSearch}
                      onChange={(e) => setBoxSearch(e.target.value)}
                      className="w-full pl-8 pr-7 py-1.5 bg-stone-50 dark:bg-[#151212] border border-stone-200 dark:border-stone-700 rounded-lg text-xs text-slate-900 dark:text-stone-100 placeholder:text-slate-400 dark:placeholder:text-stone-500 focus:bg-white dark:focus:bg-[#151212] focus:outline-none focus:ring-2 focus:ring-[#7a0000] dark:focus:ring-amber-500"
                    />
                    {boxSearch && (
                      <button
                        onClick={() => setBoxSearch('')}
                        className="absolute right-2 top-2 text-slate-400 hover:text-slate-600 dark:hover:text-stone-200 cursor-pointer"
                      >
                        <X size={13} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Organized Zone / Cabinet ➔ Tray / Shelf ➔ Location Cards */}
            {locations.length === 0 ? (
              <div className="bg-white dark:bg-[#1c1919] rounded-xl border border-stone-200 dark:border-stone-700/80 p-12 text-center space-y-3">
                <div className="text-slate-500 dark:text-stone-400 text-sm">No tables, racks, or storage boxes have been created yet.</div>
                {canManageRecords && (
                  <button
                    onClick={() => openAddLocationModal('', '', 'desk_tray')}
                    className="inline-flex items-center gap-1.5 bg-[#7a0000] hover:bg-[#5c0606] text-amber-300 px-4 py-2 rounded-lg text-xs font-bold cursor-pointer"
                  >
                    <Plus size={14} /> Add First Table / Storage Location
                  </button>
                )}
              </div>
            ) : groupedByCabinet.length === 0 ? (
              <div className="bg-white dark:bg-[#1c1919] rounded-xl border border-stone-200 dark:border-stone-700/80 p-10 text-center space-y-2">
                <div className="text-slate-600 dark:text-stone-300 font-semibold text-sm">No holding locations match your current filter.</div>
                <button
                  onClick={() => {
                    setSelectedLocationType('');
                    setSelectedCabinet('');
                    setSelectedShelf('');
                    setBoxSearch('');
                    setBoxOccupancyFilter('');
                  }}
                  className="text-xs font-bold text-[#7a0000] dark:text-amber-400 underline cursor-pointer"
                >
                  Reset All Filters
                </button>
              </div>
            ) : (
              <div className="space-y-6">
                {groupedByCabinet.map((cabGroup) => {
                  const isDeskGroup = cabGroup.cabinet_no === 'TABLES & DESKS';
                  const isRackGroup = cabGroup.cabinet_no === 'OPEN RACKS';
                  const groupUnitSingular = isDeskGroup ? 'Table / Tray' : isRackGroup ? 'Open Rack' : 'Storage Box';
                  const groupUnitPlural = isDeskGroup ? 'Tables / Trays' : isRackGroup ? 'Open Racks' : 'Storage Boxes';
                  return (
                  <div
                    key={cabGroup.cabinet_no}
                    className="bg-white dark:bg-[#1c1919] rounded-2xl border border-stone-200 dark:border-stone-700/80 overflow-hidden shadow-xs transition-colors"
                  >
                    {/* Zone / Cabinet Section Banner */}
                    <div className="bg-gradient-to-r from-[#5c0606] via-[#7a0000] to-[#5c0606] dark:from-[#320303] dark:via-[#4e0505] dark:to-[#320303] text-white px-5 py-3.5 border-b-2 border-amber-500 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="bg-amber-500 text-[#3b0202] font-extrabold text-xs px-3 py-1.5 rounded-lg shadow-2xs">
                          {isDeskGroup || isRackGroup ? cabGroup.cabinet_no : `CABINET: ${cabGroup.cabinet_no}`}
                        </div>
                        <div className="text-xs text-amber-100 font-medium">
                          {cabGroup.totalBoxes} {cabGroup.totalBoxes === 1 ? groupUnitSingular : groupUnitPlural} •{' '}
                          <strong>{cabGroup.totalFolders}</strong> {isDeskGroup || isRackGroup ? 'Active Docs' : 'Archived Docs'}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {selectedCabinet !== cabGroup.cabinet_no ? (
                          <button
                            onClick={() => {
                              setSelectedCabinet(cabGroup.cabinet_no);
                              setSelectedShelf('');
                            }}
                            className="bg-[#380202] hover:bg-[#2a0101] text-amber-200 border border-amber-400/40 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                          >
                            Focus Only
                          </button>
                        ) : (
                          <button
                            onClick={() => {
                              setSelectedCabinet('');
                              setSelectedShelf('');
                            }}
                            className="bg-[#380202] hover:bg-[#2a0101] text-amber-200 border border-amber-400/40 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                          >
                            Show All Zones
                          </button>
                        )}
                        {canManageRecords && (
                          <button
                            onClick={() =>
                              openAddLocationModal(
                                cabGroup.cabinet_no,
                                selectedShelf,
                                isDeskGroup ? 'desk_tray' : isRackGroup ? 'file_rack' : 'archive_box'
                              )
                            }
                            className="flex items-center gap-1 bg-amber-500 hover:bg-amber-400 text-[#3b0202] px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer"
                          >
                            <Plus size={13} strokeWidth={2.5} /> Add {groupUnitSingular}
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Tables / Desk Trays / Open Racks Side-by-Side Grid (Sorted TBL-01, TBL-02, TBL-03...) */}
                    <div className="p-4 sm:p-5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                        {(cabGroup.items || []).map((loc) => {
                          const used = loc.documents_count || 0;
                          const max = loc.max_capacity || 50;
                          const percent = Math.min(100, Math.round((used / max) * 100));
                          const isNearFull = percent >= (Number(settings.box_warning_threshold) || 80);
                          const lType = getLocationType(loc);

                          return (
                            <div
                              key={loc.id}
                              className={`bg-stone-50/60 dark:bg-[#252020] hover:bg-white dark:hover:bg-[#2b2525] rounded-xl border p-4 flex flex-col justify-between transition shadow-2xs ${
                                isNearFull
                                  ? 'border-amber-400 dark:border-amber-500/70 hover:border-red-600'
                                  : lType === 'file_rack'
                                    ? 'border-teal-200 dark:border-teal-700/70 hover:border-teal-500'
                                    : 'border-sky-200 dark:border-sky-700/70 hover:border-sky-500'
                              }`}
                            >
                              <div className="space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                                    <span
                                      className={`text-xs font-mono font-extrabold px-2.5 py-1 rounded-md shrink-0 ${
                                        lType === 'file_rack'
                                          ? 'bg-teal-700 text-white'
                                          : 'bg-sky-700 text-white'
                                      }`}
                                    >
                                      {loc.location_code || loc.box_no}
                                    </span>
                                    {isNearFull && (
                                      <span className="bg-amber-100 dark:bg-amber-500/20 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-500/50 text-[10px] font-extrabold px-1.5 py-0.5 rounded shrink-0">
                                        {percent >= 100 ? 'Full' : 'Near Full'}
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-1 shrink-0">
                                    {canManageRecords && (
                                      <button
                                        onClick={() => openEditLocationModal(loc)}
                                        title="Edit Location"
                                        className="p-1.5 rounded-md bg-white dark:bg-[#1c1919] hover:bg-amber-100 dark:hover:bg-amber-500/20 text-slate-600 dark:text-stone-300 hover:text-[#7a0000] dark:hover:text-amber-300 border border-stone-200 dark:border-stone-700 transition cursor-pointer"
                                      >
                                        <Pencil size={12} />
                                      </button>
                                    )}
                                    {canDeletePermanent && (
                                      <button
                                        onClick={() => {
                                          setFormError('');
                                          setDeleteTarget({ type: 'box', item: loc });
                                        }}
                                        title="Delete Location (Supply Head Only)"
                                        className="p-1.5 rounded-md bg-white dark:bg-[#1c1919] hover:bg-red-100 dark:hover:bg-red-500/20 text-slate-600 dark:text-stone-300 hover:text-red-700 dark:hover:text-red-300 border border-stone-200 dark:border-stone-700 transition cursor-pointer"
                                      >
                                        <Trash2 size={12} />
                                      </button>
                                    )}
                                  </div>
                                </div>

                                <div>
                                  <div className="text-sm font-extrabold text-slate-900 dark:text-stone-100 leading-snug">
                                    {loc.zone_label || loc.location_code}
                                  </div>
                                  {loc.shelf_no && (
                                    <div className="mt-1 inline-flex items-center bg-amber-100/90 dark:bg-amber-500/20 text-[#7a0000] dark:text-amber-300 border border-amber-300/80 dark:border-amber-500/40 text-[10.5px] font-bold px-2 py-0.5 rounded-md">
                                      {lType === 'file_rack' ? 'Tier' : 'Tray / Stack'}: {loc.shelf_no}
                                    </div>
                                  )}
                                  {loc.description && (
                                    <div className="text-xs text-slate-600 dark:text-stone-400 mt-1.5 leading-relaxed">
                                      {loc.description}
                                    </div>
                                  )}
                                </div>
                              </div>

                              <div className="mt-4 space-y-2.5">
                                <div className="flex justify-between text-[11px] font-semibold text-slate-500 dark:text-stone-400">
                                  <span>Documents Stored</span>
                                  <span>
                                    {used} / {max} ({percent}%)
                                  </span>
                                </div>
                                <div className="w-full h-2 bg-stone-200 dark:bg-stone-700 rounded-full overflow-hidden">
                                  <div
                                    className="h-full bg-gradient-to-r from-[#7a0000] to-amber-500 rounded-full"
                                    style={{ width: `${percent}%` }}
                                  />
                                </div>

                                <div className={`grid ${canManageRecords ? 'grid-cols-2' : 'grid-cols-1'} gap-2 pt-1`}>
                                  <button
                                    onClick={() => handleInspectBox(loc.id)}
                                    className="flex items-center justify-center gap-1 bg-white dark:bg-[#1c1919] hover:bg-[#7a0000] hover:text-amber-300 text-slate-700 dark:text-stone-200 border border-stone-200 dark:border-stone-700 py-2 px-2 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap"
                                  >
                                    <FolderOpen size={13} /> View ({used})
                                  </button>
                                  {canManageRecords && (
                                    <button
                                      onClick={() => openAddDocumentModal(loc.id)}
                                      className="flex items-center justify-center gap-1 bg-amber-50 dark:bg-amber-500/15 hover:bg-amber-500 text-[#7a0000] dark:text-amber-300 hover:text-[#3b0202] border border-amber-300 dark:border-amber-500/40 py-2 px-2 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap"
                                    >
                                      <Plus size={13} /> Add Doc
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ========================================== */}
        {/* TAB: REQUESTS & APPROVALS WORKFLOW         */}
        {/* ========================================== */}
        {activeTab === 'requests' && (
          <div className="space-y-4 sm:space-y-5">
            <div className="bg-white dark:bg-[#1c1919] p-4 sm:p-5 rounded-2xl border border-stone-200 dark:border-stone-700/80 border-t-[3px] border-t-[#7a0000] dark:border-t-amber-500 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors">
              <div className="space-y-0.5">
                <div className="text-sm sm:text-base font-extrabold text-[#7a0000] dark:text-amber-400 flex items-center gap-2">
                  <ClipboardList size={18} />
                  <span>
                    {isStaff
                      ? 'My Submitted Requests'
                      : 'Pending & Reviewed Staff Approvals'}
                  </span>
                </div>
                <div className="text-xs text-slate-500 dark:text-stone-400 leading-relaxed">
                  {isStaff
                    ? 'Request document check-outs, official releases, relocations, or new holding locations (tables, racks, or boxes).'
                    : 'Review, approve, and execute Check-Out, Official Release, Relocation, and New Location requests submitted by Supply Staff.'}
                </div>
              </div>

              {isStaff && (
                <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setFormError('');
                      setRelocReqForm({
                        document_id: documents[0]?.id || '',
                        target_storage_location_id: locations[0]?.id || '',
                        target_folder_no: '',
                        purpose: '',
                      });
                      setShowRelocReqModal(true);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 bg-amber-50 dark:bg-amber-500/15 hover:bg-amber-100 dark:hover:bg-amber-500/25 text-[#7a0000] dark:text-amber-300 border border-amber-300 dark:border-amber-500/40 px-3 py-2.5 sm:py-2 rounded-xl text-xs font-bold cursor-pointer whitespace-nowrap"
                  >
                    <MoveRight size={14} /> Relocation
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFormError('');
                      setNewLocReqForm({
                        location_type: 'desk_tray',
                        location_code: getNextSuggestedCode('TBL-'),
                        zone_label: '',
                        cabinet_no: '',
                        shelf_no: '',
                        box_no: '',
                        description: '',
                        max_capacity: Number(settings.default_box_capacity) || 50,
                        purpose: '',
                      });
                      setShowNewLocReqModal(true);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 bg-[#7a0000] hover:bg-[#5c0606] text-amber-300 px-3 py-2.5 sm:py-2 rounded-xl text-xs font-bold cursor-pointer whitespace-nowrap"
                  >
                    <Layers size={14} /> New Location
                  </button>
                </div>
              )}
            </div>

            {/* Filters Bar */}
            <div className="bg-white dark:bg-[#1c1919] p-3 sm:p-3.5 rounded-2xl border border-stone-200 dark:border-stone-700/80 shadow-xs flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2">
              <div className="grid grid-cols-4 sm:flex items-center gap-1 bg-stone-100 dark:bg-[#252020] p-1 rounded-xl w-full sm:w-auto">
                {[
                  { label: `All (${requestsList.length})`, value: '' },
                  { label: `Pending (${pendingRequestsCount})`, value: 'pending' },
                  { label: 'Approved', value: 'approved' },
                  { label: 'Rejected', value: 'rejected' },
                ].map((st) => (
                  <button
                    key={st.label}
                    type="button"
                    onClick={() => setRequestStatusFilter(st.value)}
                    className={`px-1.5 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold text-center transition cursor-pointer whitespace-nowrap truncate ${
                      requestStatusFilter === st.value
                        ? 'bg-[#7a0000] text-amber-300 shadow-2xs'
                        : 'text-slate-600 dark:text-stone-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-5 sm:flex items-center gap-1 bg-stone-100 dark:bg-[#252020] p-1 rounded-xl w-full sm:w-auto">
                {[
                  { label: 'All', desktopLabel: 'All Types', value: '' },
                  { label: 'Borrow', desktopLabel: 'Check-Out', value: 'checkout' },
                  { label: 'Release', desktopLabel: 'Release', value: 'release' },
                  { label: 'Move', desktopLabel: 'Relocation', value: 'relocation' },
                  { label: 'New Loc', desktopLabel: 'New Location', value: 'new_location' },
                ].map((tp) => (
                  <button
                    key={tp.label}
                    type="button"
                    onClick={() => setRequestTypeFilter(tp.value)}
                    className={`px-1 sm:px-2.5 py-1.5 rounded-lg text-[10.5px] sm:text-xs font-semibold text-center transition cursor-pointer whitespace-nowrap truncate ${
                      requestTypeFilter === tp.value
                        ? 'bg-amber-500 text-[#3b0202] font-bold shadow-2xs'
                        : 'text-slate-600 dark:text-stone-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <span className="sm:hidden">{tp.label}</span>
                    <span className="hidden sm:inline">{tp.desktopLabel}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Requests Mobile Cards + Desktop Table */}
            <div className="bg-white dark:bg-[#1c1919] rounded-xl border border-stone-200 dark:border-stone-700/80 overflow-hidden shadow-2xs">
              {/* Mobile Card View (< md) */}
              <div className="md:hidden divide-y divide-stone-200 dark:divide-stone-800">
                {requestsLoading ? (
                  <div className="text-center py-10 text-xs text-slate-400">Loading requests...</div>
                ) : filteredRequests.length === 0 ? (
                  <div className="text-center py-10 px-4 text-xs text-slate-500 dark:text-stone-400">
                    {isStaff
                      ? 'No requests yet. Request a check-out, release, relocation, or new location above.'
                      : 'No requests match the current filter.'}
                  </div>
                ) : (
                  filteredRequests.map((req) => (
                    <div key={`mobile-req-${req.id}`} className="p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold border ${
                            req.type === 'checkout'
                              ? 'bg-amber-100 dark:bg-amber-500/20 text-[#7a0000] dark:text-amber-300 border-amber-300 dark:border-amber-500/40'
                              : req.type === 'release'
                              ? 'bg-violet-50 dark:bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-500/40'
                              : req.type === 'relocation'
                              ? 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-500/40'
                              : 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/40'
                          }`}
                        >
                          {req.type === 'checkout'
                            ? 'Check-Out'
                            : req.type === 'release'
                            ? 'Official Release'
                            : req.type === 'relocation'
                            ? 'Relocation'
                            : 'New Location'}
                        </span>
                        {req.status === 'pending' ? (
                          <span className="inline-flex items-center gap-1 bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-500/40 px-2 py-0.5 rounded-full text-[11px] font-semibold">
                            Pending
                          </span>
                        ) : req.status === 'approved' ? (
                          <span className="inline-flex items-center gap-1 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/40 px-2 py-0.5 rounded-full text-[11px] font-semibold">
                            Approved
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 bg-red-50 dark:bg-red-500/15 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-500/40 px-2 py-0.5 rounded-full text-[11px] font-semibold">
                            Rejected
                          </span>
                        )}
                      </div>

                      {req.type === 'new_location' ? (
                        <div>
                          <div className="font-bold font-mono text-[#7a0000] dark:text-amber-300 text-xs">
                            {req.payload?.location_code}
                          </div>
                          <div className="text-xs text-slate-600 dark:text-stone-300">
                            {req.payload?.description || 'New Storage Box'} • Cap: {req.payload?.max_capacity || 50}
                          </div>
                        </div>
                      ) : (
                        <div>
                          <div className="font-bold text-[#7a0000] dark:text-amber-400 text-xs">
                            PR: {req.document?.pr_number || 'N/A'} • PO: {req.document?.po_number || 'N/A'}
                          </div>
                          <div className="text-xs font-semibold text-slate-800 dark:text-stone-200">
                            {req.document?.title_particulars || 'Document'}
                          </div>
                          {req.type === 'relocation' && (
                            <div className="text-[11px] font-mono font-bold text-blue-700 dark:text-blue-300 mt-0.5">
                              {req.payload?.from_location_code} ➔ {req.target_location?.location_code}
                            </div>
                          )}
                        </div>
                      )}

                      <div className="text-xs text-slate-600 dark:text-stone-300 bg-stone-50 dark:bg-[#252020] rounded-lg p-2.5 space-y-0.5">
                        <div className="font-bold text-slate-800 dark:text-stone-100">
                          By {req.requester?.name || 'User'} •{' '}
                          <span className="font-normal text-slate-400">{formatArchivedTimestamp(req.created_at, 'short')}</span>
                        </div>
                        {req.borrower_name && (
                          <div className="text-[11px] text-[#7a0000] dark:text-amber-300 font-semibold">
                            Borrower: {req.borrower_name}
                          </div>
                        )}
                        {req.purpose && <div className="text-xs">{req.purpose}</div>}
                        {req.review_notes && (
                          <div className="text-[11px] italic text-slate-500 dark:text-stone-400 pt-1">
                            Note: &ldquo;{req.review_notes}&rdquo;
                          </div>
                        )}
                      </div>

                      {canManageRecords && req.status === 'pending' && (
                        <div className="grid grid-cols-2 gap-2 pt-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              setFormError('');
                              setReviewNotes('');
                              setReviewTarget({ req, mode: 'approve' });
                            }}
                            className="inline-flex items-center justify-center gap-1 bg-emerald-600 hover:bg-emerald-700 text-white py-2 rounded-lg text-xs font-bold cursor-pointer"
                          >
                            <Check size={13} /> Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setFormError('');
                              setReviewNotes('');
                              setReviewTarget({ req, mode: 'reject' });
                            }}
                            className="inline-flex items-center justify-center gap-1 bg-red-50 dark:bg-red-500/15 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-500/40 py-2 rounded-lg text-xs font-bold cursor-pointer"
                          >
                            <Ban size={13} /> Reject
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              {/* Desktop Table View (md+) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#5c0606] dark:bg-[#380303] border-b-2 border-amber-500 text-xs font-semibold text-amber-200">
                      <th className="py-3 px-4">Type &amp; Date</th>
                      <th className="py-3 px-4">Target Document / Location</th>
                      <th className="py-3 px-4">Requested By &amp; Purpose</th>
                      <th className="py-3 px-4">Status &amp; Review</th>
                      {canManageRecords && <th className="py-3 px-4 text-center">Decision</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-stone-700/80 text-sm">
                    {requestsLoading ? (
                      <tr>
                        <td colSpan={canManageRecords ? 5 : 4} className="text-center py-10 text-slate-400 dark:text-stone-400">
                          Loading requests...
                        </td>
                      </tr>
                    ) : filteredRequests.length === 0 ? (
                      <tr>
                        <td colSpan={canManageRecords ? 5 : 4} className="text-center py-12 text-slate-500 dark:text-stone-400 text-xs">
                          {isStaff
                            ? 'You have not submitted any check-out requests yet. Go to PR & PO Locator and click "Request Check-Out" on any archived document.'
                            : 'No requests match the current filter.'}
                        </td>
                      </tr>
                    ) : (
                      filteredRequests.map((req) => (
                        <tr key={req.id} className="hover:bg-amber-50/30 dark:hover:bg-amber-500/10 transition">
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold border ${
                                req.type === 'checkout'
                                  ? 'bg-amber-100 dark:bg-amber-500/20 text-[#7a0000] dark:text-amber-300 border-amber-300 dark:border-amber-500/40'
                                  : req.type === 'release'
                                  ? 'bg-violet-50 dark:bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-500/40'
                                  : req.type === 'relocation'
                                  ? 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-500/40'
                                  : 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/40'
                              }`}
                            >
                              {req.type === 'checkout'
                                ? 'Check-Out'
                                : req.type === 'release'
                                ? 'Official Release'
                                : req.type === 'relocation'
                                ? 'Relocation'
                                : 'New Location'}
                            </span>
                            <div className="text-[11px] text-slate-400 dark:text-stone-400 mt-1 tabular-nums">
                              {formatArchivedTimestamp(req.created_at, 'short')}
                            </div>
                          </td>

                          <td className="py-3.5 px-4">
                            {req.type === 'new_location' ? (
                              <div>
                                <div className="font-bold font-mono text-[#7a0000] dark:text-amber-300 text-xs">
                                  {req.payload?.location_code}
                                </div>
                                <div className="text-xs text-slate-600 dark:text-stone-300 mt-0.5">
                                  {req.payload?.description || 'New Storage Box'} • Capacity: {req.payload?.max_capacity || 50}
                                </div>
                              </div>
                            ) : (
                              <div>
                                <div className="font-bold text-[#7a0000] dark:text-amber-400 text-xs">
                                  PR: {req.document?.pr_number || 'N/A'} • PO: {req.document?.po_number || 'N/A'}
                                </div>
                                <div className="text-xs font-semibold text-slate-800 dark:text-stone-200">
                                  {req.document?.title_particulars || 'Document'}
                                </div>
                                {req.type === 'relocation' ? (
                                  <div className="text-[11px] text-blue-700 dark:text-blue-300 font-mono font-bold mt-0.5">
                                    {req.payload?.from_location_code || req.document?.storage_location?.location_code} ➔{' '}
                                    {req.target_location?.location_code}
                                  </div>
                                ) : (
                                  <div className="text-[11px] text-slate-500 dark:text-stone-400 mt-0.5">
                                    Location: {req.document?.storage_location?.zone_label
                                      ? `${req.document.storage_location.location_code} (${req.document.storage_location.zone_label})`
                                      : req.document?.storage_location?.location_code}
                                  </div>
                                )}
                              </div>
                            )}
                          </td>

                          <td className="py-3.5 px-4">
                            <div className="text-xs font-bold text-slate-900 dark:text-stone-100">
                              {req.requester?.name || 'User'}{' '}
                              <span className="text-[10px] font-semibold text-slate-400 dark:text-stone-400">
                                ({formatRoleShort(req.requester?.role)})
                              </span>
                            </div>
                            {req.borrower_name && (
                              <div className="text-[11px] text-[#7a0000] dark:text-amber-300 font-semibold">
                                Borrower: {req.borrower_name}
                              </div>
                            )}
                            {req.purpose && (
                              <div className="text-xs text-slate-600 dark:text-stone-300 mt-0.5">{req.purpose}</div>
                            )}
                          </td>

                          <td className="py-3.5 px-4">
                            {req.status === 'pending' ? (
                              <span className="inline-flex items-center gap-1.5 bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-500/40 px-2.5 py-1 rounded-full text-xs font-semibold">
                                <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                                Pending Approval
                              </span>
                            ) : req.status === 'approved' ? (
                              <span className="inline-flex items-center gap-1.5 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/40 px-2.5 py-1 rounded-full text-xs font-semibold">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                Approved
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 bg-red-50 dark:bg-red-500/15 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-500/40 px-2.5 py-1 rounded-full text-xs font-semibold">
                                <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
                                Rejected
                              </span>
                            )}
                            {req.reviewer && (
                              <div className="text-[11px] text-slate-500 dark:text-stone-400 mt-1">
                                By <strong>{req.reviewer.name}</strong> ({formatArchivedTimestamp(req.reviewed_at, 'short')})
                              </div>
                            )}
                            {req.review_notes && (
                              <div className="text-[11px] text-slate-600 dark:text-stone-300 italic mt-0.5">
                                &ldquo;{req.review_notes}&rdquo;
                              </div>
                            )}
                          </td>

                          {canManageRecords && (
                            <td className="py-3.5 px-4 text-center whitespace-nowrap space-x-1.5">
                              {req.status === 'pending' ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setFormError('');
                                      setReviewNotes('');
                                      setReviewTarget({ req, mode: 'approve' });
                                    }}
                                    className="inline-flex items-center gap-1 bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer"
                                  >
                                    <Check size={12} /> Approve
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setFormError('');
                                      setReviewNotes('');
                                      setReviewTarget({ req, mode: 'reject' });
                                    }}
                                    className="inline-flex items-center gap-1 bg-red-50 dark:bg-red-500/15 hover:bg-red-100 dark:hover:bg-red-500/25 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-500/40 px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer"
                                  >
                                    <Ban size={12} /> Reject
                                  </button>
                                </>
                              ) : (
                                <span className="text-[11px] text-slate-400 dark:text-stone-500 font-medium">Completed</span>
                              )}
                            </td>
                          )}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ========================================== */}
        {/* TAB: REPORTS, BORROWED OVERSIGHT & AUDIT   */}
        {/* ========================================== */}
        {activeTab === 'reports' && canViewReports && (
          <div className="space-y-5">
            {/* Sub-Navigation & Export Controls */}
            <div className="bg-white dark:bg-[#1c1919] p-4 sm:p-5 rounded-2xl border border-stone-200 dark:border-stone-700/80 border-t-[3px] border-t-[#7a0000] dark:border-t-amber-500 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="grid grid-cols-4 md:flex items-center gap-1 bg-stone-100 dark:bg-[#252020] p-1 rounded-xl w-full lg:w-auto">
                {[
                  { id: 'overview', label: 'Summary', desktopLabel: 'Summary & Zones', icon: BarChart3 },
                  {
                    id: 'borrowed',
                    label: `Out (${reportData?.summary?.checked_out ?? checkedOutCount})`,
                    desktopLabel: `Borrowed (${reportData?.summary?.checked_out ?? checkedOutCount})`,
                    icon: Clock,
                  },
                  {
                    id: 'released',
                    label: `Rel (${reportData?.summary?.released ?? releasedCount})`,
                    desktopLabel: `Released (${reportData?.summary?.released ?? releasedCount})`,
                    icon: ArrowUpRight,
                  },
                  {
                    id: 'audit',
                    label: `Audit (${reportData?.audit_logs?.length ?? 0})`,
                    desktopLabel: `Audit Log (${reportData?.audit_logs?.length ?? 0})`,
                    icon: History,
                  },
                ].map((sub) => {
                  const Icon = sub.icon;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => setReportSubTab(sub.id)}
                      className={`inline-flex items-center justify-center gap-1 sm:gap-1.5 px-1 sm:px-3 py-2 sm:py-1.5 rounded-lg text-[10.5px] sm:text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                        reportSubTab === sub.id
                          ? 'bg-[#7a0000] text-amber-300 shadow-2xs'
                          : 'text-slate-600 dark:text-stone-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <Icon size={13} className="shrink-0" />
                      <span className="md:hidden truncate">{sub.label}</span>
                      <span className="hidden md:inline">{sub.desktopLabel}</span>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 md:flex items-center gap-2 w-full lg:w-auto shrink-0">
                <button
                  type="button"
                  onClick={fetchReports}
                  disabled={reportLoading}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-xl border border-stone-300 dark:border-stone-600 text-xs font-semibold text-slate-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                >
                  <RotateCcw size={12} /> {reportLoading ? 'Refreshing...' : 'Refresh'}
                </button>
                <button
                  type="button"
                  onClick={
                    reportSubTab === 'audit'
                      ? exportAuditCsv
                      : reportSubTab === 'released'
                        ? exportReleasedCsv
                        : exportBorrowedCsv
                  }
                  className="inline-flex items-center justify-center gap-1.5 bg-[#7a0000] hover:bg-[#5c0606] text-amber-300 px-3.5 py-2 sm:py-1.5 rounded-xl text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  <Download size={13} />
                  {reportSubTab === 'audit'
                    ? 'Export Audit CSV'
                    : reportSubTab === 'released'
                      ? 'Export Released CSV'
                      : 'Export Borrowed CSV'}
                </button>
              </div>
            </div>

            {/* SUB-TAB 1: SUMMARY & ZONE UTILIZATION */}
            {reportSubTab === 'overview' && (
              <div className="space-y-5">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="bg-white dark:bg-[#1c1919] p-4 rounded-xl border border-stone-200 dark:border-stone-700/80">
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-stone-400">Total Tracked Value</div>
                    <div className="text-xl font-extrabold text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums">
                      ₱{Number(reportData?.summary?.total_amount || 0).toLocaleString('en-PH', { minimumFractionDigits: 2 })}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {reportData?.summary?.on_desk ?? onDeskCount} On Desk • {reportData?.summary?.in_archive ?? inArchiveCount} Archived
                    </div>
                  </div>
                  <div className="bg-white dark:bg-[#1c1919] p-4 rounded-xl border border-stone-200 dark:border-stone-700/80">
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-stone-400">Borrowed / Overdue</div>
                    <div className="text-xl font-extrabold text-amber-600 dark:text-amber-400 mt-1">
                      {reportData?.summary?.checked_out ?? checkedOutCount} Out{' '}
                      <span className="text-xs font-bold text-red-600 dark:text-red-400">
                        ({reportData?.summary?.overdue_borrowed ?? 0} Overdue)
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Borrow limit: {reportData?.summary?.borrow_days_limit ?? settings.default_borrow_days} days
                    </div>
                  </div>
                  <div className="bg-white dark:bg-[#1c1919] p-4 rounded-xl border border-stone-200 dark:border-stone-700/80">
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-stone-400">Officially Released</div>
                    <div className="text-xl font-extrabold text-violet-700 dark:text-violet-400 mt-1">
                      {reportData?.summary?.released ?? releasedCount} Released
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Handed out to offices / end-users
                    </div>
                  </div>
                  <div className="bg-white dark:bg-[#1c1919] p-4 rounded-xl border border-stone-200 dark:border-stone-700/80">
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-stone-400">Tables, Trays &amp; Racks</div>
                    <div className="text-xl font-extrabold text-[#7a0000] dark:text-amber-400 mt-1">
                      {reportData?.summary?.total_boxes ?? locations.length} Spots
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {deskLocationsCount} Tables • {rackLocationsCount} Open Racks
                    </div>
                  </div>
                </div>

                {/* Table, Desk & Rack Utilization Breakdown */}
                <div className="bg-white dark:bg-[#1c1919] rounded-xl border border-stone-200 dark:border-stone-700/80 overflow-hidden shadow-2xs">
                  <div className="bg-gradient-to-r from-[#5c0606] to-[#7a0000] dark:from-[#320303] dark:to-[#4e0505] px-5 py-3 border-b-2 border-amber-500 text-xs font-bold text-amber-200">
                    Table, Desk &amp; Rack Capacity Report
                  </div>
                  <div className="p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {(reportData?.cabinet_utilization || []).length === 0 ? (
                      <div className="col-span-full text-center text-xs text-slate-400 py-6">
                        No tables or racks added yet.
                      </div>
                    ) : (
                      (reportData?.cabinet_utilization || []).map((cab) => (
                        <div
                          key={cab.cabinet_no}
                          className="p-4 rounded-xl bg-stone-50 dark:bg-[#252020] border border-stone-200 dark:border-stone-700 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-extrabold text-xs text-[#7a0000] dark:text-amber-300 truncate">
                              {cab.cabinet_no}
                            </span>
                            <span className="text-xs font-bold text-slate-600 dark:text-stone-300 shrink-0">
                              {cab.utilization_percent}% Full
                            </span>
                          </div>
                          <div className="w-full h-2.5 bg-stone-200 dark:bg-stone-700 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-gradient-to-r from-[#7a0000] to-amber-500 rounded-full"
                              style={{ width: `${cab.utilization_percent}%` }}
                            />
                          </div>
                          <div className="flex justify-between text-[11px] text-slate-500 dark:text-stone-400">
                            <span>{cab.shelf_no || 'Main Surface'}</span>
                            <span>
                              {cab.documents_count} / {cab.total_capacity} Docs
                            </span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* SUB-TAB 2: BORROWED DOCUMENTS OVERSIGHT */}
            {reportSubTab === 'borrowed' && (
              <div className="bg-white dark:bg-[#1c1919] rounded-2xl border border-stone-200 dark:border-stone-700/80 overflow-hidden shadow-xs">
                {/* Mobile Card View (< md) */}
                <div className="md:hidden divide-y divide-stone-200 dark:divide-stone-800">
                  {(reportData?.borrowed_documents || []).length === 0 ? (
                    <div className="text-center py-10 px-4 text-xs text-slate-500 dark:text-stone-400">
                      All archived PR/PO documents are currently safely inside the archive room.
                    </div>
                  ) : (
                    (reportData?.borrowed_documents || []).map((b) => (
                      <div key={`mobile-borrowed-${b.id}`} className="p-4 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-bold text-[#7a0000] dark:text-amber-400 text-xs">PR: {b.pr_number}</div>
                            <div className="text-[11px] text-slate-600 dark:text-stone-300">PO: {b.po_number}</div>
                          </div>
                          {b.is_overdue ? (
                            <span className="inline-flex items-center gap-1 bg-red-100 dark:bg-red-500/20 text-red-700 dark:text-red-300 border border-red-300 dark:border-red-500/40 px-2 py-0.5 rounded-full text-[11px] font-extrabold shrink-0">
                              <AlertTriangle size={11} /> Overdue
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-500/40 px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0">
                              Within Limit
                            </span>
                          )}
                        </div>
                        <div className="text-xs font-semibold text-slate-900 dark:text-stone-100">{b.title_particulars}</div>
                        <div className="text-[11px] font-mono font-bold text-[#7a0000] dark:text-amber-300 bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/40 px-2.5 py-1 rounded-lg inline-block">
                          {b.zone_label ? `${b.location_code} (${b.zone_label})` : b.location_code}
                        </div>
                        <div className="text-xs text-slate-600 dark:text-stone-300 bg-stone-50 dark:bg-[#252020] rounded-lg p-2.5 space-y-0.5">
                          <div>
                            Borrower: <strong>{b.borrower_name}</strong> ({b.days_out} {b.days_out === 1 ? 'day' : 'days'} out)
                          </div>
                          <div className="text-[11px] text-slate-400">{formatArchivedTimestamp(b.borrowed_at, 'short')}</div>
                          {b.purpose && <div className="text-[11px] text-slate-500 dark:text-stone-400">{b.purpose}</div>}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setFormError('');
                            setSelectedDocForLog({
                              id: b.id,
                              pr_number: b.pr_number,
                              po_number: b.po_number,
                            });
                            setLogForm({
                              borrower_name: b.borrower_name || '',
                              action: 'returned',
                              purpose: 'Returned to physical archive',
                            });
                          }}
                          className="w-full inline-flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white py-2 rounded-xl text-xs font-bold cursor-pointer"
                        >
                          <ArrowRightLeft size={13} /> Log Return
                        </button>
                      </div>
                    ))
                  )}
                </div>

                {/* Desktop Table (md+) */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#5c0606] dark:bg-[#380303] border-b-2 border-amber-500 text-xs font-semibold text-amber-200">
                        <th className="py-3 px-4">PR &amp; PO No.</th>
                        <th className="py-3 px-4">Particulars &amp; Location</th>
                        <th className="py-3 px-4">Borrower &amp; Purpose</th>
                        <th className="py-3 px-4">Checked Out</th>
                        <th className="py-3 px-4">Due Status</th>
                        <th className="py-3 px-4 text-center">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-stone-700/80 text-sm">
                      {(reportData?.borrowed_documents || []).length === 0 ? (
                        <tr>
                          <td colSpan="6" className="text-center py-12 text-slate-500 dark:text-stone-400 text-xs">
                            All archived PR/PO documents are currently safely inside the archive room.
                          </td>
                        </tr>
                      ) : (
                        (reportData?.borrowed_documents || []).map((b) => (
                          <tr key={b.id} className="hover:bg-amber-50/30 dark:hover:bg-amber-500/10">
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <div className="font-bold text-[#7a0000] dark:text-amber-400 text-xs">PR: {b.pr_number}</div>
                              <div className="text-xs text-slate-600 dark:text-stone-300">PO: {b.po_number}</div>
                            </td>
                            <td className="py-3.5 px-4">
                              <div className="font-semibold text-slate-900 dark:text-stone-100 text-xs">{b.title_particulars}</div>
                              <div className="text-[11px] font-mono text-slate-500 dark:text-stone-400 mt-0.5">
                                {b.zone_label ? `${b.location_code} (${b.zone_label})` : b.location_code}
                              </div>
                            </td>
                            <td className="py-3.5 px-4">
                              <div className="font-bold text-slate-900 dark:text-stone-100 text-xs">{b.borrower_name}</div>
                              <div className="text-[11px] text-slate-500 dark:text-stone-400">{b.purpose || 'No remarks'}</div>
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap text-xs text-slate-600 dark:text-stone-300 tabular-nums">
                              {formatArchivedTimestamp(b.borrowed_at, 'short')}
                              <div className="text-[11px] text-slate-400">
                                {b.days_out} {b.days_out === 1 ? 'day' : 'days'} out
                              </div>
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              {b.is_overdue ? (
                                <span className="inline-flex items-center gap-1 bg-red-100 dark:bg-red-500/20 text-red-700 dark:text-red-300 border border-red-300 dark:border-red-500/40 px-2.5 py-1 rounded-full text-xs font-extrabold">
                                  <AlertTriangle size={11} /> Overdue
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-500/40 px-2.5 py-1 rounded-full text-xs font-semibold">
                                  Within Limit
                                </span>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-center whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => {
                                  setFormError('');
                                  setSelectedDocForLog({
                                    id: b.id,
                                    pr_number: b.pr_number,
                                    po_number: b.po_number,
                                  });
                                  setLogForm({
                                    borrower_name: b.borrower_name || '',
                                    action: 'returned',
                                    purpose: 'Returned to physical archive',
                                  });
                                }}
                                className="inline-flex items-center gap-1 bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer"
                              >
                                <ArrowRightLeft size={12} /> Log Return
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* SUB-TAB 2B: OFFICIALLY RELEASED / TRANSFERRED DOCUMENTS */}
            {reportSubTab === 'released' && (
              <div className="bg-white dark:bg-[#1c1919] rounded-2xl border border-stone-200 dark:border-stone-700/80 overflow-hidden shadow-xs">
                {/* Mobile Card View (< md) */}
                <div className="md:hidden divide-y divide-stone-200 dark:divide-stone-800">
                  {(reportData?.released_documents || []).length === 0 ? (
                    <div className="text-center py-10 px-4 text-xs text-slate-500 dark:text-stone-400">
                      No PR/PO documents have been officially released yet.
                    </div>
                  ) : (
                    (reportData?.released_documents || []).map((r) => (
                      <div key={`mobile-released-${r.id}`} className="p-4 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-bold text-[#7a0000] dark:text-amber-400 text-xs">PR: {r.pr_number}</div>
                            <div className="text-[11px] text-slate-600 dark:text-stone-300">PO: {r.po_number}</div>
                          </div>
                          <span className="inline-flex items-center gap-1 bg-violet-50 dark:bg-violet-500/20 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-500/40 px-2.5 py-0.5 rounded-full text-[11px] font-bold shrink-0">
                            <ArrowUpRight size={11} /> Released
                          </span>
                        </div>
                        <div className="text-xs font-semibold text-slate-900 dark:text-stone-100">{r.title_particulars}</div>
                        <div className="text-xs text-slate-600 dark:text-stone-300 bg-violet-50/70 dark:bg-violet-950/25 border border-violet-200/80 dark:border-violet-500/30 rounded-lg p-2.5 space-y-0.5">
                          <div>
                            Received By: <strong>{r.released_to}</strong>
                            {r.released_office ? ` (${r.released_office})` : ''}
                          </div>
                          <div className="text-[11px] text-slate-400">{formatArchivedTimestamp(r.released_at, 'short')}</div>
                          {r.release_remarks && <div className="text-[11px] text-slate-500 dark:text-stone-400">{r.release_remarks}</div>}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setFormError('');
                            setSelectedDocForLog({
                              id: r.id,
                              pr_number: r.pr_number,
                              po_number: r.po_number,
                            });
                            setLogForm({
                              borrower_name: r.released_to || '',
                              action: 'returned',
                              released_office: '',
                              purpose: 'Re-received back at Supply Section',
                            });
                          }}
                          className="w-full inline-flex items-center justify-center gap-1.5 bg-violet-600 hover:bg-violet-700 text-white py-2 rounded-xl text-xs font-bold cursor-pointer"
                        >
                          <ArrowRightLeft size={13} /> Log Re-Receipt / Return
                        </button>
                      </div>
                    ))
                  )}
                </div>

                {/* Desktop Table (md+) */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#5c0606] dark:bg-[#380303] border-b-2 border-amber-500 text-xs font-semibold text-amber-200">
                        <th className="py-3 px-4">PR &amp; PO No.</th>
                        <th className="py-3 px-4">Particulars &amp; Last Location</th>
                        <th className="py-3 px-4">Received By &amp; Office</th>
                        <th className="py-3 px-4">Released At</th>
                        <th className="py-3 px-4 text-center">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-stone-700/80 text-sm">
                      {(reportData?.released_documents || []).length === 0 ? (
                        <tr>
                          <td colSpan="5" className="text-center py-12 text-slate-500 dark:text-stone-400 text-xs">
                            No PR/PO documents have been officially released yet.
                          </td>
                        </tr>
                      ) : (
                        (reportData?.released_documents || []).map((r) => (
                          <tr key={r.id} className="hover:bg-amber-50/30 dark:hover:bg-amber-500/10">
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <div className="font-bold text-[#7a0000] dark:text-amber-400 text-xs">PR: {r.pr_number}</div>
                              <div className="text-xs text-slate-600 dark:text-stone-300">PO: {r.po_number}</div>
                            </td>
                            <td className="py-3.5 px-4">
                              <div className="font-semibold text-slate-900 dark:text-stone-100 text-xs">{r.title_particulars}</div>
                              <div className="text-[11px] font-mono text-slate-500 dark:text-stone-400 mt-0.5">
                                {r.zone_label ? `${r.location_code} (${r.zone_label})` : r.location_code}
                              </div>
                            </td>
                            <td className="py-3.5 px-4">
                              <div className="font-bold text-slate-900 dark:text-stone-100 text-xs">{r.released_to}</div>
                              <div className="text-[11px] text-violet-700 dark:text-violet-300 font-semibold">
                                {r.released_office || 'Receiving Office Not Specified'}
                              </div>
                              {r.release_remarks && (
                                <div className="text-[11px] text-slate-500 dark:text-stone-400">{r.release_remarks}</div>
                              )}
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap text-xs text-slate-600 dark:text-stone-300 tabular-nums">
                              {formatArchivedTimestamp(r.released_at, 'short')}
                            </td>
                            <td className="py-3.5 px-4 text-center whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => {
                                  setFormError('');
                                  setSelectedDocForLog({
                                    id: r.id,
                                    pr_number: r.pr_number,
                                    po_number: r.po_number,
                                  });
                                  setLogForm({
                                    borrower_name: r.released_to || '',
                                    action: 'returned',
                                    released_office: '',
                                    purpose: 'Re-received back at Supply Section',
                                  });
                                }}
                                className="inline-flex items-center gap-1 bg-violet-600 hover:bg-violet-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer"
                              >
                                <ArrowRightLeft size={12} /> Re-Receive
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* SUB-TAB 3: SYSTEM AUDIT LOG */}
            {reportSubTab === 'audit' && (
              <div className="space-y-3">
                <div className="bg-white dark:bg-[#1c1919] p-3 rounded-xl border border-stone-200 dark:border-stone-700/80 flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="absolute left-3 top-2.5 text-slate-400" size={14} />
                    <input
                      type="text"
                      placeholder="Filter audit log by user, action, or description..."
                      value={auditSearch}
                      onChange={(e) => setAuditSearch(e.target.value)}
                      className="w-full pl-8 pr-3 py-1.5 bg-stone-50 dark:bg-[#151212] border border-stone-200 dark:border-stone-700 rounded-lg text-xs text-slate-900 dark:text-stone-100"
                    />
                  </div>
                  <select
                    value={auditModuleFilter}
                    onChange={(e) => setAuditModuleFilter(e.target.value)}
                    className="bg-stone-100 dark:bg-[#252020] border border-stone-200 dark:border-stone-700 rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-stone-200"
                  >
                    <option value="">All Modules</option>
                    <option value="documents">Documents</option>
                    <option value="locations">Storage Locations</option>
                    <option value="requests">Requests &amp; Approvals</option>
                    <option value="users">User Accounts</option>
                    <option value="settings">Settings</option>
                    <option value="backup">Backup &amp; Restore</option>
                  </select>
                </div>

                <div className="bg-white dark:bg-[#1c1919] rounded-2xl border border-stone-200 dark:border-stone-700/80 overflow-hidden shadow-xs">
                  {/* Mobile Audit Log Cards (< md) */}
                  <div className="md:hidden divide-y divide-stone-200 dark:divide-stone-800">
                    {(() => {
                      const mobileLogs = (reportData?.audit_logs || []).filter((log) => {
                        if (auditModuleFilter && log.module !== auditModuleFilter) return false;
                        if (auditSearch.trim()) {
                          const q = auditSearch.toLowerCase();
                          const match =
                            log.user_name?.toLowerCase().includes(q) ||
                            log.action?.toLowerCase().includes(q) ||
                            log.description?.toLowerCase().includes(q) ||
                            log.module?.toLowerCase().includes(q);
                          if (!match) return false;
                        }
                        return true;
                      });
                      if (mobileLogs.length === 0) {
                        return (
                          <div className="text-center py-10 px-4 text-xs text-slate-400">
                            No audit log entries match your filter yet.
                          </div>
                        );
                      }
                      return mobileLogs.map((log) => (
                        <div key={`mobile-audit-${log.id}`} className="p-3.5 space-y-1.5 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="px-2 py-0.5 rounded bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-mono text-[10px] font-bold uppercase text-slate-700 dark:text-stone-200">
                              {log.module}
                            </span>
                            <span className="text-[10px] text-slate-400 tabular-nums">
                              {formatArchivedTimestamp(log.created_at, 'short')}
                            </span>
                          </div>
                          <div className="font-medium text-slate-800 dark:text-stone-100 leading-snug">
                            {log.description}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-stone-400">
                            By <strong className="text-slate-700 dark:text-stone-200">{log.user_name}</strong> •{' '}
                            <span className="text-[#7a0000] dark:text-amber-300 font-semibold">
                              {formatRoleShort(log.user_role)}
                            </span>
                          </div>
                        </div>
                      ));
                    })()}
                  </div>

                  {/* Desktop Audit Table (md+) */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-[#5c0606] dark:bg-[#380303] border-b-2 border-amber-500 text-xs font-semibold text-amber-200">
                          <th className="py-3 px-4">Timestamp</th>
                          <th className="py-3 px-4">Actor &amp; Role</th>
                          <th className="py-3 px-4">Module / Action</th>
                          <th className="py-3 px-4">Activity Description</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-stone-700/80 text-xs">
                        {(() => {
                          const filteredLogs = (reportData?.audit_logs || []).filter((log) => {
                            if (auditModuleFilter && log.module !== auditModuleFilter) return false;
                            if (auditSearch.trim()) {
                              const q = auditSearch.toLowerCase();
                              const match =
                                log.user_name?.toLowerCase().includes(q) ||
                                log.action?.toLowerCase().includes(q) ||
                                log.description?.toLowerCase().includes(q) ||
                                log.module?.toLowerCase().includes(q);
                              if (!match) return false;
                            }
                            return true;
                          });

                          if (filteredLogs.length === 0) {
                            return (
                              <tr>
                                <td colSpan="4" className="text-center py-10 text-slate-400">
                                  No audit log entries match your filter yet. Actions performed across DocuTrack are recorded here automatically.
                                </td>
                              </tr>
                            );
                          }

                          return filteredLogs.map((log) => (
                            <tr key={log.id} className="hover:bg-amber-50/30 dark:hover:bg-amber-500/10">
                              <td className="py-3 px-4 whitespace-nowrap text-slate-500 dark:text-stone-400 tabular-nums">
                                {formatArchivedTimestamp(log.created_at, 'full')}
                              </td>
                              <td className="py-3 px-4 whitespace-nowrap">
                                <div className="font-bold text-slate-900 dark:text-stone-100">{log.user_name}</div>
                                <div className="text-[10px] font-semibold text-[#7a0000] dark:text-amber-300">
                                  {formatRoleShort(log.user_role)}
                                </div>
                              </td>
                              <td className="py-3 px-4 whitespace-nowrap">
                                <span className="px-2 py-0.5 rounded bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 font-mono text-[10px] font-bold uppercase text-slate-700 dark:text-stone-200">
                                  {log.module}
                                </span>
                                <div className="text-[10px] text-slate-400 mt-0.5 font-mono">{log.action}</div>
                              </td>
                              <td className="py-3 px-4 text-slate-700 dark:text-stone-200 font-medium">
                                {log.description}
                              </td>
                            </tr>
                          ));
                        })()}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ========================================== */}
        {/* TAB 3: ACCOUNTS & ADMIN APPROVALS          */}
        {/* ========================================== */}
        {activeTab === 'users' && isAdmin && (
          <div className="space-y-4 sm:space-y-5">
            {/* Top Header & Quick Role Creation Buttons */}
            <div className="bg-white dark:bg-[#1c1919] p-4 sm:p-5 rounded-2xl border border-stone-200 dark:border-stone-700/80 border-t-[3px] border-t-[#7a0000] dark:border-t-amber-500 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3 transition-colors">
              <div className="space-y-0.5">
                <div className="text-sm sm:text-base font-extrabold text-[#7a0000] dark:text-amber-400 flex items-center gap-2">
                  <ShieldCheck size={18} />
                  <span>Role Accounts &amp; Supply Head Verification</span>
                </div>
                <div className="text-xs text-slate-500 dark:text-stone-400 leading-relaxed">
                  Accounts created for <strong>Supply Officer</strong> and <strong>Supply Staff</strong> require Supply Head verification and approval before they can sign in.
                </div>
              </div>
              <div className="grid grid-cols-2 lg:flex items-center gap-2 w-full lg:w-auto shrink-0">
                <button
                  onClick={() => openAddUserModal('supply_officer')}
                  className="flex items-center justify-center gap-1.5 bg-[#7a0000] hover:bg-[#5c0606] text-amber-300 px-3 py-2.5 sm:py-2 rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap"
                >
                  <UserPlus size={14} /> + Supply Officer
                </button>
                <button
                  onClick={() => openAddUserModal('supply_staff')}
                  className="flex items-center justify-center gap-1.5 bg-amber-50 dark:bg-amber-500/15 hover:bg-amber-100 dark:hover:bg-amber-500/25 text-[#7a0000] dark:text-amber-300 border border-amber-300 dark:border-amber-500/40 px-3 py-2.5 sm:py-2 rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap"
                >
                  <UserPlus size={14} /> + Supply Staff
                </button>
              </div>
            </div>

            {/* Pending Verification & Approval Queue */}
            {pendingUsersCount > 0 && (
              <div className="bg-amber-50/90 dark:bg-amber-950/35 border-2 border-amber-400 dark:border-amber-500/60 rounded-2xl p-5 shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="bg-[#7a0000] text-amber-300 text-xs font-extrabold px-2.5 py-1 rounded-lg">
                      {pendingUsersCount} Pending Verification
                    </span>
                    <span className="text-sm font-bold text-[#5c0606] dark:text-amber-300">
                      Accounts Waiting for Admin Approval
                    </span>
                  </div>
                  <span className="text-xs text-amber-900 dark:text-amber-200/80 font-medium hidden sm:inline">
                    Click &ldquo;Verify &amp; Approve&rdquo; to grant system access
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {usersList
                    .filter((u) => !u.is_active)
                    .map((pendingUser) => (
                      <div
                        key={pendingUser.id}
                        className="bg-white dark:bg-[#1c1919] rounded-xl border border-amber-300 dark:border-amber-500/40 p-4 flex flex-wrap items-center justify-between gap-3 shadow-2xs"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-slate-900 dark:text-stone-100 text-sm">{pendingUser.name}</span>
                            <span className="bg-amber-100 dark:bg-amber-500/20 text-[#7a0000] dark:text-amber-300 border border-amber-300 dark:border-amber-500/40 text-[11px] font-bold px-2 py-0.5 rounded-md">
                              {formatRoleLabel(pendingUser.role)}
                            </span>
                          </div>
                          <div className="text-xs text-slate-500 dark:text-stone-400 mt-0.5">{pendingUser.email}</div>
                          <div className="text-[11px] text-amber-700 dark:text-amber-400 font-semibold mt-1">
                            Status: Pending Admin Verification (Cannot sign in yet)
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => handleToggleUserApproval(pendingUser)}
                            className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 rounded-lg text-xs font-bold shadow-2xs transition cursor-pointer"
                          >
                            <UserCheck size={14} /> Verify &amp; Approve
                          </button>
                          <button
                            onClick={() => {
                              setFormError('');
                              setDeleteTarget({ type: 'user', item: pendingUser });
                            }}
                            className="flex items-center gap-1 bg-red-50 dark:bg-red-500/15 hover:bg-red-100 dark:hover:bg-red-500/25 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-500/40 px-2.5 py-2 rounded-lg text-xs font-semibold transition cursor-pointer"
                          >
                            <Trash2 size={13} /> Reject
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            )}

            {/* All System Accounts — Mobile Cards + Desktop Table */}
            <div className="bg-white dark:bg-[#1c1919] rounded-2xl border border-stone-200 dark:border-stone-700/80 overflow-hidden shadow-xs transition-colors">
              {/* Mobile Cards (< md) */}
              <div className="md:hidden divide-y divide-stone-200 dark:divide-stone-800">
                {usersLoading ? (
                  <div className="text-center py-10 text-xs text-slate-400">Loading system accounts...</div>
                ) : usersList.length === 0 ? (
                  <div className="text-center py-10 text-xs text-slate-500">No user accounts found.</div>
                ) : (
                  usersList.map((u) => (
                    <div key={`mobile-user-${u.id}`} className="p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 dark:text-stone-100 text-sm flex items-center gap-1.5">
                            <span className="truncate">{u.name}</span>
                            {u.id === user?.id && (
                              <span className="text-[10px] bg-stone-200 dark:bg-stone-700 text-slate-700 dark:text-stone-200 px-1.5 py-0.5 rounded font-semibold shrink-0">
                                You
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-stone-400 truncate">{u.email}</div>
                        </div>
                        {u.is_active ? (
                          <span className="inline-flex items-center gap-1 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/40 px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0">
                            Approved
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-500/40 px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0">
                            Pending
                          </span>
                        )}
                      </div>

                      <div>
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-md text-[11px] font-bold border ${
                            u.role === 'admin'
                              ? 'bg-[#7a0000] text-amber-300 border-[#7a0000]'
                              : u.role === 'supply_officer'
                              ? 'bg-amber-100 dark:bg-amber-500/20 text-[#7a0000] dark:text-amber-300 border-amber-300 dark:border-amber-500/40'
                              : 'bg-stone-100 dark:bg-stone-800 text-slate-700 dark:text-stone-200 border-stone-300 dark:border-stone-600'
                          }`}
                        >
                          {formatRoleLabel(u.role)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        {u.id !== user?.id && (
                          <button
                            onClick={() => handleToggleUserApproval(u)}
                            className={`flex-1 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                              u.is_active
                                ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-500/40'
                                : 'bg-emerald-600 text-white'
                            }`}
                          >
                            <UserCheck size={12} />
                            {u.is_active ? 'Revoke' : 'Verify & Approve'}
                          </button>
                        )}
                        <button
                          onClick={() => openEditUserModal(u)}
                          className="inline-flex items-center justify-center gap-1 bg-slate-100 dark:bg-stone-800 text-slate-700 dark:text-stone-200 px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                        >
                          <Pencil size={12} /> Edit
                        </button>
                        {u.id !== user?.id && (
                          <button
                            onClick={() => {
                              setFormError('');
                              setDeleteTarget({ type: 'user', item: u });
                            }}
                            className="inline-flex items-center justify-center bg-red-50 dark:bg-red-500/15 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-500/40 px-2.5 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Desktop Table (md+) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#5c0606] dark:bg-[#380303] border-b-2 border-amber-500 text-xs font-semibold text-amber-200">
                      <th className="py-3 px-4">Full Name</th>
                      <th className="py-3 px-4">Email Address</th>
                      <th className="py-3 px-4">Assigned Role</th>
                      <th className="py-3 px-4">Verification Status</th>
                      <th className="py-3 px-4 text-center">Admin Actions</th>
                    </tr>
                  </thead>
                  <tbody
                    className={`divide-y divide-slate-200 dark:divide-stone-700/80 text-sm ${
                      settings.compact_table ? '[&_td]:py-2' : ''
                    }`}
                  >
                    {usersLoading ? (
                      <tr>
                        <td colSpan="5" className="text-center py-10 text-slate-400 dark:text-stone-400">
                          Loading system accounts...
                        </td>
                      </tr>
                    ) : usersList.length === 0 ? (
                      <tr>
                        <td colSpan="5" className="text-center py-10 text-slate-500 dark:text-stone-400">
                          No user accounts found.
                        </td>
                      </tr>
                    ) : (
                      usersList.map((u) => (
                        <tr key={u.id} className="hover:bg-amber-50/30 dark:hover:bg-amber-500/10 transition">
                          <td className="py-3.5 px-4 font-bold text-slate-900 dark:text-stone-100">
                            {u.name}
                            {u.id === user?.id && (
                              <span className="ml-2 text-[10px] bg-stone-200 dark:bg-stone-700 text-slate-700 dark:text-stone-200 px-1.5 py-0.5 rounded font-semibold">
                                You
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-stone-300 font-medium">{u.email}</td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center px-2.5 py-1 rounded-md text-xs font-bold border ${
                                u.role === 'admin'
                                  ? 'bg-[#7a0000] text-amber-300 border-[#7a0000]'
                                  : u.role === 'supply_officer'
                                  ? 'bg-amber-100 dark:bg-amber-500/20 text-[#7a0000] dark:text-amber-300 border-amber-300 dark:border-amber-500/40'
                                  : 'bg-stone-100 dark:bg-stone-800 text-slate-700 dark:text-stone-200 border-stone-300 dark:border-stone-600'
                              }`}
                            >
                              {formatRoleLabel(u.role)}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            {u.is_active ? (
                              <span className="inline-flex items-center gap-1.5 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/40 px-2.5 py-1 rounded-full text-xs font-semibold">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                Verified &amp; Approved
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-500/40 px-2.5 py-1 rounded-full text-xs font-semibold">
                                <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                                Pending Admin Approval
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-center whitespace-nowrap space-x-1.5">
                            {u.id !== user?.id && (
                              <button
                                onClick={() => handleToggleUserApproval(u)}
                                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                                  u.is_active
                                    ? 'bg-amber-50 dark:bg-amber-500/15 hover:bg-amber-100 dark:hover:bg-amber-500/25 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-500/40'
                                    : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                }`}
                              >
                                <UserCheck size={12} />
                                {u.is_active ? 'Revoke / Set Pending' : 'Verify & Approve'}
                              </button>
                            )}
                            <button
                              onClick={() => openEditUserModal(u)}
                              className="inline-flex items-center gap-1 bg-slate-100 dark:bg-stone-800 hover:bg-slate-200 dark:hover:bg-stone-700 text-slate-700 dark:text-stone-200 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                            >
                              <Pencil size={12} /> Edit
                            </button>
                            {u.id !== user?.id && (
                              <button
                                onClick={() => {
                                  setFormError('');
                                  setDeleteTarget({ type: 'user', item: u });
                                }}
                                className="inline-flex items-center gap-1 bg-red-50 dark:bg-red-500/15 hover:bg-red-100 dark:hover:bg-red-500/25 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-500/40 px-2 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                              >
                                <Trash2 size={12} />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ========================================== */}
        {/* TAB 4: GENERAL SETTINGS                    */}
        {/* ========================================== */}
        {activeTab === 'settings' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
            {/* Left Settings Navigation Panel */}
            <aside className="lg:col-span-3 bg-white dark:bg-[#1c1919] rounded-2xl border border-stone-200 dark:border-stone-700/80 border-t-[3px] border-t-[#7a0000] dark:border-t-amber-500 p-3.5 shadow-xs space-y-2 transition-colors">
              <div className="px-1.5 pt-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-stone-500">
                Configuration Sections
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-1 gap-1.5">
                {[
                  { id: 'password', label: 'My Password', desc: 'Update your login password', icon: Lock },
                  { id: 'display', label: 'Display & Clock', desc: 'Time format, theme & layout', icon: Sliders },
                  { id: 'institution', label: 'Institution', desc: 'University & header identity', icon: Building2 },
                  { id: 'archival', label: 'Archival & Storage', desc: 'Capacity & PR/PO prefixes', icon: Box },
                  { id: 'security', label: 'Security Policies', desc: 'Role approval & sign-up rules', icon: ShieldCheck },
                  ...(isAdmin
                    ? [{ id: 'backup', label: 'Backup & Restore', desc: 'Export & recover database', icon: Database }]
                    : []),
                ].map((sec) => {
                  const IconComp = sec.icon;
                  const active = settingsSection === sec.id;
                  return (
                    <button
                      key={sec.id}
                      type="button"
                      onClick={() => {
                        setSettingsSection(sec.id);
                        if (sec.id === 'backup' && isAdmin) fetchBackupStatus();
                      }}
                      className={`w-full text-left px-3 py-2.5 rounded-xl flex items-center gap-2.5 transition cursor-pointer ${
                        active
                          ? 'bg-[#7a0000] text-amber-300 shadow-xs'
                          : 'bg-stone-50 lg:bg-transparent dark:bg-[#252020] lg:dark:bg-transparent text-slate-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 border border-stone-200/70 lg:border-transparent dark:border-stone-700/60 lg:dark:border-transparent'
                      }`}
                    >
                      <IconComp size={15} className={active ? 'text-amber-300 shrink-0' : 'text-[#7a0000] dark:text-amber-400 shrink-0'} />
                      <div className="min-w-0">
                        <div className="text-xs font-bold leading-tight truncate">{sec.label}</div>
                        <div className={`hidden lg:block text-[10px] mt-0.5 truncate ${active ? 'text-amber-100/80' : 'text-slate-400 dark:text-stone-400'}`}>
                          {sec.desc}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="pt-2 mt-1 border-t border-stone-100 dark:border-stone-800">
                <button
                  type="button"
                  onClick={() => navigateFromMobileMenu('documents')}
                  className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-semibold text-slate-600 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800 transition cursor-pointer"
                >
                  <ArrowLeft size={13} /> Back to PR &amp; PO Archive
                </button>
              </div>
            </aside>

            {/* Right Settings Form Panel */}
            <form
              onSubmit={handleSaveSettings}
              className="lg:col-span-9 bg-white dark:bg-[#1c1919] rounded-2xl border border-stone-200 dark:border-stone-700/80 shadow-xs overflow-hidden transition-colors"
            >
              {/* Section Banner */}
              <div className="bg-gradient-to-r from-[#5c0606] via-[#7a0000] to-[#5c0606] dark:from-[#320303] dark:via-[#4e0505] dark:to-[#320303] px-5 py-3.5 border-b-2 border-amber-500 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-bold text-white">
                    {settingsSection === 'password' && 'My Account Password'}
                    {settingsSection === 'institution' && 'Institution & System Branding'}
                    {settingsSection === 'archival' && 'Archival & Storage Defaults'}
                    {settingsSection === 'display' && 'Display, Clock & Interface Preferences'}
                    {settingsSection === 'security' && 'Account Governance & Security Policies'}
                    {settingsSection === 'backup' && 'Database Backup & Restore (Supply Head Only)'}
                  </div>
                  <div className="text-[11px] text-amber-200/90">
                    {settingsSection === 'password' && 'Change your personal account password anytime — available for all stakeholders.'}
                    {settingsSection === 'institution' && 'Customize the university name, Supply Section title, and fiscal year displayed across DocuTrack.'}
                    {settingsSection === 'archival' && 'Configure default table/rack capacity limits, near-full warnings, and PR/PO numbering prefixes.'}
                    {settingsSection === 'display' && 'Personalize the live clock format, theme appearance, and archive table row density.'}
                    {settingsSection === 'security' && 'Control self-registration and Supply Head approval requirements for new accounts.'}
                    {settingsSection === 'backup' && 'Download a complete snapshot of all DocuTrack tables or restore safely from a previous JSON backup file.'}
                  </div>
                </div>
                <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200">
                  {isAdmin ? 'Supply Head Control' : 'Personal Account & Display'}
                </span>
              </div>

              {/* Read-only notice for non-admin on global sections */}
              {user?.role !== 'admin' && settingsSection !== 'display' && settingsSection !== 'password' && (
                <div className="mx-5 mt-4 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-500/50 text-amber-900 dark:text-amber-200 text-xs p-3 rounded-lg">
                  <strong>Read-Only View:</strong> Only the <strong>System Administrator</strong> can modify global institution, archival, and security settings. You can still update your password under <strong>My Password</strong> and customize preferences under <strong>Display &amp; Clock</strong>.
                </div>
              )}

              <div className="p-5 space-y-5 text-xs">
                {/* SECTION 0: MY ACCOUNT PASSWORD (ALL STAKEHOLDERS) */}
                {settingsSection === 'password' && (
                  <div className="max-w-lg space-y-4">
                    <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-[#252020] border border-stone-200 dark:border-stone-700 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 dark:text-stone-100 text-xs truncate">{user?.name}</div>
                        <div className="text-[11px] text-slate-500 dark:text-stone-400 truncate">{user?.email}</div>
                      </div>
                      <span className="px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-amber-100 dark:bg-amber-500/20 text-[#7a0000] dark:text-amber-300 border border-amber-300 dark:border-amber-500/40 shrink-0">
                        {formatRoleShort(user?.role)}
                      </span>
                    </div>

                    {passwordSuccess && (
                      <div className="bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 text-xs p-3 rounded-lg font-semibold flex items-center gap-2">
                        <CheckCircle2 size={15} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span>{passwordSuccess}</span>
                      </div>
                    )}

                    {passwordError && (
                      <div className="bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs p-3 rounded-lg font-medium">
                        {passwordError}
                      </div>
                    )}

                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">
                        Current Password *
                      </label>
                      <input
                        type="password"
                        value={passwordForm.current_password}
                        onChange={(e) => setPasswordForm({ ...passwordForm, current_password: e.target.value })}
                        placeholder="Enter your current password"
                        className="w-full border border-slate-300 dark:border-stone-600 bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#7a0000] dark:focus:ring-amber-500"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">
                        New Password * <span className="font-normal text-slate-400">(Minimum 6 characters)</span>
                      </label>
                      <input
                        type="password"
                        value={passwordForm.new_password}
                        onChange={(e) => setPasswordForm({ ...passwordForm, new_password: e.target.value })}
                        placeholder="Enter new password"
                        className="w-full border border-slate-300 dark:border-stone-600 bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#7a0000] dark:focus:ring-amber-500"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">
                        Confirm New Password *
                      </label>
                      <input
                        type="password"
                        value={passwordForm.new_password_confirmation}
                        onChange={(e) => setPasswordForm({ ...passwordForm, new_password_confirmation: e.target.value })}
                        placeholder="Re-enter new password"
                        className={`w-full border bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#7a0000] dark:focus:ring-amber-500 ${
                          passwordForm.new_password_confirmation &&
                          passwordForm.new_password !== passwordForm.new_password_confirmation
                            ? 'border-red-500'
                            : 'border-slate-300 dark:border-stone-600'
                        }`}
                      />
                      {passwordForm.new_password_confirmation &&
                        passwordForm.new_password !== passwordForm.new_password_confirmation && (
                          <p className="text-[11px] font-semibold text-red-600 dark:text-red-400 mt-1">
                            Passwords do not match.
                          </p>
                        )}
                    </div>

                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={handleUpdateMyPassword}
                        disabled={passwordSaving}
                        className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#7a0000] hover:bg-[#5c0606] text-amber-300 border border-amber-500/50 text-xs font-bold shadow-xs disabled:opacity-50 transition cursor-pointer"
                      >
                        <Lock size={14} />
                        {passwordSaving ? 'Updating Password...' : 'Update My Password'}
                      </button>
                    </div>
                  </div>
                )}
                {/* SECTION 1: INSTITUTION & BRANDING */}
                {settingsSection === 'institution' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">
                        University / Institution Name
                      </label>
                      <input
                        type="text"
                        disabled={user?.role !== 'admin'}
                        value={settingsForm.institution_name}
                        onChange={(e) => setSettingsForm({ ...settingsForm, institution_name: e.target.value })}
                        className="w-full border border-slate-300 dark:border-stone-600 bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-3.5 py-2 text-sm disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-[#7a0000] dark:focus:ring-amber-500"
                        required
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">
                        Office / Section Title
                      </label>
                      <input
                        type="text"
                        disabled={user?.role !== 'admin'}
                        value={settingsForm.office_name}
                        onChange={(e) => setSettingsForm({ ...settingsForm, office_name: e.target.value })}
                        className="w-full border border-slate-300 dark:border-stone-600 bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-3.5 py-2 text-sm disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-[#7a0000] dark:focus:ring-amber-500"
                        required
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">
                        Active Fiscal Year
                      </label>
                      <input
                        type="text"
                        disabled={user?.role !== 'admin'}
                        value={settingsForm.fiscal_year}
                        onChange={(e) => setSettingsForm({ ...settingsForm, fiscal_year: e.target.value })}
                        placeholder="e.g., 2026"
                        className="w-full border border-slate-300 dark:border-stone-600 bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-3.5 py-2 text-sm disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-[#7a0000] dark:focus:ring-amber-500"
                        required
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">
                        Header System Subtitle
                      </label>
                      <input
                        type="text"
                        disabled={user?.role !== 'admin'}
                        value={settingsForm.system_subtitle}
                        onChange={(e) => setSettingsForm({ ...settingsForm, system_subtitle: e.target.value })}
                        className="w-full border border-slate-300 dark:border-stone-600 bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-3.5 py-2 text-sm disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-[#7a0000] dark:focus:ring-amber-500"
                        required
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">
                        Archive Section Heading
                      </label>
                      <input
                        type="text"
                        disabled={user?.role !== 'admin'}
                        value={settingsForm.archive_heading}
                        onChange={(e) => setSettingsForm({ ...settingsForm, archive_heading: e.target.value })}
                        className="w-full border border-slate-300 dark:border-stone-600 bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-3.5 py-2 text-sm disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-[#7a0000] dark:focus:ring-amber-500"
                        required
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">
                        Archive Section Subtitle
                      </label>
                      <input
                        type="text"
                        disabled={user?.role !== 'admin'}
                        value={settingsForm.archive_description}
                        onChange={(e) => setSettingsForm({ ...settingsForm, archive_description: e.target.value })}
                        className="w-full border border-slate-300 dark:border-stone-600 bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-3.5 py-2 text-sm disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-[#7a0000] dark:focus:ring-amber-500"
                        required
                      />
                    </div>
                  </div>
                )}

                {/* SECTION 2: DESK & REQUIRED PR/PO CODE RULES */}
                {settingsSection === 'archival' && (
                  <div className="space-y-5">
                    {/* PR & PO Required Code Format */}
                    <div className="p-4 rounded-xl bg-stone-50 dark:bg-[#252020] border border-stone-200 dark:border-stone-700 space-y-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 dark:border-stone-700 pb-2.5">
                        <div>
                          <div className="font-bold text-[#7a0000] dark:text-amber-300 text-xs">
                            PR &amp; PO Required Code Format
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-stone-400">
                            Define the required PR &amp; PO code prefixes when logging records (leave a prefix blank to allow any format).
                          </div>
                        </div>
                        <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-stone-200 cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={user?.role !== 'admin'}
                            checked={settingsForm.enforce_pr_po_format !== false}
                            onChange={(e) => setSettingsForm({ ...settingsForm, enforce_pr_po_format: e.target.checked })}
                            className="w-4 h-4 accent-[#7a0000] cursor-pointer disabled:opacity-50"
                          />
                          <span>Enforce Strict Format</span>
                        </label>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">
                            PR Required Prefix
                          </label>
                          <input
                            type="text"
                            disabled={user?.role !== 'admin'}
                            value={settingsForm.pr_prefix ?? ''}
                            onChange={(e) => setSettingsForm({ ...settingsForm, pr_prefix: e.target.value.toUpperCase() })}
                            placeholder="e.g., PR-2026-"
                            className="w-full border border-slate-300 dark:border-stone-600 bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-3 py-2 text-sm font-mono disabled:opacity-60"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">
                            PO Required Prefix
                          </label>
                          <input
                            type="text"
                            disabled={user?.role !== 'admin'}
                            value={settingsForm.po_prefix ?? ''}
                            onChange={(e) => setSettingsForm({ ...settingsForm, po_prefix: e.target.value.toUpperCase() })}
                            placeholder="e.g., PO-2026-"
                            className="w-full border border-slate-300 dark:border-stone-600 bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-3 py-2 text-sm font-mono disabled:opacity-60"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-[#151212] border border-stone-200 dark:border-stone-700 rounded-lg px-3 py-2 text-[11px]">
                        <span className="text-slate-500 dark:text-stone-400">Live Required PR/PO Sample:</span>
                        <span className="font-mono font-bold text-[#7a0000] dark:text-amber-300">
                          {(settingsForm.pr_prefix || 'PR-2026-').toUpperCase()}0142 •{' '}
                          {(settingsForm.po_prefix || 'PO-2026-').toUpperCase()}0098
                        </span>
                      </div>
                    </div>

                    {/* Table Capacity & Borrow Policy */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">
                          Default Table / Rack Capacity
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          placeholder="e.g., 50"
                          disabled={user?.role !== 'admin'}
                          value={settingsForm.default_box_capacity}
                          onChange={(e) =>
                            setSettingsForm({
                              ...settingsForm,
                              default_box_capacity: e.target.value.replace(/\D/g, '').slice(0, 4),
                            })
                          }
                          className="w-full border border-slate-300 dark:border-stone-600 bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-3.5 py-2 text-sm font-mono disabled:opacity-60"
                          required
                        />
                      </div>

                      <div>
                        <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">
                          Near-Full Warning (%)
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          placeholder="e.g., 80"
                          disabled={user?.role !== 'admin'}
                          value={settingsForm.box_warning_threshold}
                          onChange={(e) =>
                            setSettingsForm({
                              ...settingsForm,
                              box_warning_threshold: e.target.value.replace(/\D/g, '').slice(0, 3),
                            })
                          }
                          className="w-full border border-slate-300 dark:border-stone-600 bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-3.5 py-2 text-sm font-mono disabled:opacity-60"
                          required
                        />
                      </div>

                      <div>
                        <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">
                          Standard Borrow Period (Days)
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          placeholder="e.g., 7"
                          disabled={user?.role !== 'admin'}
                          value={settingsForm.default_borrow_days}
                          onChange={(e) =>
                            setSettingsForm({
                              ...settingsForm,
                              default_borrow_days: e.target.value.replace(/\D/g, '').slice(0, 3),
                            })
                          }
                          className="w-full border border-slate-300 dark:border-stone-600 bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-3.5 py-2 text-sm font-mono disabled:opacity-60"
                          required
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* SECTION 3: DISPLAY & CLOCK */}
                {settingsSection === 'display' && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-stone-50 dark:bg-[#252020] border border-stone-200 dark:border-stone-700">
                      <div>
                        <div className="font-bold text-slate-900 dark:text-stone-100">Color Theme Appearance</div>
                        <div className="text-[11px] text-slate-500 dark:text-stone-400">
                          Switch between White (Light) and Dark theme immediately.
                        </div>
                      </div>
                      <div className="flex items-center gap-1 bg-stone-200/80 dark:bg-[#151212] p-1 rounded-lg">
                        <button
                          type="button"
                          onClick={() => setDarkMode(false)}
                          className={`px-3 py-1.5 rounded-md text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                            !darkMode ? 'bg-white text-[#7a0000] shadow-xs' : 'text-stone-400 hover:text-white'
                          }`}
                        >
                          <Sun size={13} /> Light
                        </button>
                        <button
                          type="button"
                          onClick={() => setDarkMode(true)}
                          className={`px-3 py-1.5 rounded-md text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                            darkMode ? 'bg-[#7a0000] text-amber-300 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          <Moon size={13} /> Dark
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-stone-50 dark:bg-[#252020] border border-stone-200 dark:border-stone-700">
                      <div>
                        <div className="font-bold text-slate-900 dark:text-stone-100">Real-Time Clock Format</div>
                        <div className="text-[11px] text-slate-500 dark:text-stone-400">
                          Choose 12-hour (AM/PM) or 24-hour (military) time display.
                        </div>
                      </div>
                      <div className="flex items-center gap-1 bg-stone-200/80 dark:bg-[#151212] p-1 rounded-lg">
                        {[
                          { label: '12-Hour (AM/PM)', value: '12h' },
                          { label: '24-Hour', value: '24h' },
                        ].map((fmt) => (
                          <button
                            key={fmt.value}
                            type="button"
                            onClick={() => setSettingsForm({ ...settingsForm, time_format: fmt.value })}
                            className={`px-3 py-1.5 rounded-md text-xs font-bold transition cursor-pointer ${
                              settingsForm.time_format === fmt.value
                                ? 'bg-[#7a0000] text-amber-300 shadow-xs'
                                : 'text-slate-600 dark:text-stone-400 hover:text-slate-900 dark:hover:text-white'
                            }`}
                          >
                            {fmt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-stone-50 dark:bg-[#252020] border border-stone-200 dark:border-stone-700 cursor-pointer">
                      <div>
                        <div className="font-bold text-slate-900 dark:text-stone-100">Show Seconds on Live Clock</div>
                        <div className="text-[11px] text-slate-500 dark:text-stone-400">
                          Display ticking seconds in the top-right utility bar clock.
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={Boolean(settingsForm.show_seconds)}
                        onChange={(e) => setSettingsForm({ ...settingsForm, show_seconds: e.target.checked })}
                        className="w-4 h-4 accent-[#7a0000] cursor-pointer"
                      />
                    </label>

                    <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-stone-50 dark:bg-[#252020] border border-stone-200 dark:border-stone-700 cursor-pointer">
                      <div>
                        <div className="font-bold text-slate-900 dark:text-stone-100">Compact PR &amp; PO Table Density</div>
                        <div className="text-[11px] text-slate-500 dark:text-stone-400">
                          Fit more archived records on screen with tighter table row spacing.
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={Boolean(settingsForm.compact_table)}
                        onChange={(e) => setSettingsForm({ ...settingsForm, compact_table: e.target.checked })}
                        className="w-4 h-4 accent-[#7a0000] cursor-pointer"
                      />
                    </label>
                  </div>
                )}

                {/* SECTION 4: ACCOUNT & SECURITY POLICIES */}
                {settingsSection === 'security' && (
                  <div className="space-y-4">
                    <label className="flex items-center justify-between gap-4 p-4 rounded-xl bg-stone-50 dark:bg-[#252020] border border-stone-200 dark:border-stone-700 cursor-pointer">
                      <div>
                        <div className="font-bold text-slate-900 dark:text-stone-100">
                          Require System Administrator Approval for New Role Accounts
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-stone-400 mt-0.5">
                          When enabled, newly registered <strong>Supply Officer</strong> and <strong>Supply Staff</strong> accounts remain pending until verified and approved by the Admin.
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        disabled={user?.role !== 'admin'}
                        checked={Boolean(settingsForm.require_admin_approval)}
                        onChange={(e) => setSettingsForm({ ...settingsForm, require_admin_approval: e.target.checked })}
                        className="w-4 h-4 accent-[#7a0000] shrink-0 cursor-pointer disabled:opacity-50"
                      />
                    </label>

                    <label className="flex items-center justify-between gap-4 p-4 rounded-xl bg-stone-50 dark:bg-[#252020] border border-stone-200 dark:border-stone-700 cursor-pointer">
                      <div>
                        <div className="font-bold text-slate-900 dark:text-stone-100">
                          Allow Public Role Account Self-Registration
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-stone-400 mt-0.5">
                          Allows staff to submit account requests from the &ldquo;Create Role Account&rdquo; tab on the sign-in screen. Disable if only the Admin should create accounts.
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        disabled={user?.role !== 'admin'}
                        checked={Boolean(settingsForm.allow_self_registration)}
                        onChange={(e) => setSettingsForm({ ...settingsForm, allow_self_registration: e.target.checked })}
                        className="w-4 h-4 accent-[#7a0000] shrink-0 cursor-pointer disabled:opacity-50"
                      />
                    </label>
                  </div>
                )}
                {/* SECTION 5: DATABASE BACKUP & RESTORE (SUPPLY HEAD ONLY) */}
                {settingsSection === 'backup' && isAdmin && (
                  <div className="space-y-5">
                    {/* Live Database Snapshot Summary */}
                    <div className="p-4 rounded-xl bg-stone-50 dark:bg-[#252020] border border-stone-200 dark:border-stone-700 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-bold text-[#7a0000] dark:text-amber-300 text-xs flex items-center gap-1.5">
                            <Database size={14} /> Current Database Inventory
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-stone-400 mt-0.5">
                            Last Backup:{' '}
                            <strong className="text-slate-800 dark:text-stone-200">
                              {backupStatus?.last_backup_at || settings.last_backup_at
                                ? `${formatArchivedTimestamp(backupStatus?.last_backup_at || settings.last_backup_at, 'full')}${
                                    backupStatus?.last_backup_by ? ` by ${backupStatus.last_backup_by}` : ''
                                  }`
                                : 'No backup recorded yet'}
                            </strong>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={fetchBackupStatus}
                          disabled={backupLoading}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-stone-300 dark:border-stone-600 text-[11px] font-semibold text-slate-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                        >
                          <RotateCcw size={12} /> {backupLoading ? 'Loading...' : 'Refresh Counts'}
                        </button>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        {[
                          { label: 'PR/PO Docs', val: backupStatus?.counts?.documents ?? documents.length },
                          { label: 'Storage Boxes', val: backupStatus?.counts?.storage_locations ?? locations.length },
                          { label: 'Retrieval Logs', val: backupStatus?.counts?.retrieval_logs ?? 0 },
                          { label: 'Approval Reqs', val: backupStatus?.counts?.approval_requests ?? requestsList.length },
                          { label: 'User Accounts', val: backupStatus?.counts?.users ?? usersList.length },
                          { label: 'Audit Logs', val: backupStatus?.counts?.audit_logs ?? 0 },
                          { label: 'Settings Keys', val: backupStatus?.counts?.system_settings ?? 0 },
                        ].map((stat) => (
                          <div
                            key={stat.label}
                            className="bg-white dark:bg-[#151212] border border-stone-200 dark:border-stone-700 rounded-lg px-3 py-2"
                          >
                            <div className="text-[10px] font-semibold text-slate-400">{stat.label}</div>
                            <div className="text-base font-extrabold text-[#7a0000] dark:text-amber-300 tabular-nums">
                              {stat.val}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* 1-Click Export Full Backup */}
                    <div className="p-4 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-300 dark:border-emerald-700/60 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="font-bold text-emerald-900 dark:text-emerald-300 text-xs">
                          1. Export Full System Backup (.json)
                        </div>
                        <div className="text-[11px] text-emerald-800/80 dark:text-emerald-200/80 mt-0.5">
                          Downloads a complete snapshot of all Storage Boxes, PR/PO records, Borrow History, Requests, Users, Settings, and Audit Logs. Save a copy to a USB drive or cloud storage regularly.
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleExportBackup}
                        disabled={backupExporting}
                        className="inline-flex items-center gap-1.5 bg-emerald-700 hover:bg-emerald-800 text-white px-4 py-2.5 rounded-lg text-xs font-bold shadow-xs disabled:opacity-50 cursor-pointer shrink-0"
                      >
                        <Download size={14} />
                        {backupExporting ? 'Generating Backup...' : 'Download Full Backup'}
                      </button>
                    </div>

                    {/* Restore from Backup File */}
                    <div className="p-4 rounded-xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-300 dark:border-amber-600/50 space-y-3">
                      <div>
                        <div className="font-bold text-[#7a0000] dark:text-amber-300 text-xs flex items-center gap-1.5">
                          <AlertTriangle size={14} /> 2. Restore Database from Backup File (.json)
                        </div>
                        <div className="text-[11px] text-amber-900 dark:text-amber-200 mt-0.5">
                          Upload a previously exported ZPPSU DocuTrack <code className="font-mono font-bold">.json</code> backup file to recover tables, PR/PO records, and movement history.{' '}
                          <strong>Your current user passwords and latest Audit Logs are automatically preserved</strong> and will never be overwritten by an older backup.
                        </div>
                      </div>

                      <input
                        type="file"
                        accept=".json,application/json"
                        onChange={(e) => setRestoreFile(e.target.files?.[0] || null)}
                        className="w-full border border-amber-300 dark:border-amber-600/60 bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-200 rounded-lg px-3 py-2 text-xs"
                      />

                      <label className="flex items-start gap-2 text-[11px] text-amber-950 dark:text-amber-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={confirmRestore}
                          onChange={(e) => setConfirmRestore(e.target.checked)}
                          className="mt-0.5 accent-[#7a0000]"
                        />
                        <span>
                          I confirm that I want to replace the current database records with the contents of{' '}
                          <strong>{restoreFile ? restoreFile.name : 'the selected backup file'}</strong>.
                        </span>
                      </label>

                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={handleRestoreBackup}
                          disabled={!restoreFile || !confirmRestore || backupRestoring}
                          className="inline-flex items-center gap-1.5 bg-[#7a0000] hover:bg-[#5c0606] text-amber-300 px-4 py-2 rounded-lg text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                        >
                          <Upload size={14} />
                          {backupRestoring ? 'Restoring Database...' : 'Restore Backup Now'}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Bottom Save & Reset Footer */}
              {settingsSection !== 'backup' && settingsSection !== 'password' && (
                <div className="px-5 py-3.5 bg-stone-50 dark:bg-[#151212] border-t border-stone-200 dark:border-stone-700 flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={handleResetSettings}
                    disabled={settingsResetting || (!isAdmin && settingsSection !== 'display')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-stone-300 dark:border-stone-600 text-slate-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 text-xs font-semibold disabled:opacity-50 transition cursor-pointer"
                  >
                    <RotateCcw size={13} />
                    {settingsResetting ? 'Restoring...' : 'Reset to Defaults'}
                  </button>

                  <button
                    type="submit"
                    disabled={settingsSaving || (!isAdmin && settingsSection !== 'display')}
                    className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#7a0000] hover:bg-[#5c0606] text-amber-300 border border-amber-500/50 text-xs font-bold shadow-xs disabled:opacity-50 transition cursor-pointer"
                  >
                    <Save size={14} />
                    {settingsSaving ? 'Saving Settings...' : 'Save General Settings'}
                  </button>
                </div>
              )}
            </form>
          </div>
        )}
        </div>
      </main>

      {/* ========================================== */}
      {/* ========================================== */}
      {/* MODAL: VIEW TABLE / RACK CONTENTS          */}
      {/* ========================================== */}
      {(inspectedBox || boxLoading) && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-2.5 sm:p-4 z-50">
          <div className="bg-white dark:bg-[#1c1919] rounded-xl max-w-4xl w-full p-4 sm:p-6 shadow-xl max-h-[90vh] flex flex-col border-t-4 border-[#7a0000] dark:border-amber-500">
            {boxLoading ? (
              <div className="py-12 text-center text-sm text-slate-500 dark:text-stone-400">Loading location contents...</div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-stone-700 pb-4 mb-4">
                  <div className="flex items-center gap-3">
                    <div className="bg-amber-100 dark:bg-amber-500/20 text-[#7a0000] dark:text-amber-300 p-2.5 rounded-xl border border-amber-300 dark:border-amber-500/40">
                      <FolderOpen size={22} />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-bold text-slate-900 dark:text-stone-100">
                          {inspectedBox.zone_label
                            ? `${inspectedBox.location_code} — ${inspectedBox.zone_label}`
                            : inspectedBox.location_code}
                        </span>
                        <span className="bg-red-50 dark:bg-red-500/15 text-[#7a0000] dark:text-amber-300 border border-red-200 dark:border-red-500/40 text-xs font-bold px-2 py-0.5 rounded">
                          {inspectedBox.documents?.length || 0} / {inspectedBox.max_capacity} Docs
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 dark:text-stone-400 mt-0.5">
                        {getLocationTypeLabel(getLocationType(inspectedBox))} • {inspectedBox.shelf_no || 'Main Surface'}
                        {inspectedBox.description ? ` — ${inspectedBox.description}` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {canManageRecords && (
                      <button
                        onClick={() => openEditLocationModal(inspectedBox)}
                        className="inline-flex items-center gap-1 bg-amber-50 dark:bg-amber-500/15 hover:bg-amber-100 dark:hover:bg-amber-500/25 text-[#7a0000] dark:text-amber-300 border border-amber-300 dark:border-amber-500/40 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                      >
                        <Pencil size={13} /> Edit
                      </button>
                    )}
                    {canDeletePermanent && (
                      <button
                        onClick={() => {
                          setFormError('');
                          setDeleteTarget({ type: 'box', item: inspectedBox });
                        }}
                        className="inline-flex items-center gap-1 bg-red-50 dark:bg-red-500/15 hover:bg-red-100 dark:hover:bg-red-500/25 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-500/40 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                      >
                        <Trash2 size={13} /> Delete
                      </button>
                    )}
                    <button
                      onClick={() => setInspectedBox(null)}
                      className="p-1.5 rounded-lg bg-slate-100 dark:bg-stone-800 hover:bg-slate-200 dark:hover:bg-stone-700 text-slate-600 dark:text-stone-300 cursor-pointer"
                    >
                      <X size={18} />
                    </button>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto border border-slate-200 dark:border-stone-700 rounded-xl">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="bg-[#5c0606] dark:bg-[#380303] border-b border-amber-500 text-xs font-semibold text-amber-200">
                        <th className="py-2.5 px-4">PR &amp; PO Number</th>
                        <th className="py-2.5 px-4">Particulars &amp; Supplier</th>
                        <th className="py-2.5 px-4">Date &amp; Logged</th>
                        <th className="py-2.5 px-4">Status</th>
                        <th className="py-2.5 px-4 text-center">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-stone-700">
                      {(!inspectedBox.documents || inspectedBox.documents.length === 0) ? (
                        <tr>
                          <td colSpan="5" className="text-center py-10 text-slate-400 dark:text-stone-400 text-xs">
                            No PR/PO documents currently at this location.
                          </td>
                        </tr>
                      ) : (
                        inspectedBox.documents.map((doc) => (
                          <tr key={doc.id} className="hover:bg-amber-50/30 dark:hover:bg-amber-500/10">
                            <td className="py-3 px-4 whitespace-nowrap">
                              <div className="font-bold text-[#7a0000] dark:text-amber-400 text-xs">PR: {doc.pr_number}</div>
                              <div className="text-xs text-slate-600 dark:text-stone-300">PO: {doc.po_number}</div>
                            </td>
                            <td className="py-3 px-4">
                              <div className="font-semibold text-slate-900 dark:text-stone-100 text-xs">{doc.title_particulars}</div>
                              <div className="text-[11px] text-slate-500 dark:text-stone-400">{doc.supplier_name} • {doc.end_user_unit}</div>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap text-xs text-slate-600 dark:text-stone-300">
                              <div>{doc.date_completed}</div>
                              {doc.created_at && (
                                <div className="text-[10px] text-[#7a0000]/80 dark:text-amber-300/80 flex items-center gap-1 mt-0.5 font-medium">
                                  <Clock size={10} /> {formatArchivedTimestamp(doc.created_at, 'time')}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              {(() => {
                                const st = getStatusMeta(doc.physical_status);
                                return (
                                  <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${st.pillClass}`}>
                                    {st.label}
                                  </span>
                                );
                              })()}
                            </td>
                            <td className="py-3 px-4 text-center whitespace-nowrap">
                              <div className="inline-flex items-center justify-center gap-1.5">
                                <button
                                  onClick={() => {
                                    setInspectedBox(null);
                                    handleInspectDocument(doc.id);
                                  }}
                                  className="inline-flex items-center justify-center gap-1 w-[74px] h-7 bg-red-50 dark:bg-red-500/15 hover:bg-red-100 dark:hover:bg-red-500/25 text-[#7a0000] dark:text-amber-300 rounded text-xs font-semibold cursor-pointer"
                                >
                                  <Eye size={11} /> History
                                </button>
                                {canManageRecords && (
                                  <button
                                    onClick={() => openEditDocumentModal(doc)}
                                    title="Edit Record"
                                    className="inline-flex items-center justify-center w-7 h-7 bg-amber-50 dark:bg-amber-500/15 hover:bg-amber-100 dark:hover:bg-amber-500/25 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-500/40 rounded text-xs font-semibold cursor-pointer"
                                  >
                                    <Pencil size={11} />
                                  </button>
                                )}
                                {canManageRecords && (
                                  <button
                                    onClick={() => {
                                      setFormError('');
                                      setDeleteTarget({ type: 'document', item: doc });
                                    }}
                                    title="Delete PR / PO Record"
                                    className="inline-flex items-center justify-center w-7 h-7 bg-red-50 dark:bg-red-500/15 hover:bg-red-100 dark:hover:bg-red-500/25 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-500/40 rounded text-xs font-semibold cursor-pointer"
                                  >
                                    <Trash2 size={11} />
                                  </button>
                                )}
                                {isStaff && isDocAvailable(doc.physical_status) && !hasPendingCheckoutForDoc(doc.id) && (
                                  <button
                                    onClick={() => {
                                      setInspectedBox(null);
                                      openCheckoutRequestModal(doc);
                                    }}
                                    className="inline-flex items-center justify-center gap-1 w-[78px] h-7 bg-[#7a0000] hover:bg-[#5c0606] text-amber-300 rounded text-xs font-semibold cursor-pointer"
                                  >
                                    <Send size={11} /> Request
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="flex justify-between items-center pt-4 mt-4 border-t border-slate-200 dark:border-stone-700">
                  {canManageRecords ? (
                    <button
                      onClick={() => {
                        const boxId = inspectedBox.id;
                        setInspectedBox(null);
                        openAddDocumentModal(boxId);
                      }}
                      className="flex items-center gap-1.5 bg-[#7a0000] hover:bg-[#5c0606] text-amber-300 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      <Plus size={14} /> Log PR / PO to This Location
                    </button>
                  ) : (
                    <span className="text-[11px] text-slate-500 dark:text-stone-400">
                      Viewing table contents (Supply Staff)
                    </span>
                  )}
                  <button
                    onClick={() => setInspectedBox(null)}
                    className="px-4 py-2 rounded-lg border border-slate-300 dark:border-stone-600 text-slate-700 dark:text-stone-200 hover:bg-slate-50 dark:hover:bg-stone-800 text-xs font-semibold cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Slide-Over Details & Audit Trail Drawer */}
      {inspectedDoc && (
        <div className="fixed inset-0 bg-black/50 flex justify-end z-50">
          <div className="bg-white dark:bg-[#1c1919] w-full max-w-md h-full shadow-xl p-6 flex flex-col justify-between overflow-y-auto border-l-4 border-[#7a0000] dark:border-amber-500">
            <div className="space-y-5">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-stone-700 pb-3">
                <div>
                  <div className="text-xs font-semibold text-[#7a0000] dark:text-amber-400">ZPPSU Supply Section • Document History</div>
                  <div className="text-lg font-bold text-slate-900 dark:text-stone-100">PR: {inspectedDoc.pr_number}</div>
                </div>
                <button onClick={() => setInspectedDoc(null)} className="p-1.5 rounded-lg bg-slate-100 dark:bg-stone-800 hover:bg-slate-200 dark:hover:bg-stone-700 text-slate-600 dark:text-stone-300 cursor-pointer">
                  <X size={16} />
                </button>
              </div>

              <div className="bg-amber-50 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-500/40 rounded-xl p-3.5">
                <div className="text-[11px] font-bold uppercase text-[#7a0000] dark:text-amber-300 mb-1">
                  Holding Location ({getLocationTypeLabel(getLocationType(inspectedDoc.storage_location))})
                </div>
                <div className="text-sm font-bold text-slate-900 dark:text-stone-100 break-words">
                  {inspectedDoc.storage_location?.location_code}
                  {inspectedDoc.storage_location?.zone_label ? ` • ${inspectedDoc.storage_location.zone_label}` : ''}
                  {inspectedDoc.storage_location?.shelf_no ? ` ➔ ${inspectedDoc.storage_location.shelf_no}` : ''}
                </div>
              </div>

              {inspectedDoc.physical_status === 'released' && (
                <div className="bg-violet-50 dark:bg-violet-500/15 border border-violet-300 dark:border-violet-500/40 rounded-xl p-3.5 space-y-1 text-xs">
                  <div className="text-[11px] font-extrabold uppercase text-violet-700 dark:text-violet-300 flex items-center gap-1.5">
                    <ArrowUpRight size={13} /> Officially Released Document
                  </div>
                  <div className="text-slate-800 dark:text-stone-100">
                    Received By: <strong>{inspectedDoc.released_to || 'Recorded Receiver'}</strong>
                    {inspectedDoc.released_office ? ` (${inspectedDoc.released_office})` : ''}
                  </div>
                  {inspectedDoc.released_at && (
                    <div className="text-[11px] text-slate-500 dark:text-stone-400">
                      Released At: {formatArchivedTimestamp(inspectedDoc.released_at, 'full')}
                    </div>
                  )}
                  {inspectedDoc.release_remarks && (
                    <div className="text-[11px] text-slate-600 dark:text-stone-300">
                      Remarks: {inspectedDoc.release_remarks}
                    </div>
                  )}
                </div>
              )}

              <div className="bg-slate-50 dark:bg-[#252020] rounded-xl p-4 border border-slate-200 dark:border-stone-700 space-y-2 text-xs">
                <div className="flex justify-between gap-2"><span className="text-slate-500 dark:text-stone-400">PO Number:</span><span className="font-semibold text-slate-900 dark:text-stone-100">{inspectedDoc.po_number}</span></div>
                <div className="flex justify-between gap-2"><span className="text-slate-500 dark:text-stone-400">Particulars:</span><span className="font-semibold text-right text-slate-900 dark:text-stone-100">{inspectedDoc.title_particulars}</span></div>
                <div className="flex justify-between gap-2"><span className="text-slate-500 dark:text-stone-400">Supplier:</span><span className="font-semibold text-slate-900 dark:text-stone-100">{inspectedDoc.supplier_name}</span></div>
                <div className="flex justify-between gap-2"><span className="text-slate-500 dark:text-stone-400">End-User Unit:</span><span className="font-semibold text-slate-900 dark:text-stone-100">{inspectedDoc.end_user_unit}</span></div>
                <div className="flex justify-between gap-2"><span className="text-slate-500 dark:text-stone-400">Quantity:</span><span className="font-semibold text-slate-900 dark:text-stone-100">{inspectedDoc.quantity || 1}</span></div>
                {inspectedDoc.unit_price !== null && inspectedDoc.unit_price !== undefined && (
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500 dark:text-stone-400">Unit Price:</span>
                    <span className="font-semibold text-slate-900 dark:text-stone-100 tabular-nums">
                      ₱{Number(inspectedDoc.unit_price).toLocaleString('en-PH', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                )}
                {inspectedDoc.total_amount !== null && inspectedDoc.total_amount !== undefined && inspectedDoc.total_amount !== '' && (
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500 dark:text-stone-400">Total Amount:</span>
                    <span className="font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                      ₱{Number(inspectedDoc.total_amount).toLocaleString('en-PH', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                )}
                <div className="flex justify-between gap-2"><span className="text-slate-500 dark:text-stone-400">Date Completed:</span><span className="font-semibold text-slate-900 dark:text-stone-100">{inspectedDoc.date_completed}</span></div>
                <div className="flex justify-between gap-2 pt-2 mt-1 border-t border-slate-200 dark:border-stone-700">
                  <span className="text-slate-500 dark:text-stone-400 flex items-center gap-1">
                    <Clock size={12} className="text-[#7a0000] dark:text-amber-400" />
                    Time Archived:
                  </span>
                  <span className="font-bold text-[#7a0000] dark:text-amber-300 tabular-nums text-right">
                    {formatArchivedTimestamp(inspectedDoc.created_at, 'full')}
                  </span>
                </div>
                {inspectedDoc.encoder?.name && (
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500 dark:text-stone-400">Archived By:</span>
                    <span className="font-semibold text-slate-900 dark:text-stone-100">{inspectedDoc.encoder.name}</span>
                  </div>
                )}
              </div>

              <div>
                <div className="text-xs font-bold uppercase text-slate-500 dark:text-stone-400 mb-2">Borrow / Return / Movement History</div>
                {(!inspectedDoc.retrieval_logs || inspectedDoc.retrieval_logs.length === 0) ? (
                  <div className="text-xs text-slate-400 dark:text-stone-400 bg-slate-50 dark:bg-[#252020] p-3 rounded-lg border border-slate-200 dark:border-stone-700 text-center">
                    No borrow history recorded yet.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {inspectedDoc.retrieval_logs.map((log) => (
                      <div key={log.id} className="p-3 rounded-lg border border-slate-200 dark:border-stone-700 bg-white dark:bg-[#252020] text-xs">
                        <div className="flex justify-between font-semibold">
                          <span
                            className={
                              log.action === 'checked_out'
                                ? 'text-amber-700 dark:text-amber-400'
                                : log.action === 'released'
                                ? 'text-violet-700 dark:text-violet-300'
                                : log.action === 'relocated'
                                ? 'text-[#7a0000] dark:text-amber-300'
                                : 'text-emerald-700 dark:text-emerald-400'
                            }
                          >
                            {log.action === 'checked_out'
                              ? 'Checked Out (Borrowed)'
                              : log.action === 'released'
                              ? 'Officially Released'
                              : log.action === 'relocated'
                              ? 'Relocated'
                              : 'Returned / Received'}
                          </span>
                          <span className="text-slate-400 dark:text-stone-400 tabular-nums">
                            {formatArchivedTimestamp(log.logged_at, 'full')}
                          </span>
                        </div>
                        <div className="mt-1 text-slate-800 dark:text-stone-200">
                          {log.action === 'released' ? 'Received By:' : 'By / Borrower:'} <strong>{log.borrower_name}</strong>
                        </div>
                        {log.purpose && <div className="text-slate-500 dark:text-stone-400">Remarks: {log.purpose}</div>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-2 mt-6">
              {canManageRecords ? (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => openEditDocumentModal(inspectedDoc)}
                    className="flex items-center justify-center gap-1.5 py-2 rounded-lg bg-amber-50 dark:bg-amber-500/15 hover:bg-amber-100 dark:hover:bg-amber-500/25 text-[#7a0000] dark:text-amber-300 border border-amber-300 dark:border-amber-500/40 text-xs font-bold cursor-pointer"
                  >
                    <Pencil size={13} /> Edit Record
                  </button>
                  <button
                    onClick={() => {
                      setFormError('');
                      setDeleteTarget({ type: 'document', item: inspectedDoc });
                    }}
                    className="flex items-center justify-center gap-1.5 py-2 rounded-lg bg-red-50 dark:bg-red-500/15 hover:bg-red-100 dark:hover:bg-red-500/25 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-500/40 text-xs font-bold cursor-pointer"
                  >
                    <Trash2 size={13} /> Delete
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  {isDocAvailable(inspectedDoc.physical_status) && (
                    hasPendingCheckoutForDoc(inspectedDoc.id) ? (
                      <div className="w-full py-2 text-center rounded-lg bg-amber-50 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-500/40 text-amber-900 dark:text-amber-300 text-xs font-bold">
                        Request Pending Approval
                      </div>
                    ) : (
                      <button
                        onClick={() => {
                          const target = inspectedDoc;
                          setInspectedDoc(null);
                          openCheckoutRequestModal(target);
                        }}
                        className="w-full flex items-center justify-center gap-1.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-[#3b0202] text-xs font-extrabold cursor-pointer"
                      >
                        <Send size={13} /> Request Check-Out / Release
                      </button>
                    )
                  )}
                  {isDocAvailable(inspectedDoc.physical_status) ? (
                    <button
                      onClick={() => {
                        const target = inspectedDoc;
                        setInspectedDoc(null);
                        setFormError('');
                        setRelocReqForm({
                          document_id: target.id,
                          target_storage_location_id: target.storage_location_id || locations[0]?.id || '',
                          target_folder_no: '',
                          purpose: '',
                        });
                        setShowRelocReqModal(true);
                      }}
                      className="w-full flex items-center justify-center gap-1.5 py-2 rounded-lg bg-amber-50 dark:bg-amber-500/15 hover:bg-amber-100 dark:hover:bg-amber-500/25 text-[#7a0000] dark:text-amber-300 border border-amber-300 dark:border-amber-500/40 text-xs font-bold cursor-pointer"
                    >
                      <MoveRight size={13} /> Request Relocation
                    </button>
                  ) : (
                    <div className="w-full py-2 px-3 text-center rounded-lg bg-stone-100 dark:bg-stone-800/80 border border-stone-200 dark:border-stone-700 text-slate-500 dark:text-stone-400 text-[11px] font-semibold">
                      Cannot relocate while {inspectedDoc.physical_status === 'released' ? 'Released' : 'Borrowed'}.
                    </div>
                  )}
                </div>
              )}
              <button
                onClick={() => setInspectedDoc(null)}
                className="w-full py-2 rounded-lg bg-[#7a0000] hover:bg-[#5c0606] text-amber-300 text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 1: Archive / Edit Completed PR/PO */}
      {showDocModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-2.5 sm:p-4 z-50">
          <div className="bg-white dark:bg-[#1c1919] rounded-xl max-w-xl w-full p-4 sm:p-6 shadow-xl max-h-[92vh] overflow-y-auto border-t-4 border-[#7a0000] dark:border-amber-500">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-stone-700 pb-3 mb-4">
              <div className="text-base font-bold text-[#7a0000] dark:text-amber-400">
                {editingDoc ? `Edit PR ${editingDoc.pr_number} / PO ${editingDoc.po_number}` : 'Record / Archive PR & PO'}
              </div>
              <button
                onClick={() => {
                  setShowDocModal(false);
                  setEditingDoc(null);
                }}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-stone-200 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {formError && (
              <div className="bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs p-3 rounded-lg mb-4 font-medium">
                {formError}
              </div>
            )}

            {locations.length === 0 && (
              <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-500/50 text-amber-900 dark:text-amber-200 text-xs p-3.5 rounded-lg mb-4 flex items-center justify-between gap-2">
                <span>No tables, desks, or racks exist yet. Create a Table / Tray first before recording a PR/PO.</span>
                <button
                  type="button"
                  onClick={() => {
                    setShowDocModal(false);
                    openAddLocationModal();
                  }}
                  className="bg-[#7a0000] text-amber-300 px-3 py-1.5 rounded-md font-bold whitespace-nowrap cursor-pointer"
                >
                  + Add Table / Tray
                </button>
              </div>
            )}

            <form onSubmit={handleCreateDocument} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
              {enforcePrPoFormat && (reqPrPrefix || reqPoPrefix) && (
                <div className="sm:col-span-2 bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-600/40 rounded-lg px-3 py-2 text-[11px] text-amber-900 dark:text-amber-200">
                  <strong>Required Code Format (Admin Policy):</strong>{' '}
                  {reqPrPrefix && (
                    <>
                      PR: <code className="font-mono font-bold">{reqPrPrefix}0142</code>{' '}
                    </>
                  )}
                  {reqPoPrefix && (
                    <>
                      • PO: <code className="font-mono font-bold">{reqPoPrefix}0098</code>
                    </>
                  )}
                </div>
              )}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold text-slate-700 dark:text-stone-300">PR Number *</label>
                  {reqPrPrefix && (
                    <span className="text-[10px] font-mono font-bold text-slate-400 dark:text-stone-400">
                      {reqPrPrefix}No.
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  placeholder={`e.g., ${reqPrPrefix || 'PR-2026-08-'}0142`}
                  value={docForm.pr_number}
                  onChange={(e) => setDocForm({ ...docForm, pr_number: e.target.value })}
                  className={`w-full border bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-3 py-2 text-sm font-mono ${
                    isDuplicatePr || !isPrFormatValid
                      ? 'border-red-500 ring-1 ring-red-500'
                      : 'border-slate-300 dark:border-stone-600'
                  }`}
                  required
                />
                {!isPrFormatValid && (
                  <p className="text-[11px] font-semibold text-red-600 dark:text-red-400 mt-1">
                    Must start with &ldquo;{reqPrPrefix}&rdquo; (e.g., {reqPrPrefix}0142).
                  </p>
                )}
                {isDuplicatePr && (
                  <p className="text-[11px] font-semibold text-red-600 dark:text-red-400 mt-1">
                    PR Number &ldquo;{trimmedPr}&rdquo; already exists.
                  </p>
                )}
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold text-slate-700 dark:text-stone-300">PO Number *</label>
                  {reqPoPrefix && (
                    <span className="text-[10px] font-mono font-bold text-slate-400 dark:text-stone-400">
                      {reqPoPrefix}No.
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  placeholder={`e.g., ${reqPoPrefix || 'PO-2026-08-'}0098`}
                  value={docForm.po_number}
                  onChange={(e) => setDocForm({ ...docForm, po_number: e.target.value })}
                  className={`w-full border bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-3 py-2 text-sm font-mono ${
                    isDuplicatePo || !isPoFormatValid
                      ? 'border-red-500 ring-1 ring-red-500'
                      : 'border-slate-300 dark:border-stone-600'
                  }`}
                  required
                />
                {!isPoFormatValid && (
                  <p className="text-[11px] font-semibold text-red-600 dark:text-red-400 mt-1">
                    Must start with &ldquo;{reqPoPrefix}&rdquo; (e.g., {reqPoPrefix}0098).
                  </p>
                )}
                {isDuplicatePo && (
                  <p className="text-[11px] font-semibold text-red-600 dark:text-red-400 mt-1">
                    PO Number &ldquo;{trimmedPo}&rdquo; already exists.
                  </p>
                )}
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">Particulars / Title *</label>
                <input
                  type="text"
                  placeholder="e.g., Procurement of Office Bond Paper"
                  value={docForm.title_particulars}
                  onChange={(e) => setDocForm({ ...docForm, title_particulars: e.target.value })}
                  className="w-full border border-slate-300 dark:border-stone-600 bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-3 py-2 text-sm"
                  required
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">Supplier Name *</label>
                <input
                  type="text"
                  value={docForm.supplier_name}
                  onChange={(e) => setDocForm({ ...docForm, supplier_name: e.target.value })}
                  className="w-full border border-slate-300 dark:border-stone-600 bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-3 py-2 text-sm"
                  required
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">End-User Unit *</label>
                <input
                  type="text"
                  value={docForm.end_user_unit}
                  onChange={(e) => setDocForm({ ...docForm, end_user_unit: e.target.value })}
                  className="w-full border border-slate-300 dark:border-stone-600 bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-3 py-2 text-sm"
                  required
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">Quantity *</label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  placeholder="e.g., 10"
                  value={docForm.quantity}
                  onChange={(e) => updateDocPricing(e.target.value, docForm.unit_price)}
                  className="w-full border border-slate-300 dark:border-stone-600 bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-3 py-2 text-sm"
                  required
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">Unit Price / Amount Each (PHP)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="e.g., 250.00"
                  value={docForm.unit_price}
                  onChange={(e) => updateDocPricing(docForm.quantity, e.target.value)}
                  className="w-full border border-slate-300 dark:border-stone-600 bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">
                  Total Amount (PHP) <span className="text-[10px] font-bold text-[#7a0000] dark:text-amber-400">(Auto-Calculated)</span>
                </label>
                <div className="w-full border border-emerald-300 dark:border-emerald-600/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 rounded-lg px-3 py-2 text-sm font-extrabold tabular-nums flex items-center justify-between">
                  <span>
                    {docForm.total_amount !== '' && docForm.total_amount !== null
                      ? `₱${Number(docForm.total_amount).toLocaleString('en-PH', { minimumFractionDigits: 2 })}`
                      : '₱0.00'}
                  </span>
                  {docForm.unit_price !== '' && docForm.unit_price !== null && (
                    <span className="text-[10px] font-semibold text-emerald-700/80 dark:text-emerald-400/80">
                      {Math.max(1, parseInt(docForm.quantity, 10) || 1)} × ₱{Number(docForm.unit_price || 0).toLocaleString('en-PH', { minimumFractionDigits: 2 })}
                    </span>
                  )}
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">Date Completed *</label>
                <input
                  type="date"
                  value={docForm.date_completed}
                  onChange={(e) => setDocForm({ ...docForm, date_completed: e.target.value })}
                  className="w-full border border-slate-300 dark:border-stone-600 bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-3 py-2 text-sm"
                  required
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">
                  Table / Desk / Rack Spot *
                  {editingDoc && !isDocAvailable(editingDoc.physical_status) && (
                    <span className="ml-1.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                      (Locked while {editingDoc.physical_status === 'released' ? 'Released' : 'Borrowed'})
                    </span>
                  )}
                </label>
                <select
                  value={docForm.storage_location_id || locations[0]?.id || ''}
                  onChange={(e) => setDocForm({ ...docForm, storage_location_id: e.target.value })}
                  disabled={Boolean(editingDoc && !isDocAvailable(editingDoc.physical_status))}
                  className="w-full border border-slate-300 dark:border-stone-600 rounded-lg px-3 py-2 text-sm bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 disabled:opacity-60 disabled:cursor-not-allowed"
                  required
                >
                  {locations.length === 0 ? (
                    <option value="">-- No Location Available --</option>
                  ) : (
                    uniqueCabinets.map((cab) => (
                      <optgroup
                        key={cab}
                        label={cab === 'TABLES & DESKS' || cab === 'OPEN RACKS' ? cab : `Cabinet ${cab}`}
                      >
                        {locations
                          .filter((l) => l.cabinet_no === cab)
                          .map((loc) => (
                            <option key={loc.id} value={loc.id}>
                              {loc.zone_label
                                ? `${loc.location_code} — ${loc.zone_label} (${loc.shelf_no || 'Main'})`
                                : `${loc.location_code} — ${loc.description || 'Spot'}`}{' '}
                              ({loc.documents_count || 0}/{loc.max_capacity || 50})
                            </option>
                          ))}
                      </optgroup>
                    ))
                  )}
                </select>
                {editingDoc && !isDocAvailable(editingDoc.physical_status) && (
                  <p className="text-[11px] font-medium text-amber-800 dark:text-amber-300 mt-1">
                    This document is currently <strong>{editingDoc.physical_status === 'released' ? 'Released' : 'Borrowed'}</strong> and cannot be relocated until it is returned or re-received.
                  </p>
                )}
              </div>

              {isSelectedDocLocationActiveSurface && selectedDocBox && (
                <div className="sm:col-span-2 rounded-xl border border-sky-300 dark:border-sky-500/40 bg-sky-50/80 dark:bg-sky-950/30 px-3.5 py-2.5 text-[11px] text-sky-900 dark:text-sky-200 leading-relaxed">
                  <strong>Active {getLocationTypeLabel(getLocationType(selectedDocBox))} Selected:</strong> This PR/PO will be logged as{' '}
                  <strong>On Desk</strong> at <strong>{selectedDocBox.zone_label || selectedDocBox.location_code}</strong> ({selectedDocBox.shelf_no || 'Main Surface'}) so staff can use, borrow, or release it anytime.
                </div>
              )}
              <div className="sm:col-span-2 flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-stone-700">
                <button
                  type="button"
                  onClick={() => {
                    setShowDocModal(false);
                    setEditingDoc(null);
                  }}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-stone-600 text-slate-600 dark:text-stone-300 hover:bg-slate-50 dark:hover:bg-stone-800 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formSubmitting || locations.length === 0 || hasDocDuplicate || hasDocFormatError}
                  className="px-4 py-2 rounded-lg bg-[#7a0000] text-amber-300 font-semibold hover:bg-[#5c0606] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  {formSubmitting ? 'Saving...' : editingDoc ? 'Update Record' : 'Save Record'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: Add / Edit Holding Location (Table / Desk Tray, Open Rack, or Archive Box) */}
      {showLocModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-2.5 sm:p-4 z-50">
          <div className="bg-white dark:bg-[#1c1919] rounded-xl max-w-md w-full p-4 sm:p-6 shadow-xl max-h-[92vh] overflow-y-auto border-t-4 border-[#7a0000] dark:border-amber-500">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-stone-700 pb-3 mb-4">
              <div className="text-base font-bold text-[#7a0000] dark:text-amber-400">
                {editingLoc ? `Edit Location (${editingLoc.location_code})` : 'Add Holding Location'}
              </div>
              <button
                onClick={() => {
                  setShowLocModal(false);
                  setEditingLoc(null);
                }}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-stone-200 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {formError && (
              <div className="bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs p-3 rounded-lg mb-4 font-medium">
                {formError}
              </div>
            )}

            <form onSubmit={handleCreateLocation} className="space-y-3 text-xs">
              {/* Location Type Selector */}
              <div>
                <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1.5">Location Type *</label>
                <div className="grid grid-cols-2 gap-1.5 bg-stone-100 dark:bg-[#252020] p-1 rounded-xl">
                  {[
                    { id: 'desk_tray', label: 'Table / Desk Tray', prefix: 'TBL-' },
                    { id: 'file_rack', label: 'Open File Rack', prefix: 'RCK-' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setFormError('');
                        setLocForm((prev) => ({
                          ...prev,
                          location_type: opt.id,
                          location_code:
                            editingLoc && getLocationType(editingLoc) === opt.id
                              ? editingLoc.location_code
                              : getNextSuggestedCode(opt.prefix),
                        }));
                      }}
                      className={`py-2 px-2 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                        activeLocType === opt.id
                          ? 'bg-[#7a0000] text-amber-300 shadow-xs'
                          : 'text-slate-600 dark:text-stone-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {activeLocType === 'desk_tray' && !editingLoc && (
                <div className="space-y-1.5">
                  <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-stone-400">
                    Quick Supply Desk Presets (tap to auto-fill):
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {DESK_QUICK_PRESETS.map((preset) => (
                      <button
                        key={preset.zone_label}
                        type="button"
                        onClick={() =>
                          setLocForm((prev) => ({
                            ...prev,
                            zone_label: preset.zone_label,
                            shelf_no: preset.shelf_no,
                            description: preset.description,
                          }))
                        }
                        className="px-2.5 py-1 rounded-lg bg-sky-50 dark:bg-sky-500/15 hover:bg-sky-100 text-sky-800 dark:text-sky-200 border border-sky-200 dark:border-sky-500/40 text-[11px] font-semibold cursor-pointer"
                      >
                        + {preset.zone_label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">
                    {activeLocType === 'desk_tray' ? 'Table / Tray Code *' : 'Rack Code *'}
                  </label>
                  <input
                    type="text"
                    placeholder={activeLocType === 'desk_tray' ? 'TBL-01' : 'RCK-01'}
                    value={locForm.location_code}
                    onChange={(e) => setLocForm({ ...locForm, location_code: e.target.value.toUpperCase() })}
                    className={`w-full border bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-3 py-2 text-sm font-mono ${
                      normalizedSimpleCode && (!isSimpleCodeValid || isDuplicateBoxCode)
                        ? 'border-red-500 ring-1 ring-red-500'
                        : 'border-slate-300 dark:border-stone-600'
                    }`}
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">
                    {activeLocType === 'desk_tray' ? 'Tray / Stack Label' : 'Tier / Section'}
                  </label>
                  <input
                    type="text"
                    placeholder={activeLocType === 'desk_tray' ? 'e.g., For Release Tray' : 'e.g., Top Tier / Binder A'}
                    value={locForm.shelf_no}
                    onChange={(e) => setLocForm({ ...locForm, shelf_no: e.target.value })}
                    className="w-full border border-slate-300 dark:border-stone-600 bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">
                  {activeLocType === 'desk_tray' ? 'Table / Desk Name *' : 'Rack / Organizer Name *'}
                </label>
                <input
                  type="text"
                  placeholder={activeLocType === 'desk_tray' ? 'e.g., Supply Officer Table' : 'e.g., Active FY 2026 Rack'}
                  value={locForm.zone_label}
                  onChange={(e) => setLocForm({ ...locForm, zone_label: e.target.value })}
                  className="w-full border border-slate-300 dark:border-stone-600 bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-3 py-2 text-sm"
                  required
                />
              </div>

              {previewLocationCode && (
                <div
                  className={`flex items-center justify-between px-3 py-2 rounded-lg border text-[11px] font-semibold ${
                    isDuplicateBoxCode
                      ? 'bg-red-50 dark:bg-red-950/50 border-red-300 dark:border-red-700 text-red-700 dark:text-red-300'
                      : isLocFormValid
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300'
                      : 'bg-stone-50 dark:bg-[#252020] border-stone-200 dark:border-stone-700 text-slate-600 dark:text-stone-300'
                  }`}
                >
                  <span className="font-mono font-bold">{previewLocationCode}</span>
                  <span>
                    {isDuplicateBoxCode
                      ? 'Already Exists'
                      : isLocFormValid
                      ? 'Valid & Available'
                      : 'Enter Name / Check Format'}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">Description</label>
                  <input
                    type="text"
                    placeholder={
                      activeLocType === 'desk_tray'
                        ? 'e.g., Active PR/POs awaiting release'
                        : 'e.g., 2026 Q2 Completed PR/POs'
                    }
                    value={locForm.description}
                    onChange={(e) => setLocForm({ ...locForm, description: e.target.value })}
                    className="w-full border border-slate-300 dark:border-stone-600 bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">
                    Max Docs *
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    placeholder="e.g., 50"
                    value={locForm.max_capacity}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '').slice(0, 4);
                      setLocForm({ ...locForm, max_capacity: digits });
                    }}
                    className="w-full border border-slate-300 dark:border-stone-600 bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-3 py-2 text-sm font-mono"
                    required
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-stone-700">
                <button
                  type="button"
                  onClick={() => {
                    setShowLocModal(false);
                    setEditingLoc(null);
                  }}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-stone-600 text-slate-600 dark:text-stone-300 hover:bg-slate-50 dark:hover:bg-stone-800 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formSubmitting || !isLocFormValid}
                  className="px-4 py-2 rounded-lg bg-[#7a0000] text-amber-300 font-semibold hover:bg-[#5c0606] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  {formSubmitting ? 'Saving...' : editingLoc ? 'Update Location' : `Save ${getLocationTypeLabel(activeLocType)}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 3: Issue (Borrow / Official Release) or Return / Re-Receive Document */}
      {selectedDocForLog && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-3 sm:p-4 z-50">
          <div className="bg-white dark:bg-[#1c1919] rounded-xl max-w-md w-full p-5 sm:p-6 shadow-xl border-t-4 border-[#7a0000] dark:border-amber-500 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-2 mb-3">
              <div>
                <div className="text-base font-bold text-[#7a0000] dark:text-amber-400">
                  {logForm.action === 'released'
                    ? 'Officially Release Document'
                    : logForm.action === 'checked_out'
                      ? 'Temporarily Check-Out (Borrow)'
                      : selectedDocForLog.physical_status === 'released'
                        ? 'Log Re-Receipt Back to Supply Section'
                        : 'Return Document'}
                </div>
                <div className="text-xs text-slate-500 dark:text-stone-400">
                  PR: {selectedDocForLog.pr_number} • PO: {selectedDocForLog.po_number}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDocForLog(null)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-stone-200 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {logForm.action !== 'returned' && (
              <div className="grid grid-cols-2 gap-1.5 bg-stone-100 dark:bg-[#252020] p-1 rounded-xl mb-3">
                <button
                  type="button"
                  onClick={() => setLogForm((prev) => ({ ...prev, action: 'released' }))}
                  className={`py-2 px-2 rounded-lg text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1 ${
                    logForm.action === 'released'
                      ? 'bg-violet-700 text-white shadow-xs'
                      : 'text-slate-600 dark:text-stone-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <ArrowUpRight size={13} /> Official Release
                </button>
                <button
                  type="button"
                  onClick={() => setLogForm((prev) => ({ ...prev, action: 'checked_out' }))}
                  className={`py-2 px-2 rounded-lg text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1 ${
                    logForm.action === 'checked_out'
                      ? 'bg-[#7a0000] text-amber-300 shadow-xs'
                      : 'text-slate-600 dark:text-stone-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Clock size={13} /> Borrow (Returnable)
                </button>
              </div>
            )}

            <div
              className={`rounded-lg px-3 py-2 text-[11px] mb-3 border ${
                logForm.action === 'released'
                  ? 'bg-violet-50 dark:bg-violet-950/35 border-violet-200 dark:border-violet-500/40 text-violet-900 dark:text-violet-200'
                  : logForm.action === 'checked_out'
                    ? 'bg-amber-50 dark:bg-amber-950/35 border-amber-200 dark:border-amber-600/40 text-amber-900 dark:text-amber-200'
                    : 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-600/40 text-emerald-900 dark:text-emerald-200'
              }`}
            >
              {logForm.action === 'released'
                ? 'Marks the PR/PO as officially released/handed out to another office (will NOT be flagged as overdue).'
                : logForm.action === 'checked_out'
                  ? `Temporarily loaned out and expected back within ${settings.default_borrow_days || 7} days.`
                  : 'Returns the document back to its assigned Table / Rack / Archive Box.'}
            </div>

            {formError && (
              <div className="bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs p-3 rounded-lg mb-4 font-medium">
                {formError}
              </div>
            )}

            <form onSubmit={handleCreateLog} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">
                  {logForm.action === 'released'
                    ? 'Received By (Name) *'
                    : logForm.action === 'checked_out'
                      ? 'Borrower / Staff Name *'
                      : 'Returned By / Received From *'}
                </label>
                <input
                  type="text"
                  placeholder={logForm.action === 'released' ? 'e.g., Ms. Maria Reyes' : 'e.g., Juan Dela Cruz'}
                  value={logForm.borrower_name}
                  onChange={(e) => setLogForm({ ...logForm, borrower_name: e.target.value })}
                  className="w-full border border-slate-300 dark:border-stone-600 bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-3 py-2 text-sm"
                  required
                />
              </div>

              {logForm.action === 'released' && (
                <div className="space-y-1.5">
                  <label className="block font-semibold text-slate-700 dark:text-stone-300">
                    Receiving Office / Unit *
                  </label>
                  <input
                    type="text"
                    placeholder="e.g., Accounting Office, Budget Office, BAC..."
                    value={logForm.released_office}
                    onChange={(e) => setLogForm({ ...logForm, released_office: e.target.value })}
                    className="w-full border border-slate-300 dark:border-stone-600 bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-3 py-2 text-sm"
                    required
                  />
                  <div className="flex flex-wrap gap-1">
                    {COMMON_RELEASE_OFFICES.map((office) => (
                      <button
                        key={office}
                        type="button"
                        onClick={() => setLogForm((prev) => ({ ...prev, released_office: office }))}
                        className={`px-2 py-0.5 rounded-md text-[10.5px] font-semibold border cursor-pointer transition ${
                          logForm.released_office === office
                            ? 'bg-violet-700 text-white border-violet-700'
                            : 'bg-stone-50 dark:bg-[#252020] text-slate-600 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:border-violet-400'
                        }`}
                      >
                        {office}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">Purpose / Remarks</label>
                <textarea
                  rows="2"
                  placeholder={
                    logForm.action === 'released'
                      ? 'e.g., Forwarded for voucher processing / disbursement'
                      : 'e.g., Audit verification / reference copy'
                  }
                  value={logForm.purpose}
                  onChange={(e) => setLogForm({ ...logForm, purpose: e.target.value })}
                  className="w-full border border-slate-300 dark:border-stone-600 bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-stone-700">
                <button type="button" onClick={() => setSelectedDocForLog(null)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-stone-600 text-slate-600 dark:text-stone-300 hover:bg-slate-50 dark:hover:bg-stone-800 font-semibold cursor-pointer">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formSubmitting}
                  className={`px-4 py-2 rounded-lg font-bold disabled:opacity-50 cursor-pointer ${
                    logForm.action === 'released'
                      ? 'bg-violet-700 hover:bg-violet-800 text-white'
                      : logForm.action === 'checked_out'
                        ? 'bg-[#7a0000] hover:bg-[#5c0606] text-amber-300'
                        : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  }`}
                >
                  {formSubmitting
                    ? 'Saving...'
                    : logForm.action === 'released'
                      ? 'Confirm Official Release'
                      : logForm.action === 'checked_out'
                        ? 'Confirm Check-Out'
                        : 'Confirm Return'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 4: Create / Edit Role Account (Admin) */}
      {showUserModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-[#1c1919] rounded-xl max-w-md w-full p-6 shadow-xl border-t-4 border-[#7a0000] dark:border-amber-500">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-stone-700 pb-3 mb-4">
              <div className="text-base font-bold text-[#7a0000] dark:text-amber-400">
                {editingUser ? `Edit Account: ${editingUser.name}` : 'Create Role Account'}
              </div>
              <button
                onClick={() => {
                  setShowUserModal(false);
                  setEditingUser(null);
                }}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-stone-200 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {formError && (
              <div className="bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs p-3 rounded-lg mb-4 font-medium">
                {formError}
              </div>
            )}

            <form onSubmit={handleSaveUser} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">Full Name *</label>
                <input
                  type="text"
                  placeholder="e.g., ZPPSU Supply Officer"
                  value={userForm.name}
                  onChange={(e) => setUserForm({ ...userForm, name: e.target.value })}
                  className="w-full border border-slate-300 dark:border-stone-600 bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-3 py-2 text-sm"
                  required
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">Email Address *</label>
                <input
                  type="email"
                  placeholder="e.g., officer@docutrack.local"
                  value={userForm.email}
                  onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
                  className="w-full border border-slate-300 dark:border-stone-600 bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-3 py-2 text-sm"
                  required
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">Specific Role *</label>
                <select
                  value={userForm.role}
                  onChange={(e) => setUserForm({ ...userForm, role: e.target.value })}
                  className="w-full border border-slate-300 dark:border-stone-600 rounded-lg px-3 py-2 text-sm bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100"
                >
                  <option value="supply_officer">Supply Officer</option>
                  <option value="supply_staff">Supply Staff</option>
                  <option value="admin">Supply Head (System Admin)</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">
                  {editingUser ? 'New Password (leave blank to keep current)' : 'Password (min. 6 characters) *'}
                </label>
                <input
                  type="password"
                  minLength={editingUser ? undefined : 6}
                  placeholder="••••••••"
                  value={userForm.password}
                  onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                  className="w-full border border-slate-300 dark:border-stone-600 bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-3 py-2 text-sm"
                  required={!editingUser}
                />
              </div>

              <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-500/50 rounded-lg p-3">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={userForm.is_active}
                    onChange={(e) => setUserForm({ ...userForm, is_active: e.target.checked })}
                    className="mt-0.5 accent-[#7a0000]"
                  />
                  <div>
                    <div className="font-bold text-[#7a0000] dark:text-amber-300">Verified &amp; Approved by Admin</div>
                    <div className="text-[11px] text-slate-600 dark:text-stone-300">
                      Leave unchecked to require Admin verification before this user can sign in to the system.
                    </div>
                  </div>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-stone-700">
                <button
                  type="button"
                  onClick={() => {
                    setShowUserModal(false);
                    setEditingUser(null);
                  }}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-stone-600 text-slate-600 dark:text-stone-300 hover:bg-slate-50 dark:hover:bg-stone-800 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formSubmitting}
                  className="px-4 py-2 rounded-lg bg-[#7a0000] text-amber-300 font-semibold hover:bg-[#5c0606] disabled:opacity-50 cursor-pointer"
                >
                  {formSubmitting ? 'Saving...' : editingUser ? 'Update Account' : 'Create Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 5: Confirm Delete (Table/Rack, Document, or User Account) */}
      {deleteTarget && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-[#1c1919] rounded-xl max-w-md w-full p-6 shadow-xl border-t-4 border-red-600">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-stone-700 pb-3 mb-3">
              <div className="text-base font-bold text-red-700 dark:text-red-400">
                {deleteTarget.type === 'box'
                  ? 'Delete Table / Holding Location'
                  : deleteTarget.type === 'user'
                  ? 'Remove / Reject Account'
                  : 'Delete PR / PO Record'}
              </div>
              <button
                onClick={() => {
                  setDeleteTarget(null);
                  setForceDeleteBox(false);
                  setFormError('');
                }}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-stone-200 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="text-xs text-slate-600 dark:text-stone-300 space-y-2 mb-4">
              {deleteTarget.type === 'box' ? (
                <>
                  <p>
                    Are you sure you want to permanently delete{' '}
                    <strong className="text-slate-900 dark:text-stone-100">
                      {deleteTarget.item.zone_label
                        ? `${deleteTarget.item.location_code} (${deleteTarget.item.zone_label})`
                        : deleteTarget.item.location_code}
                    </strong>
                    ?
                  </p>
                  {(deleteTarget.item.documents_count || deleteTarget.item.documents?.length || 0) > 0 && (
                    <label className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-500/50 text-amber-900 dark:text-amber-200 cursor-pointer mt-2">
                      <input
                        type="checkbox"
                        checked={forceDeleteBox}
                        onChange={(e) => setForceDeleteBox(e.target.checked)}
                        className="mt-0.5 accent-red-600"
                      />
                      <span>
                        <strong>
                          Also permanently delete the{' '}
                          {deleteTarget.item.documents_count || deleteTarget.item.documents?.length} logged PR/PO record(s)
                        </strong>{' '}
                        assigned to this location.
                      </span>
                    </label>
                  )}
                </>
              ) : deleteTarget.type === 'user' ? (
                <p>
                  Are you sure you want to remove the account for{' '}
                  <strong className="text-slate-900 dark:text-stone-100">{deleteTarget.item.name}</strong> (
                  {formatRoleLabel(deleteTarget.item.role)} • {deleteTarget.item.email})?
                </p>
              ) : (
                <p>
                  Are you sure you want to permanently delete{' '}
                  <strong className="text-slate-900 dark:text-stone-100">
                    PR: {deleteTarget.item.pr_number} / PO: {deleteTarget.item.po_number}
                  </strong>{' '}
                  ({deleteTarget.item.title_particulars})?
                </p>
              )}
            </div>

            {formError && (
              <div className="bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs p-3 rounded-lg mb-4 font-medium">
                {formError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-stone-700 text-xs">
              <button
                type="button"
                onClick={() => {
                  setDeleteTarget(null);
                  setForceDeleteBox(false);
                  setFormError('');
                }}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-stone-600 text-slate-600 dark:text-stone-300 hover:bg-slate-50 dark:hover:bg-stone-800 font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={formSubmitting}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold disabled:opacity-50 cursor-pointer"
              >
                {formSubmitting ? 'Deleting...' : 'Yes, Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 6: Help & Resources (System Guide, Keyboard Shortcuts, About DocuTrack) */}
      {helpModal && (
        <div
          className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50"
          onClick={() => setHelpModal(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="utility-popover-enter bg-white dark:bg-[#1c1919] rounded-xl max-w-md w-full shadow-xl overflow-hidden border-t-4 border-[#7a0000] dark:border-amber-500"
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-stone-700">
              <div className="flex items-center gap-2 text-sm font-bold text-[#7a0000] dark:text-amber-400">
                {helpModal === 'guide' && (
                  <>
                    <BookOpen size={16} /> System Guide
                  </>
                )}
                {helpModal === 'shortcuts' && (
                  <>
                    <Keyboard size={16} /> Keyboard Shortcuts
                  </>
                )}
                {helpModal === 'about' && (
                  <>
                    <Info size={16} /> About DocuTrack
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={() => setHelpModal(null)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-stone-200 cursor-pointer"
              >
                <X size={17} />
              </button>
            </div>

            <div className="p-5 text-xs text-slate-600 dark:text-stone-300 space-y-3">
              {helpModal === 'guide' && (
                <>
                  <div className="p-3 rounded-lg bg-stone-50 dark:bg-[#252020] border border-stone-200 dark:border-stone-700">
                    <div className="font-bold text-[#7a0000] dark:text-amber-300 mb-0.5">1. Organizing Tables, Trays &amp; Racks</div>
                    Use the <strong>Tables &amp; Trays</strong> tab to label Supply Section desks, incoming tables, for-release counters, and open file racks (e.g., TBL-01 — Supply Officer Desk).
                  </div>
                  <div className="p-3 rounded-lg bg-stone-50 dark:bg-[#252020] border border-stone-200 dark:border-stone-700">
                    <div className="font-bold text-[#7a0000] dark:text-amber-300 mb-0.5">2. Logging &amp; Locating Active PR / POs</div>
                    Click <strong>+ Record PR / PO</strong> to log each document and assign it to its current table, desk tray, or open rack.
                  </div>
                  <div className="p-3 rounded-lg bg-stone-50 dark:bg-[#252020] border border-stone-200 dark:border-stone-700">
                    <div className="font-bold text-[#7a0000] dark:text-amber-300 mb-0.5">3. Official Releases, Borrows &amp; Audit Trail</div>
                    Use <strong>Issue / Release</strong> on any record to log official releases to Accounting, Budget, BAC, or End-Users — or track returnable borrows with complete audit history.
                  </div>
                </>
              )}

              {helpModal === 'shortcuts' && (
                <div className="divide-y divide-stone-100 dark:divide-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg overflow-hidden">
                  {[
                    { keys: '/', desc: 'Focus PR & PO search input' },
                    { keys: 'Alt + D', desc: 'Toggle Light / Dark mode' },
                    { keys: 'Alt + S', desc: 'Open General Settings' },
                    { keys: 'Alt + 1', desc: 'Switch to PR & PO Locator tab' },
                    { keys: 'Alt + 2', desc: 'Switch to Tables & Trays tab' },
                    { keys: 'Alt + 3', desc: 'Switch to Accounts & Approvals (Admin)' },
                    { keys: 'Esc', desc: 'Close open dropdowns or help window' },
                  ].map((item) => (
                    <div
                      key={item.keys}
                      className="flex items-center justify-between px-3.5 py-2.5 bg-white dark:bg-[#252020]"
                    >
                      <span className="text-slate-700 dark:text-stone-200 font-medium">{item.desc}</span>
                      <kbd className="px-2 py-0.5 rounded bg-stone-100 dark:bg-[#151212] border border-stone-300 dark:border-stone-600 text-[11px] font-mono font-bold text-[#7a0000] dark:text-amber-300">
                        {item.keys}
                      </kbd>
                    </div>
                  ))}
                </div>
              )}

              {helpModal === 'about' && (
                <div className="text-center space-y-2.5 py-1">
                  <img
                    src="/zppsu-logo.png"
                    alt="ZPPSU Seal"
                    className="w-16 h-16 mx-auto object-contain drop-shadow"
                  />
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#7a0000] dark:text-amber-400">
                      Zamboanga Peninsula Polytechnic State University
                    </div>
                    <div className="text-base font-extrabold text-slate-900 dark:text-stone-100">
                      ZPPSU Supply Section • DocuTrack
                    </div>
                    <div className="text-xs text-slate-500 dark:text-stone-400 mt-0.5">
                      PR &amp; PO Desk &amp; Release Tracking System
                    </div>
                  </div>
                  <div className="bg-stone-50 dark:bg-[#252020] border border-stone-200 dark:border-stone-700 rounded-lg p-3 text-[11px] text-slate-600 dark:text-stone-300 leading-relaxed">
                    Designed for the ZPPSU Supply Section to track active PR &amp; PO documents across desks, trays, and open racks — with official office release logs, borrow tracking, and complete audit trails.
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-end px-5 py-3 border-t border-slate-200 dark:border-stone-700 bg-stone-50/70 dark:bg-[#151212]">
              <button
                type="button"
                onClick={() => setHelpModal(null)}
                className="px-4 py-1.5 rounded-lg bg-[#7a0000] hover:bg-[#5c0606] text-amber-300 text-xs font-bold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 7: Request Document Check-Out or Official Release (Supply Staff) */}
      {checkoutRequestDoc && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-[#1c1919] rounded-xl max-w-md w-full p-6 shadow-xl border-t-4 border-[#7a0000] dark:border-amber-500 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-stone-700 pb-3 mb-3">
              <div>
                <div className="text-base font-bold text-[#7a0000] dark:text-amber-400">
                  {checkoutReqForm.request_type === 'release' ? 'Request Official Release' : 'Request Document Check-Out'}
                </div>
                <div className="text-xs text-slate-500 dark:text-stone-400">
                  PR: {checkoutRequestDoc.pr_number} • PO: {checkoutRequestDoc.po_number}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCheckoutRequestDoc(null)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-stone-200 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5 bg-stone-100 dark:bg-[#252020] p-1 rounded-xl mb-3">
              <button
                type="button"
                onClick={() => setCheckoutReqForm((prev) => ({ ...prev, request_type: 'checkout' }))}
                className={`py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                  checkoutReqForm.request_type !== 'release'
                    ? 'bg-[#7a0000] text-amber-300 shadow-xs'
                    : 'text-slate-600 dark:text-stone-300'
                }`}
              >
                Borrow (Returnable)
              </button>
              <button
                type="button"
                onClick={() => setCheckoutReqForm((prev) => ({ ...prev, request_type: 'release' }))}
                className={`py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                  checkoutReqForm.request_type === 'release'
                    ? 'bg-violet-700 text-white shadow-xs'
                    : 'text-slate-600 dark:text-stone-300'
                }`}
              >
                Official Release
              </button>
            </div>

            <div className="bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-600/40 rounded-lg p-2.5 text-[11px] text-amber-900 dark:text-amber-200 mb-3">
              <strong>Location:</strong>{' '}
              {checkoutRequestDoc.storage_location?.zone_label
                ? `${checkoutRequestDoc.storage_location.location_code} (${checkoutRequestDoc.storage_location.zone_label})`
                : checkoutRequestDoc.storage_location?.location_code}
              . Your request will be reviewed by the Supply Officer or Supply Head.
            </div>

            {formError && (
              <div className="bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs p-3 rounded-lg mb-3 font-medium">
                {formError}
              </div>
            )}

            <form onSubmit={handleSubmitCheckoutRequest} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">
                  {checkoutReqForm.request_type === 'release' ? 'Receiver Name *' : 'Borrower Name *'}
                </label>
                <input
                  type="text"
                  value={checkoutReqForm.borrower_name}
                  onChange={(e) => setCheckoutReqForm({ ...checkoutReqForm, borrower_name: e.target.value })}
                  placeholder="e.g., Juan Dela Cruz"
                  className="w-full border border-slate-300 dark:border-stone-600 bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-3 py-2 text-sm"
                  required
                />
              </div>
              {checkoutReqForm.request_type === 'release' && (
                <div className="space-y-1.5">
                  <label className="block font-semibold text-slate-700 dark:text-stone-300">Receiving Office *</label>
                  <input
                    type="text"
                    value={checkoutReqForm.released_office}
                    onChange={(e) => setCheckoutReqForm({ ...checkoutReqForm, released_office: e.target.value })}
                    placeholder="e.g., Accounting Office, Budget Office..."
                    className="w-full border border-slate-300 dark:border-stone-600 bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-3 py-2 text-sm"
                    required
                  />
                  <div className="flex flex-wrap gap-1">
                    {COMMON_RELEASE_OFFICES.map((office) => (
                      <button
                        key={office}
                        type="button"
                        onClick={() => setCheckoutReqForm((prev) => ({ ...prev, released_office: office }))}
                        className="px-2 py-0.5 rounded-md text-[10.5px] font-semibold bg-stone-50 dark:bg-[#252020] text-slate-600 dark:text-stone-300 border border-stone-200 dark:border-stone-700 hover:border-violet-400 cursor-pointer"
                      >
                        {office}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div>
                <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">
                  {checkoutReqForm.request_type === 'release' ? 'Release Remarks / Purpose *' : 'Purpose / Reason for Check-Out *'}
                </label>
                <textarea
                  rows="3"
                  value={checkoutReqForm.purpose}
                  onChange={(e) => setCheckoutReqForm({ ...checkoutReqForm, purpose: e.target.value })}
                  placeholder={
                    checkoutReqForm.request_type === 'release'
                      ? 'e.g., Forwarded to Accounting for voucher processing'
                      : 'e.g., COA audit verification / end-user copy request'
                  }
                  className="w-full border border-slate-300 dark:border-stone-600 bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-3 py-2 text-sm"
                  required
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-stone-700">
                <button
                  type="button"
                  onClick={() => setCheckoutRequestDoc(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-stone-600 text-slate-600 dark:text-stone-300 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formSubmitting}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg font-bold disabled:opacity-50 cursor-pointer ${
                    checkoutReqForm.request_type === 'release'
                      ? 'bg-violet-700 hover:bg-violet-800 text-white'
                      : 'bg-[#7a0000] hover:bg-[#5c0606] text-amber-300'
                  }`}
                >
                  <Send size={13} />{' '}
                  {formSubmitting
                    ? 'Submitting...'
                    : checkoutReqForm.request_type === 'release'
                      ? 'Submit Release Request'
                      : 'Submit Check-Out Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 8: Submit Relocation Request (Supply Staff) */}
      {showRelocReqModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-[#1c1919] rounded-xl max-w-md w-full p-6 shadow-xl border-t-4 border-[#7a0000] dark:border-amber-500">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-stone-700 pb-3 mb-4">
              <div className="text-base font-bold text-[#7a0000] dark:text-amber-400">Submit Relocation Request</div>
              <button
                type="button"
                onClick={() => setShowRelocReqModal(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-stone-200 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {formError && (
              <div className="bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs p-3 rounded-lg mb-3 font-medium">
                {formError}
              </div>
            )}

            <form onSubmit={handleSubmitRelocationRequest} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">Document to Relocate *</label>
                <select
                  value={relocReqForm.document_id}
                  onChange={(e) => setRelocReqForm({ ...relocReqForm, document_id: e.target.value })}
                  className="w-full border border-slate-300 dark:border-stone-600 bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-3 py-2 text-sm"
                  required
                >
                  <option value="">-- Select On-Desk PR / PO --</option>
                  {documents
                    .filter((d) => isDocAvailable(d.physical_status))
                    .map((d) => (
                      <option key={d.id} value={d.id}>
                        PR {d.pr_number} / PO {d.po_number} ({d.storage_location?.zone_label || d.storage_location?.location_code})
                      </option>
                    ))}
                </select>
                <p className="text-[10.5px] text-slate-500 dark:text-stone-400 mt-1">
                  Only documents currently <strong>On Desk</strong> can be relocated. Borrowed and Released documents are excluded.
                </p>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">Target Location (Table / Desk / Rack) *</label>
                <select
                  value={relocReqForm.target_storage_location_id}
                  onChange={(e) => setRelocReqForm({ ...relocReqForm, target_storage_location_id: e.target.value })}
                  className="w-full border border-slate-300 dark:border-stone-600 bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-3 py-2 text-sm"
                  required
                >
                  <option value="">-- Select Target Location --</option>
                  {locations.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.zone_label ? `${l.location_code} — ${l.zone_label}` : `${l.location_code} — ${l.description || 'Spot'}`} ({l.documents_count || 0}/{l.max_capacity})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">Reason for Relocation *</label>
                <textarea
                  rows="2"
                  value={relocReqForm.purpose}
                  onChange={(e) => setRelocReqForm({ ...relocReqForm, purpose: e.target.value })}
                  placeholder="e.g., Moving PR/PO from Receiving Table to Supply Officer Desk"
                  className="w-full border border-slate-300 dark:border-stone-600 bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-3 py-2 text-sm"
                  required
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-stone-700">
                <button
                  type="button"
                  onClick={() => setShowRelocReqModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-stone-600 text-slate-600 dark:text-stone-300 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formSubmitting}
                  className="px-4 py-2 rounded-lg bg-[#7a0000] hover:bg-[#5c0606] text-amber-300 font-bold disabled:opacity-50 cursor-pointer"
                >
                  {formSubmitting ? 'Submitting...' : 'Queue Relocation Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 9: Submit New Location Request (Supply Staff — Table, Rack, or Box) */}
      {showNewLocReqModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-[#1c1919] rounded-xl max-w-md w-full p-6 shadow-xl border-t-4 border-[#7a0000] dark:border-amber-500 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-stone-700 pb-3 mb-4">
              <div className="text-base font-bold text-[#7a0000] dark:text-amber-400">Request New Holding Location</div>
              <button
                type="button"
                onClick={() => setShowNewLocReqModal(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-stone-200 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {formError && (
              <div className="bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs p-3 rounded-lg mb-3 font-medium">
                {formError}
              </div>
            )}

            <form onSubmit={handleSubmitNewLocationRequest} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-1.5 bg-stone-100 dark:bg-[#252020] p-1 rounded-xl">
                {[
                  { id: 'desk_tray', label: 'Table / Desk Tray', prefix: 'TBL-' },
                  { id: 'file_rack', label: 'Open File Rack', prefix: 'RCK-' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      setNewLocReqForm((prev) => ({
                        ...prev,
                        location_type: opt.id,
                        location_code: getNextSuggestedCode(opt.prefix),
                      }))
                    }
                    className={`py-2 px-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                      (newLocReqForm.location_type === 'file_rack' ? 'file_rack' : 'desk_tray') === opt.id
                        ? 'bg-[#7a0000] text-amber-300 shadow-xs'
                        : 'text-slate-600 dark:text-stone-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">Code *</label>
                  <input
                    type="text"
                    placeholder={newLocReqForm.location_type === 'file_rack' ? 'RCK-01' : 'TBL-01'}
                    value={newLocReqForm.location_code}
                    onChange={(e) => setNewLocReqForm({ ...newLocReqForm, location_code: e.target.value.toUpperCase() })}
                    className="w-full border border-slate-300 dark:border-stone-600 bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-2.5 py-2 text-sm font-mono"
                    required
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">Tray / Tier</label>
                  <input
                    type="text"
                    placeholder="e.g., For Release Tray"
                    value={newLocReqForm.shelf_no}
                    onChange={(e) => setNewLocReqForm({ ...newLocReqForm, shelf_no: e.target.value })}
                    className="w-full border border-slate-300 dark:border-stone-600 bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-2.5 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">Table / Rack Name *</label>
                <input
                  type="text"
                  placeholder="e.g., Supply Officer Table"
                  value={newLocReqForm.zone_label}
                  onChange={(e) => setNewLocReqForm({ ...newLocReqForm, zone_label: e.target.value })}
                  className="w-full border border-slate-300 dark:border-stone-600 bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-3 py-2 text-sm"
                  required
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">Description</label>
                  <input
                    type="text"
                    placeholder="e.g., Active PR/PO tray or Q4 Box"
                    value={newLocReqForm.description}
                    onChange={(e) => setNewLocReqForm({ ...newLocReqForm, description: e.target.value })}
                    className="w-full border border-slate-300 dark:border-stone-600 bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">Max Docs *</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    placeholder="e.g., 50"
                    value={newLocReqForm.max_capacity}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '').slice(0, 4);
                      setNewLocReqForm({ ...newLocReqForm, max_capacity: digits });
                    }}
                    className="w-full border border-slate-300 dark:border-stone-600 bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-3 py-2 text-sm font-mono"
                    required
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">Justification / Notes *</label>
                <textarea
                  rows="2"
                  value={newLocReqForm.purpose}
                  onChange={(e) => setNewLocReqForm({ ...newLocReqForm, purpose: e.target.value })}
                  placeholder="e.g., Separate tray needed for pending release PR/POs"
                  className="w-full border border-slate-300 dark:border-stone-600 bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-3 py-2 text-sm"
                  required
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-stone-700">
                <button
                  type="button"
                  onClick={() => setShowNewLocReqModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-stone-600 text-slate-600 dark:text-stone-300 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formSubmitting}
                  className="px-4 py-2 rounded-lg bg-[#7a0000] hover:bg-[#5c0606] text-amber-300 font-bold disabled:opacity-50 cursor-pointer"
                >
                  {formSubmitting ? 'Submitting...' : 'Queue New Location Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 10: Approve / Reject Decision Confirmation */}
      {reviewTarget && canManageRecords && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
          <div
            className={`bg-white dark:bg-[#1c1919] rounded-xl max-w-md w-full p-6 shadow-xl border-t-4 ${
              reviewTarget.mode === 'approve' ? 'border-emerald-600' : 'border-red-600'
            }`}
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-stone-700 pb-3 mb-3">
              <div
                className={`text-base font-bold ${
                  reviewTarget.mode === 'approve' ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'
                }`}
              >
                {reviewTarget.mode === 'approve' ? 'Approve & Execute Request' : 'Reject Request'}
              </div>
              <button
                type="button"
                onClick={() => setReviewTarget(null)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-stone-200 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="text-xs text-slate-600 dark:text-stone-300 bg-stone-50 dark:bg-[#252020] border border-stone-200 dark:border-stone-700 rounded-lg p-3 mb-3 space-y-1">
              <div>
                <strong>Request Type:</strong>{' '}
                {reviewTarget.req.type === 'checkout'
                  ? 'Document Check-Out (Borrow)'
                  : reviewTarget.req.type === 'release'
                  ? 'Official Document Release'
                  : reviewTarget.req.type === 'relocation'
                  ? 'Document Relocation'
                  : 'New Holding Location'}
              </div>
              <div>
                <strong>Requested By:</strong> {reviewTarget.req.requester?.name}
              </div>
              {reviewTarget.req.document && (
                <div>
                  <strong>Document:</strong> PR {reviewTarget.req.document.pr_number} / PO {reviewTarget.req.document.po_number}
                </div>
              )}
              {reviewTarget.req.type === 'release' && reviewTarget.req.payload?.released_office && (
                <div>
                  <strong>Receiving Office:</strong> {reviewTarget.req.payload.released_office}
                </div>
              )}
              {reviewTarget.req.purpose && (
                <div>
                  <strong>Purpose:</strong> {reviewTarget.req.purpose}
                </div>
              )}
            </div>

            {formError && (
              <div className="bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs p-3 rounded-lg mb-3 font-medium">
                {formError}
              </div>
            )}

            <form onSubmit={handleProcessApproval} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-stone-300 mb-1">
                  Officer / Supply Head Remarks {reviewTarget.mode === 'reject' ? '*' : '(Optional)'}
                </label>
                <textarea
                  rows="2"
                  value={reviewNotes}
                  onChange={(e) => setReviewNotes(e.target.value)}
                  placeholder={
                    reviewTarget.mode === 'approve'
                      ? 'e.g., Approved and released at Supply Desk'
                      : 'e.g., Document needed for pending audit; please re-request tomorrow'
                  }
                  className="w-full border border-slate-300 dark:border-stone-600 bg-white dark:bg-[#151212] text-slate-900 dark:text-stone-100 rounded-lg px-3 py-2 text-sm"
                  required={reviewTarget.mode === 'reject'}
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-stone-700">
                <button
                  type="button"
                  onClick={() => setReviewTarget(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-stone-600 text-slate-600 dark:text-stone-300 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formSubmitting}
                  className={`px-4 py-2 rounded-lg font-bold text-white disabled:opacity-50 cursor-pointer ${
                    reviewTarget.mode === 'approve' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-red-600 hover:bg-red-700'
                  }`}
                >
                  {formSubmitting
                    ? 'Processing...'
                    : reviewTarget.mode === 'approve'
                    ? 'Confirm & Approve'
                    : 'Confirm Reject'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}