import React, { useState, useEffect, useMemo } from 'react';
import {
  Text, View, TextInput, TouchableOpacity, Switch,
  Modal, ActivityIndicator, Alert, SafeAreaView,
  StatusBar, Image, ScrollView, RefreshControl,
  KeyboardAvoidingView, Platform, Share
} from 'react-native';
import axios from 'axios';
import { getTheme, styles } from './src/styles';

// Live deployed Laravel API server URL (works on any Wi-Fi or mobile data)
const DEFAULT_API_HOST = 'https://docutrack-production-25889182.up.railway.app';

const buildApiBase = (rawHost) => {
  const cleaned = String(rawHost || '').trim().replace(/\/+$/, '');
  if (!cleaned) return `${DEFAULT_API_HOST}/api`;
  if (/^https?:\/\//i.test(cleaned)) {
    return cleaned.endsWith('/api') ? cleaned : `${cleaned}/api`;
  }
  return `http://${cleaned}:8000/api`;
};

const COMMON_RELEASE_OFFICES = [
  'Accounting Office',
  'Budget Office',
  'BAC / Procurement',
  'End-User Unit',
  'COA / Audit',
  'Cashier / Finance',
];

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
};

const formatRoleShort = (role) => {
  if (role === 'admin') return 'Supply Head';
  if (role === 'supply_officer') return 'Supply Officer';
  return 'Supply Staff';
};

const formatRoleLabel = (role) => {
  if (role === 'admin') return 'SUPPLY HEAD (SYSTEM ADMIN)';
  if (role === 'supply_officer') return 'SUPPLY OFFICER';
  return 'SUPPLY STAFF';
};

const isDocOnDesk = (status) => status === 'on_desk' || status === 'in_archive';

const formatShortDateTime = (iso) => {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString('en-PH', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return String(iso);
  }
};

const getStatusBadgeStyle = (status, darkMode) => {
  if (isDocOnDesk(status)) {
    return {
      label: 'On Desk',
      bg: darkMode ? '#052e16' : '#ecfdf5',
      border: darkMode ? '#15803d' : '#a7f3d0',
      text: darkMode ? '#86efac' : '#047857',
      dot: '#10b981',
    };
  }
  if (status === 'released') {
    return {
      label: 'Released',
      bg: darkMode ? '#2e1065' : '#f5f3ff',
      border: darkMode ? '#7c3aed' : '#ddd6fe',
      text: darkMode ? '#ddd6fe' : '#6d28d9',
      dot: '#8b5cf6',
    };
  }
  return {
    label: 'Borrowed',
    bg: darkMode ? '#451a03' : '#fffbeb',
    border: darkMode ? '#b45309' : '#fde68a',
    text: darkMode ? '#fcd34d' : '#b45309',
    dot: '#f59e0b',
  };
};

export default function App() {
  const [token, setToken] = useState(null);
  const [user, setUser] = useState(null);
  const [darkMode, setDarkMode] = useState(false);
  const [time24h, setTime24h] = useState(false);
  const [currentTime, setCurrentTime] = useState(() => new Date());
  const [apiOnline, setApiOnline] = useState(true);
  const [serverHost, setServerHost] = useState(DEFAULT_API_HOST);
  const [editingServer, setEditingServer] = useState(false);
  const apiBase = buildApiBase(serverHost);

  // Role Flags (Exact match with Web App & Backend API)
  const isAdmin = user?.role === 'admin';
  const isOfficer = user?.role === 'supply_officer';
  const isStaff = user?.role === 'supply_staff';
  const canManageRecords = isAdmin || isOfficer;
  const canViewReports = isAdmin || isOfficer;

  // Navigation & Hamburger Drawer State
  const [activeTab, setActiveTab] = useState('locator'); // 'locator' | 'locations' | 'requests' | 'reports' | 'users' | 'settings'
  const [menuOpen, setMenuOpen] = useState(false);

  // Login State (Always blank by default)
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);

  // Locator, Search & Filter State
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [locationFilterId, setLocationFilterId] = useState('');
  const [showLocFilterModal, setShowLocFilterModal] = useState(false);
  const [documents, setDocuments] = useState([]);
  const [allDocuments, setAllDocuments] = useState([]);
  const [loading, setLoading] = useState(false);

  // Locations (Tables, Desks & Open Racks)
  const [locations, setLocations] = useState([]);
  const [locationsLoading, setLocationsLoading] = useState(false);
  const [inspectedLocation, setInspectedLocation] = useState(null);

  // Approval Requests ('My Requests' for Staff, 'Approvals' for Officer, 'Requests' for Admin)
  const [requests, setRequests] = useState([]);
  const [requestsLoading, setRequestsLoading] = useState(false);
  const [reqStatusFilter, setReqStatusFilter] = useState('');

  // Reports & Audit Oversight (Supply Head & Supply Officer ONLY)
  const [reportData, setReportData] = useState(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [reportSubTab, setReportSubTab] = useState('released'); // 'released' | 'borrowed' | 'audit'
  const [auditSearch, setAuditSearch] = useState('');

  // Accounts & Roles (Supply Head / Admin ONLY)
  const [usersList, setUsersList] = useState([]);
  const [usersLoading, setUsersLoading] = useState(false);

  // Utility Modals (Notifications & Help)
  const [showNotifModal, setShowNotifModal] = useState(false);
  const [showHelpModal, setShowHelpModal] = useState(false);

  // Document Details Modal
  const [inspectedDoc, setInspectedDoc] = useState(null);
  const [detailsLoading, setDetailsLoading] = useState(false);

  // Direct Borrow / Release / Return Modal (Supply Head & Supply Officer ONLY)
  const [selectedDoc, setSelectedDoc] = useState(null);
  const [actionType, setActionType] = useState('released');
  const [borrowerName, setBorrowerName] = useState('');
  const [releasedOffice, setReleasedOffice] = useState('');
  const [purpose, setPurpose] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Staff Request Check-Out / Official Release Modal
  const [checkoutRequestDoc, setCheckoutRequestDoc] = useState(null);
  const [reqFlowType, setReqFlowType] = useState('checkout');
  const [reqBorrowerName, setReqBorrowerName] = useState('');
  const [reqReleasedOffice, setReqReleasedOffice] = useState('');
  const [reqPurpose, setReqPurpose] = useState('');

  // Staff Relocation Request Modal
  const [showRelocModal, setShowRelocModal] = useState(false);
  const [relocDocs, setRelocDocs] = useState([]);
  const [relocDocsLoading, setRelocDocsLoading] = useState(false);
  const [relocDocId, setRelocDocId] = useState('');
  const [relocTargetLocId, setRelocTargetLocId] = useState('');
  const [relocPurpose, setRelocPurpose] = useState('');

  // Staff New Table / Rack Request Modal
  const [showNewLocReqModal, setShowNewLocReqModal] = useState(false);
  const [newLocType, setNewLocType] = useState('desk_tray');
  const [newLocCode, setNewLocCode] = useState('');
  const [newLocZone, setNewLocZone] = useState('');
  const [newLocTray, setNewLocTray] = useState('');
  const [newLocCap, setNewLocCap] = useState('50');
  const [newLocPurpose, setNewLocPurpose] = useState('');

  // Officer / Head Review Decision Modal
  const [reviewTarget, setReviewTarget] = useState(null);
  const [reviewNotes, setReviewNotes] = useState('');

  // Self-Service Password Update State (All Stakeholder Roles)
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordSuccessMsg, setPasswordSuccessMsg] = useState('');
  const [passwordErrorMsg, setPasswordErrorMsg] = useState('');

  // General Settings & Backup / Restore State (Matches Web)
  const [settingsSection, setSettingsSection] = useState('password'); // 'password' | 'display' | 'institution' | 'archival' | 'security' | 'backup'
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [settingsForm, setSettingsForm] = useState(DEFAULT_SETTINGS);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [settingsResetting, setSettingsResetting] = useState(false);

  const [backupStatus, setBackupStatus] = useState(null);
  const [backupLoading, setBackupLoading] = useState(false);
  const [backupExporting, setBackupExporting] = useState(false);
  const [lastExportedJson, setLastExportedJson] = useState('');
  const [restoreJsonText, setRestoreJsonText] = useState('');
  const [confirmRestore, setConfirmRestore] = useState(false);
  const [backupRestoring, setBackupRestoring] = useState(false);

  // Record / Edit PR & PO Modal (Supply Head & Supply Officer ONLY)
  const [showDocModal, setShowDocModal] = useState(false);
  const [editingDoc, setEditingDoc] = useState(null);
  const [docForm, setDocForm] = useState({
    pr_number: '',
    po_number: '',
    title_particulars: '',
    supplier_name: '',
    end_user_unit: '',
    quantity: '1',
    unit_price: '',
    total_amount: '',
    date_completed: '',
    storage_location_id: '',
  });

  // Add / Edit Location Modal (Supply Head & Supply Officer ONLY)
  const [showLocModal, setShowLocModal] = useState(false);
  const [editingLoc, setEditingLoc] = useState(null);
  const [locForm, setLocForm] = useState({
    location_type: 'desk_tray',
    location_code: '',
    zone_label: '',
    shelf_no: '',
    description: '',
    max_capacity: '50',
  });

  const theme = useMemo(() => getTheme(darkMode), [darkMode]);

  const api = useMemo(
    () =>
      axios.create({
        baseURL: apiBase,
        timeout: 12000,
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      }),
    [apiBase, token]
  );

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const formattedClockTime = currentTime.toLocaleTimeString('en-PH', {
    hour: '2-digit',
    minute: '2-digit',
    ...(settings.show_seconds !== false ? { second: '2-digit' } : {}),
    hour12: (settings.time_format || (time24h ? '24h' : '12h')) !== '24h',
  });

  useEffect(() => {
    if (token) {
      fetchDocuments();
      fetchAllDocumentsForKpi();
      fetchLocations();
      fetchRequests();
      fetchSettings();
      if (canViewReports) fetchReports();
      if (isAdmin) {
        fetchUsers();
        fetchBackupStatus();
      }
    }
  }, [token]);

  useEffect(() => {
    if (token) {
      fetchDocuments();
    }
  }, [statusFilter]);

  const fetchAllDocumentsForKpi = async () => {
    try {
      const res = await api.get('/documents');
      setAllDocuments(Array.isArray(res.data?.data) ? res.data.data : []);
      setApiOnline(true);
    } catch {
      // Keep previous KPI list
    }
  };

  const fetchDocuments = async (queryText = search) => {
    setLoading(true);
    try {
      const res = await api.get('/documents', {
        params: { search: queryText, physical_status: statusFilter },
      });
      const list = Array.isArray(res.data?.data) ? res.data.data : [];
      setDocuments(list);
      if (!queryText && !statusFilter) {
        setAllDocuments(list);
      }
      setApiOnline(true);
    } catch (err) {
      setApiOnline(false);
      Alert.alert('Error', err.response?.data?.message || 'Could not fetch documents from server.');
    } finally {
      setLoading(false);
    }
  };

  const fetchLocations = async () => {
    setLocationsLoading(true);
    try {
      const res = await api.get('/locations');
      const list = Array.isArray(res.data) ? res.data : res.data?.data || [];
      list.sort((a, b) =>
        String(a.location_code || '').localeCompare(String(b.location_code || ''), undefined, {
          numeric: true,
          sensitivity: 'base',
        })
      );
      setLocations(list);
      setApiOnline(true);
    } catch {
      // Non-blocking
    } finally {
      setLocationsLoading(false);
    }
  };

  const fetchRequests = async () => {
    setRequestsLoading(true);
    try {
      const res = await api.get('/requests');
      setRequests(Array.isArray(res.data) ? res.data : []);
      setApiOnline(true);
    } catch {
      // Non-blocking
    } finally {
      setRequestsLoading(false);
    }
  };

  const fetchReports = async () => {
    if (!canViewReports) return;
    setReportLoading(true);
    try {
      const res = await api.get('/reports/overview');
      setReportData(res.data || null);
      setApiOnline(true);
    } catch {
      // Non-blocking
    } finally {
      setReportLoading(false);
    }
  };

  const fetchUsers = async () => {
    if (!isAdmin) return;
    setUsersLoading(true);
    try {
      const res = await api.get('/users');
      setUsersList(Array.isArray(res.data) ? res.data : []);
      setApiOnline(true);
    } catch {
      // Non-blocking
    } finally {
      setUsersLoading(false);
    }
  };

  const fetchSettings = async () => {
    try {
      const res = await api.get('/settings');
      if (res.data) {
        const merged = { ...DEFAULT_SETTINGS, ...res.data };
        setSettings(merged);
        setSettingsForm(merged);
        setTime24h(merged.time_format === '24h');
      }
    } catch {
      // Keep defaults
    }
  };

  const fetchBackupStatus = async () => {
    if (!isAdmin) return;
    setBackupLoading(true);
    try {
      const res = await api.get('/backup/status');
      setBackupStatus(res.data || null);
    } catch {
      // Non-blocking
    } finally {
      setBackupLoading(false);
    }
  };

  const handleSaveSettings = async () => {
    setSettingsSaving(true);
    try {
      if (isAdmin) {
        const payload = {
          ...settingsForm,
          default_box_capacity: Math.max(1, parseInt(String(settingsForm.default_box_capacity), 10) || 50),
          default_folder_capacity: Math.max(1, parseInt(String(settingsForm.default_folder_capacity), 10) || 10),
          box_warning_threshold: Math.min(100, Math.max(50, parseInt(String(settingsForm.box_warning_threshold), 10) || 80)),
          default_borrow_days: Math.max(1, parseInt(String(settingsForm.default_borrow_days), 10) || 7),
        };
        const res = await api.put('/settings', payload);
        const updated = { ...DEFAULT_SETTINGS, ...(res.data?.settings || payload) };
        setSettings(updated);
        setSettingsForm(updated);
        setTime24h(updated.time_format === '24h');
        Alert.alert('Settings Saved', res.data?.message || 'General system settings saved successfully!');
      } else {
        const updated = {
          ...settings,
          time_format: settingsForm.time_format,
          show_seconds: settingsForm.show_seconds,
          compact_table: settingsForm.compact_table,
        };
        setSettings(updated);
        setSettingsForm(updated);
        setTime24h(updated.time_format === '24h');
        Alert.alert('Preferences Saved', 'Display & clock preferences saved for this session.');
      }
    } catch (err) {
      Alert.alert('Save Failed', err.response?.data?.message || 'Could not save general settings.');
    } finally {
      setSettingsSaving(false);
    }
  };

  const handleResetSettings = async () => {
    setSettingsResetting(true);
    try {
      if (isAdmin) {
        const res = await api.post('/settings/reset');
        const updated = { ...DEFAULT_SETTINGS, ...(res.data?.settings || {}) };
        setSettings(updated);
        setSettingsForm(updated);
        setTime24h(updated.time_format === '24h');
        Alert.alert('Defaults Restored', 'System settings have been reset to defaults.');
      } else {
        const updated = { ...settings, time_format: '12h', show_seconds: true, compact_table: false };
        setSettings(updated);
        setSettingsForm(updated);
        setTime24h(false);
        Alert.alert('Defaults Restored', 'Display preferences reset to defaults.');
      }
    } catch (err) {
      Alert.alert('Reset Failed', err.response?.data?.message || 'Could not reset settings.');
    } finally {
      setSettingsResetting(false);
    }
  };

  const handleExportBackup = async () => {
    if (!isAdmin) return;
    setBackupExporting(true);
    try {
      const res = await api.get('/backup/export');
      const jsonStr = JSON.stringify(res.data, null, 2);
      setLastExportedJson(jsonStr);
      await fetchBackupStatus();
      await Share.share({
        title: `zppsu-docutrack-backup-${getTodayIsoDate()}.json`,
        message: jsonStr,
      });
    } catch (err) {
      Alert.alert('Export Failed', err.response?.data?.message || 'Could not export backup snapshot.');
    } finally {
      setBackupExporting(false);
    }
  };

  const handleRestoreBackup = async () => {
    if (!isAdmin) return;
    if (!restoreJsonText.trim()) {
      Alert.alert('Backup JSON Required', 'Please paste the contents of your ZPPSU DocuTrack .json backup file first.');
      return;
    }
    if (!confirmRestore) {
      Alert.alert('Confirmation Required', 'Please toggle the confirmation switch before restoring.');
      return;
    }
    setBackupRestoring(true);
    try {
      const res = await api.post('/backup/restore', {
        backup_json: restoreJsonText.trim(),
      });
      setRestoreJsonText('');
      setConfirmRestore(false);
      await refreshAll();
      await fetchSettings();
      await fetchBackupStatus();
      Alert.alert(
        'Backup Restored',
        res.data?.message || 'Backup restored! Existing user passwords and recent audit logs were safely preserved.'
      );
    } catch (err) {
      Alert.alert('Restore Failed', err.response?.data?.message || 'Invalid backup JSON or restore failed.');
    } finally {
      setBackupRestoring(false);
    }
  };

  const refreshAll = async () => {
    await Promise.all([
      fetchDocuments(),
      fetchAllDocumentsForKpi(),
      fetchLocations(),
      fetchRequests(),
      fetchSettings(),
      canViewReports ? fetchReports() : Promise.resolve(),
      isAdmin ? fetchUsers() : Promise.resolve(),
      isAdmin ? fetchBackupStatus() : Promise.resolve(),
    ]);
  };

  const handleInspectDocument = async (docId) => {
    setDetailsLoading(true);
    const localDoc = documents.find((d) => d.id === docId) || allDocuments.find((d) => d.id === docId) || null;
    setInspectedDoc(localDoc);
    try {
      const res = await api.get(`/documents/${docId}`);
      setInspectedDoc(res.data);
    } catch {
      // Keep local snapshot
    } finally {
      setDetailsLoading(false);
    }
  };

  const handleInspectLocation = async (locId) => {
    const localLoc = locations.find((l) => Number(l.id) === Number(locId)) || null;
    setInspectedLocation(localLoc);
    try {
      const res = await api.get(`/locations/${locId}`);
      setInspectedLocation(res.data);
    } catch {
      // Keep local snapshot
    }
  };

  const navigateToTab = (tab) => {
    setActiveTab(tab);
    setMenuOpen(false);
    if (tab === 'locations') fetchLocations();
    if (tab === 'requests') fetchRequests();
    if (tab === 'reports' && canViewReports) fetchReports();
    if (tab === 'users' && isAdmin) fetchUsers();
    if (tab === 'settings') {
      fetchSettings();
      if (isAdmin) fetchBackupStatus();
    }
  };

  // Computed KPI Metrics (Always accurate across all tabs)
  const kpiSourceDocs = allDocuments.length >= documents.length ? allDocuments : documents;
  const totalDocsCount = reportData?.summary?.total_documents ?? kpiSourceDocs.length;
  const onDeskCount =
    reportData?.summary !== undefined
      ? (reportData.summary.on_desk || 0) + (reportData.summary.in_archive || 0)
      : kpiSourceDocs.filter((d) => isDocOnDesk(d.physical_status)).length;
  const borrowedCount =
    reportData?.summary?.checked_out ??
    kpiSourceDocs.filter((d) => d.physical_status === 'checked_out').length;
  const releasedCount =
    reportData?.summary?.released ??
    kpiSourceDocs.filter((d) => d.physical_status === 'released').length;
  const tablesCount = locations.filter((l) => l.location_type !== 'file_rack').length;
  const racksCount = locations.filter((l) => l.location_type === 'file_rack').length;

  const displayedDocuments = useMemo(() => {
    if (!locationFilterId) return documents;
    return documents.filter((d) => Number(d.storage_location_id) === Number(locationFilterId));
  }, [documents, locationFilterId]);

  const selectedFilterLocation = locations.find((l) => Number(l.id) === Number(locationFilterId)) || null;

  const hasPendingCheckoutForDoc = (docId) =>
    requests.some(
      (r) =>
        r.status === 'pending' &&
        (r.type === 'checkout' || r.type === 'release') &&
        Number(r.document_id) === Number(docId)
    );

  const pendingRequestsCount = requests.filter((r) => r.status === 'pending').length;
  const pendingUsersCount = usersList.filter((u) => !u.is_active).length;

  // Live Alerts for Notification Bell
  const liveNotifications = useMemo(() => {
    const items = [];
    if (isAdmin && pendingUsersCount > 0) {
      items.push({
        id: 'pending-users',
        title: `${pendingUsersCount} stakeholder account(s) awaiting Supply Head approval.`,
        tag: 'Accounts',
        onPress: () => {
          setShowNotifModal(false);
          navigateToTab('users');
        },
      });
    }
    if (pendingRequestsCount > 0) {
      items.push({
        id: 'pending-reqs',
        title: isStaff
          ? `You have ${pendingRequestsCount} pending request(s) awaiting approval.`
          : `${pendingRequestsCount} staff approval request(s) awaiting review.`,
        tag: 'Requests',
        onPress: () => {
          setShowNotifModal(false);
          navigateToTab('requests');
        },
      });
    }
    locations.forEach((loc) => {
      const used = loc.documents_count || 0;
      const max = loc.max_capacity || 50;
      const pct = Math.round((used / max) * 100);
      if (pct >= 80) {
        items.push({
          id: `loc-${loc.id}`,
          title: `${loc.location_code} (${loc.zone_label || 'Spot'}) is ${pct >= 100 ? 'full' : 'nearly full'} (${used}/${max} docs).`,
          tag: 'Capacity',
          onPress: () => {
            setShowNotifModal(false);
            handleInspectLocation(loc.id);
          },
        });
      }
    });
    if (borrowedCount > 0) {
      items.push({
        id: 'borrowed-info',
        title: `${borrowedCount} PR/PO document(s) currently borrowed (returnable).`,
        tag: 'Borrowed',
        onPress: () => {
          setShowNotifModal(false);
          setStatusFilter('checked_out');
          navigateToTab('locator');
        },
      });
    }
    return items;
  }, [isAdmin, isStaff, pendingUsersCount, pendingRequestsCount, locations, borrowedCount]);

  const filteredRequests = reqStatusFilter
    ? requests.filter((r) => r.status === reqStatusFilter)
    : requests;

  const filteredAuditLogs = useMemo(() => {
    const logs = reportData?.audit_logs || [];
    if (!auditSearch.trim()) return logs;
    const q = auditSearch.trim().toLowerCase();
    return logs.filter(
      (l) =>
        String(l.description || '').toLowerCase().includes(q) ||
        String(l.user_name || '').toLowerCase().includes(q) ||
        String(l.action || '').toLowerCase().includes(q)
    );
  }, [reportData, auditSearch]);

  // Auth Handlers
  const handleLogin = async () => {
    if (!email.trim() || !password) {
      Alert.alert('Required', 'Please enter your email address and password.');
      return;
    }
    setAuthLoading(true);
    try {
      const res = await axios.post(
        `${apiBase}/login`,
        { email: email.trim(), password },
        { timeout: 12000 }
      );
      setToken(res.data.token);
      setUser(res.data.user);
      setActiveTab('locator');
      setMenuOpen(false);
      setApiOnline(true);
    } catch (err) {
      if (err.response?.data?.message) {
        Alert.alert('Sign In Blocked', err.response.data.message);
      } else {
        Alert.alert(
          'Connection Error',
          `Could not reach ${apiBase}.\n\nPlease check your internet connection or verify that the DocuTrack API server is online.\n\nDetails: ${err.message}`
        );
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await api.post('/logout');
    } catch {
      // Ignore network errors on logout
    }
    setToken(null);
    setUser(null);
    setEmail('');
    setPassword('');
    setDocuments([]);
    setAllDocuments([]);
    setLocations([]);
    setRequests([]);
    setReportData(null);
    setUsersList([]);
    setInspectedDoc(null);
    setInspectedLocation(null);
    setSettings(DEFAULT_SETTINGS);
    setSettingsForm(DEFAULT_SETTINGS);
    setSettingsSection('password');
    setBackupStatus(null);
    setLastExportedJson('');
    setRestoreJsonText('');
    setConfirmRestore(false);
    setMenuOpen(false);
    setActiveTab('locator');
  };

  // Direct Borrow / Release / Return (Supply Head & Supply Officer ONLY)
  const handleLogAction = async () => {
    if (!canManageRecords) {
      Alert.alert('Access Denied', 'Supply Staff cannot directly release, borrow, or return documents. Please submit a request instead.');
      return;
    }
    if (!borrowerName.trim()) {
      Alert.alert('Required', actionType === 'released' ? 'Please enter the receiver name.' : 'Please enter the borrower or staff name.');
      return;
    }
    if (isDocOnDesk(selectedDoc.physical_status) && actionType === 'released' && !releasedOffice.trim()) {
      Alert.alert('Required', 'Please enter the receiving office (e.g., Accounting Office).');
      return;
    }

    const nextAction = isDocOnDesk(selectedDoc.physical_status) ? actionType : 'returned';
    setSubmitting(true);
    try {
      await api.post(`/documents/${selectedDoc.id}/logs`, {
        borrower_name: borrowerName.trim(),
        action: nextAction,
        released_office: nextAction === 'released' ? releasedOffice.trim() : null,
        purpose: purpose.trim(),
        logged_at: new Date().toISOString(),
      });
      setSelectedDoc(null);
      setBorrowerName('');
      setReleasedOffice('');
      setPurpose('');
      await refreshAll();
      const label =
        nextAction === 'released'
          ? 'Officially Released'
          : nextAction === 'checked_out'
          ? 'Borrowed (Checked Out)'
          : 'Returned to Desk';
      Alert.alert('Success', `Document marked as ${label}.`);
    } catch (err) {
      Alert.alert('Error', err.response?.data?.message || 'Failed to update document status.');
    } finally {
      setSubmitting(false);
    }
  };

  // Staff Request: Check-Out / Official Release
  const openCheckoutRequestModal = (doc) => {
    setCheckoutRequestDoc(doc);
    setReqFlowType('checkout');
    setReqBorrowerName(user?.name || '');
    setReqReleasedOffice('');
    setReqPurpose('');
  };

  const handleSubmitCheckoutRequest = async () => {
    if (!reqBorrowerName.trim()) {
      Alert.alert('Required', reqFlowType === 'release' ? 'Please enter the receiver name.' : 'Please enter the borrower name.');
      return;
    }
    if (reqFlowType === 'release' && !reqReleasedOffice.trim()) {
      Alert.alert('Required', 'Please enter the receiving office.');
      return;
    }
    if (!reqPurpose.trim()) {
      Alert.alert('Required', 'Please provide the purpose or remarks for this request.');
      return;
    }

    setSubmitting(true);
    try {
      await api.post('/requests', {
        type: reqFlowType,
        document_id: checkoutRequestDoc.id,
        borrower_name: reqBorrowerName.trim(),
        released_office: reqFlowType === 'release' ? reqReleasedOffice.trim() : '',
        purpose: reqPurpose.trim(),
      });
      setCheckoutRequestDoc(null);
      fetchRequests();
      Alert.alert(
        'Request Submitted',
        `${reqFlowType === 'release' ? 'Official Release' : 'Check-Out'} request sent to the Supply Officer / Supply Head for approval.`
      );
    } catch (err) {
      Alert.alert('Request Error', err.response?.data?.message || 'Could not submit request.');
    } finally {
      setSubmitting(false);
    }
  };

  // Staff Request: Relocation (Only On-Desk documents can be relocated)
  const openRelocationModal = async (doc = null) => {
    if (doc && !isDocOnDesk(doc.physical_status)) {
      Alert.alert(
        'Cannot Relocate',
        `This document is currently ${doc.physical_status === 'released' ? 'Released' : 'Borrowed'} and cannot be relocated until it is returned or re-received.`
      );
      return;
    }

    const localEligible = kpiSourceDocs.filter((d) => isDocOnDesk(d.physical_status));
    const initialDocs = doc
      ? [doc, ...localEligible.filter((d) => Number(d.id) !== Number(doc.id))]
      : localEligible;

    setRelocDocs(initialDocs);
    const initialChosen = doc || initialDocs[0] || null;
    setRelocDocId(initialChosen ? String(initialChosen.id) : '');
    const fallbackLoc =
      locations.find((l) => !initialChosen || Number(l.id) !== Number(initialChosen.storage_location_id)) ||
      locations[0];
    setRelocTargetLocId(fallbackLoc ? String(fallbackLoc.id) : '');
    setRelocPurpose('');
    setShowRelocModal(true);

    setRelocDocsLoading(true);
    try {
      const [docsRes, locsRes] = await Promise.all([api.get('/documents'), api.get('/locations')]);
      const allDocs = Array.isArray(docsRes.data?.data) ? docsRes.data.data : [];
      const freshEligible = allDocs.filter((d) => isDocOnDesk(d.physical_status));
      const freshLocs = Array.isArray(locsRes.data) ? locsRes.data : locsRes.data?.data || [];
      freshLocs.sort((a, b) =>
        String(a.location_code || '').localeCompare(String(b.location_code || ''), undefined, {
          numeric: true,
          sensitivity: 'base',
        })
      );
      if (freshLocs.length > 0) setLocations(freshLocs);

      const mergedDocs = doc
        ? [doc, ...freshEligible.filter((d) => Number(d.id) !== Number(doc.id))]
        : freshEligible;
      setRelocDocs(mergedDocs);

      if (!initialChosen && mergedDocs.length > 0) {
        const pickedDoc = mergedDocs[0];
        setRelocDocId(String(pickedDoc.id));
        const nextLoc =
          freshLocs.find((l) => Number(l.id) !== Number(pickedDoc.storage_location_id)) || freshLocs[0];
        if (nextLoc) setRelocTargetLocId(String(nextLoc.id));
      }
    } catch {
      // Keep local snapshot
    } finally {
      setRelocDocsLoading(false);
    }
  };

  const handleSubmitRelocationRequest = async () => {
    if (!relocDocId || !relocTargetLocId) {
      Alert.alert('Required', 'Please select both an On-Desk document and a target Table / Desk / Rack.');
      return;
    }
    if (!relocPurpose.trim()) {
      Alert.alert('Required', 'Please provide a reason for relocation.');
      return;
    }

    setSubmitting(true);
    try {
      await api.post('/requests', {
        type: 'relocation',
        document_id: Number(relocDocId),
        target_storage_location_id: Number(relocTargetLocId),
        target_folder_no: '',
        purpose: relocPurpose.trim(),
      });
      setShowRelocModal(false);
      fetchRequests();
      Alert.alert('Request Submitted', 'Relocation request queued for Supply Officer / Head approval.');
    } catch (err) {
      Alert.alert('Request Error', err.response?.data?.message || 'Could not submit relocation request.');
    } finally {
      setSubmitting(false);
    }
  };

  // Staff Request: New Table / Rack Location
  const openNewLocationRequestModal = () => {
    setNewLocType('desk_tray');
    setNewLocCode(getNextSuggestedCode('TBL-'));
    setNewLocZone('');
    setNewLocTray('');
    setNewLocCap('50');
    setNewLocPurpose('');
    setShowNewLocReqModal(true);
  };

  const handleSubmitNewLocationRequest = async () => {
    const cleanCode = newLocCode.trim().toUpperCase().replace(/\s+/g, '-');
    if (!cleanCode || !newLocZone.trim() || !newLocPurpose.trim()) {
      Alert.alert('Required', 'Please fill in Location Code, Table/Rack Name, and Justification.');
      return;
    }

    setSubmitting(true);
    try {
      await api.post('/requests', {
        type: 'new_location',
        location_type: newLocType,
        location_code: cleanCode,
        zone_label: newLocZone.trim(),
        shelf_no: newLocTray.trim() || (newLocType === 'desk_tray' ? 'Main Surface' : 'Main Tier'),
        max_capacity: Math.max(1, parseInt(newLocCap, 10) || 50),
        purpose: newLocPurpose.trim(),
      });
      setShowNewLocReqModal(false);
      fetchRequests();
      Alert.alert('Request Submitted', 'New location request queued for Supply Officer / Head approval.');
    } catch (err) {
      Alert.alert('Request Error', err.response?.data?.message || 'Could not submit new location request.');
    } finally {
      setSubmitting(false);
    }
  };

  // Self-Service Password Update (All Authenticated Stakeholders)
  const openPasswordModal = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setPasswordSuccessMsg('');
    setPasswordErrorMsg('');
    setMenuOpen(false);
    setShowPasswordModal(true);
  };

  const handleUpdatePassword = async (closeModalOnSuccess = true) => {
    setPasswordSuccessMsg('');
    setPasswordErrorMsg('');
    if (!currentPassword) {
      setPasswordErrorMsg('Please enter your current password.');
      return;
    }
    if (!newPassword || newPassword.length < 6) {
      setPasswordErrorMsg('New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordErrorMsg('New password and confirmation do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await api.put('/account/password', {
        current_password: currentPassword,
        new_password: newPassword,
        new_password_confirmation: confirmPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordSuccessMsg('Password changed successfully! Your new password is now active.');
      if (closeModalOnSuccess) {
        setShowPasswordModal(false);
      }
      Alert.alert('Password Changed Successfully', 'Your password has been changed successfully.');
    } catch (err) {
      const msg = err.response?.data?.message || 'Could not update your password.';
      setPasswordErrorMsg(msg);
      Alert.alert('Update Failed', msg);
    } finally {
      setSubmitting(false);
    }
  };

  // Helper: Suggest next location code
  const getNextSuggestedCode = (prefix = 'TBL-') => {
    const cleanPrefix = String(prefix || 'TBL-').toUpperCase();
    const existing = new Set(locations.map((l) => String(l.location_code || '').toUpperCase()));
    let num = 1;
    while (num < 1000) {
      const candidate = `${cleanPrefix}${String(num).padStart(2, '0')}`;
      if (!existing.has(candidate)) return candidate;
      num += 1;
    }
    return `${cleanPrefix}${num}`;
  };

  const getTodayIsoDate = () => {
    const d = new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  };

  // Add / Edit Location (Supply Head & Supply Officer ONLY)
  const openAddLocationModal = (defaultType = 'desk_tray') => {
    if (!canManageRecords) return;
    setMenuOpen(false);
    const type = defaultType === 'file_rack' ? 'file_rack' : 'desk_tray';
    setEditingLoc(null);
    setLocForm({
      location_type: type,
      location_code: getNextSuggestedCode(type === 'file_rack' ? 'RCK-' : 'TBL-'),
      zone_label: '',
      shelf_no: '',
      description: '',
      max_capacity: '50',
    });
    setShowLocModal(true);
  };

  const openEditLocationModal = (loc) => {
    if (!canManageRecords || !loc) return;
    setEditingLoc(loc);
    setLocForm({
      location_type: loc.location_type === 'file_rack' ? 'file_rack' : 'desk_tray',
      location_code: loc.location_code || '',
      zone_label: loc.zone_label || '',
      shelf_no: loc.shelf_no || '',
      description: loc.description || '',
      max_capacity: String(loc.max_capacity || 50),
    });
    setShowLocModal(true);
  };

  const handleSaveLocation = async () => {
    if (!canManageRecords) return;
    const cleanCode = locForm.location_code.trim().toUpperCase().replace(/\s+/g, '-');
    if (!cleanCode || !/^[A-Z0-9_-]+$/.test(cleanCode)) {
      Alert.alert('Invalid Code', 'Location Code is required (e.g., TBL-04 or RCK-01).');
      return;
    }
    if (!locForm.zone_label.trim()) {
      Alert.alert('Required', 'Please enter the Table / Desk / Rack Name.');
      return;
    }

    const locType = locForm.location_type === 'file_rack' ? 'file_rack' : 'desk_tray';
    const payload = {
      location_type: locType,
      location_code: cleanCode,
      zone_label: locForm.zone_label.trim(),
      cabinet_no: locType === 'file_rack' ? 'OPEN RACKS' : 'TABLES & DESKS',
      shelf_no: locForm.shelf_no.trim() || (locType === 'file_rack' ? 'Main Tier' : 'Main Surface'),
      box_no: cleanCode,
      description: locForm.description.trim(),
      max_capacity: Math.max(1, parseInt(locForm.max_capacity, 10) || 50),
    };

    setSubmitting(true);
    try {
      if (editingLoc) {
        await api.put(`/locations/${editingLoc.id}`, payload);
        Alert.alert('Location Updated', `${cleanCode} (${payload.zone_label}) was updated.`);
      } else {
        await api.post('/locations', payload);
        Alert.alert('Location Added', `${cleanCode} (${payload.zone_label}) was added.`);
      }
      setShowLocModal(false);
      setEditingLoc(null);
      await refreshAll();
    } catch (err) {
      Alert.alert('Save Failed', err.response?.data?.message || 'Could not save location.');
    } finally {
      setSubmitting(false);
    }
  };

  // Record / Edit PR & PO Document (Supply Head & Supply Officer ONLY)
  const updateDocPricing = (nextQtyRaw, nextPriceRaw) => {
    const cleanQtyStr = String(nextQtyRaw ?? '').replace(/\D/g, '');
    const qtyNum = Math.max(1, parseInt(cleanQtyStr, 10) || 1);
    const hasPrice = nextPriceRaw !== '' && nextPriceRaw !== null && !Number.isNaN(Number(nextPriceRaw));
    const computedTotal = hasPrice ? (qtyNum * Number(nextPriceRaw)).toFixed(2) : '';
    setDocForm((prev) => ({
      ...prev,
      quantity: cleanQtyStr,
      unit_price: nextPriceRaw,
      total_amount: computedTotal,
    }));
  };

  const openAddDocumentModal = (defaultLocId = null) => {
    if (!canManageRecords) return;
    setMenuOpen(false);
    if (locations.length === 0) {
      Alert.alert(
        'No Table / Rack Yet',
        'Please add a Table, Desk Tray, or Open Rack first before recording a PR/PO.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: '+ Add Location', onPress: () => openAddLocationModal('desk_tray') },
        ]
      );
      return;
    }
    setEditingDoc(null);
    setDocForm({
      pr_number: '',
      po_number: '',
      title_particulars: '',
      supplier_name: '',
      end_user_unit: '',
      quantity: '1',
      unit_price: '',
      total_amount: '',
      date_completed: getTodayIsoDate(),
      storage_location_id: String(defaultLocId || locations[0]?.id || ''),
    });
    setShowDocModal(true);
  };

  const openEditDocumentModal = (doc) => {
    if (!canManageRecords || !doc) return;
    const qty = Math.max(1, Number(doc.quantity) || 1);
    const derivedPrice =
      doc.unit_price !== null && doc.unit_price !== undefined && doc.unit_price !== ''
        ? String(doc.unit_price)
        : doc.total_amount !== null && doc.total_amount !== undefined && doc.total_amount !== ''
        ? (Number(doc.total_amount) / qty).toFixed(2)
        : '';
    setEditingDoc(doc);
    setDocForm({
      pr_number: doc.pr_number || '',
      po_number: doc.po_number || '',
      title_particulars: doc.title_particulars || '',
      supplier_name: doc.supplier_name || '',
      end_user_unit: doc.end_user_unit || '',
      quantity: String(qty),
      unit_price: derivedPrice,
      total_amount: doc.total_amount !== null && doc.total_amount !== undefined ? String(doc.total_amount) : '',
      date_completed: doc.date_completed ? String(doc.date_completed).slice(0, 10) : getTodayIsoDate(),
      storage_location_id: String(doc.storage_location_id || locations[0]?.id || ''),
    });
    setShowDocModal(true);
  };

  const handleSaveDocument = async () => {
    if (!canManageRecords) return;
    if (
      !docForm.pr_number.trim() ||
      !docForm.po_number.trim() ||
      !docForm.title_particulars.trim() ||
      !docForm.supplier_name.trim() ||
      !docForm.end_user_unit.trim() ||
      !docForm.date_completed.trim() ||
      !docForm.storage_location_id
    ) {
      Alert.alert('Required Fields', 'Please complete all required (*) fields before saving.');
      return;
    }

    const cleanQty = Math.max(1, parseInt(docForm.quantity, 10) || 1);
    const hasPrice = docForm.unit_price !== '' && !Number.isNaN(Number(docForm.unit_price));
    const computedTotal = hasPrice
      ? (cleanQty * Number(docForm.unit_price)).toFixed(2)
      : docForm.total_amount !== ''
      ? docForm.total_amount
      : null;

    const payload = {
      pr_number: docForm.pr_number.trim(),
      po_number: docForm.po_number.trim(),
      title_particulars: docForm.title_particulars.trim(),
      supplier_name: docForm.supplier_name.trim(),
      end_user_unit: docForm.end_user_unit.trim(),
      quantity: cleanQty,
      unit_price: hasPrice ? Number(docForm.unit_price) : null,
      total_amount: computedTotal !== null ? Number(computedTotal) : null,
      date_completed: docForm.date_completed.trim(),
      storage_location_id: Number(docForm.storage_location_id),
      folder_no: '',
    };

    setSubmitting(true);
    try {
      if (editingDoc) {
        await api.put(`/documents/${editingDoc.id}`, payload);
        Alert.alert('Record Updated', `Updated PR ${payload.pr_number} / PO ${payload.po_number}.`);
      } else {
        await api.post('/documents', payload);
        Alert.alert('PR / PO Recorded', `Recorded PR ${payload.pr_number} / PO ${payload.po_number} successfully.`);
      }
      setShowDocModal(false);
      setEditingDoc(null);
      await refreshAll();
    } catch (err) {
      Alert.alert('Save Failed', err.response?.data?.message || 'Could not save PR/PO record.');
    } finally {
      setSubmitting(false);
    }
  };

  // Officer / Supply Head Approve or Reject Request
  const handleReviewDecision = async () => {
    if (!canManageRecords || !reviewTarget) return;
    if (reviewTarget.mode === 'reject' && !reviewNotes.trim()) {
      Alert.alert('Required', 'Please enter a brief reason when rejecting a request.');
      return;
    }

    setSubmitting(true);
    try {
      await api.post(`/requests/${reviewTarget.req.id}/${reviewTarget.mode}`, {
        review_notes: reviewNotes.trim(),
      });
      const wasApprove = reviewTarget.mode === 'approve';
      setReviewTarget(null);
      setReviewNotes('');
      await refreshAll();
      Alert.alert('Done', wasApprove ? 'Request approved and executed.' : 'Request rejected.');
    } catch (err) {
      Alert.alert('Error', err.response?.data?.message || 'Could not process review decision.');
    } finally {
      setSubmitting(false);
    }
  };

  // Admin: Approve or Revoke Stakeholder Account
  const handleToggleUserStatus = async (targetUser) => {
    if (!isAdmin) return;
    const nextActive = !targetUser.is_active;
    try {
      await api.put(`/users/${targetUser.id}`, {
        name: targetUser.name,
        email: targetUser.email,
        role: targetUser.role,
        is_active: nextActive,
      });
      await fetchUsers();
      Alert.alert(
        nextActive ? 'Account Approved' : 'Access Revoked',
        `${targetUser.name} is now ${nextActive ? 'approved and active' : 'inactive'}.`
      );
    } catch (err) {
      Alert.alert('Error', err.response?.data?.message || 'Could not update account status.');
    }
  };

  // Page Titles matching Web Mobile
  const pageHeaderMeta = {
    locator: {
      title: settings.archive_heading || 'PR & PO Desk & Release Locator',
      sub:
        settings.archive_description ||
        'Locate and track active PR & PO documents across Supply Section tables, trays, and official releases.',
    },
    locations: {
      title: 'Supply Tables, Trays & Open Racks',
      sub: 'Inspect active document spots across Supply Section desks, counters, and open file racks.',
    },
    requests: {
      title: isStaff ? 'My Submitted Requests' : 'Pending & Reviewed Staff Approvals',
      sub: isStaff
        ? 'Track approval status for your Borrow, Official Release, Relocation, and New Table requests.'
        : 'Review, approve, or reject Check-Out, Official Release, Relocation, and New Location requests.',
    },
    reports: {
      title: 'Reports & Audit Oversight',
      sub: 'Monitor officially released PR/PO documents, overdue borrows, and live system audit logs.',
    },
    users: {
      title: 'Accounts & Role Approvals',
      sub: 'Approve pending Supply Officer and Supply Staff registrations and manage stakeholder access.',
    },
    settings: {
      title: 'General Settings',
      sub: 'Manage your password, display preferences, institution branding, archival rules, security policies, and backups.',
    },
  }[activeTab] || { title: 'DocuTrack', sub: '' };

  // ==========================================
  // LOGIN VIEW (Clean, no presets/placeholders/theme)
  // ==========================================
  if (!token) {
    return (
      <SafeAreaView style={styles.loginContainer}>
        <StatusBar barStyle="light-content" backgroundColor="#3b0202" />
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={{ flex: 1, justifyContent: 'center' }}
        >
          <View style={[styles.loginCard, { backgroundColor: '#ffffff' }]}>
            <View style={styles.loginBanner}>
              <Image
                source={require('./assets/zppsu-logo.png')}
                style={styles.loginLogo}
                resizeMode="contain"
              />
              <Text style={styles.univTitle}>ZAMBOANGA PENINSULA POLYTECHNIC STATE UNIVERSITY</Text>
              <Text style={styles.brandTitle}>ZPPSU Supply Section</Text>
              <Text style={styles.brandSub}>DocuTrack • PR &amp; PO Desk &amp; Release Tracker</Text>
            </View>

            <View style={styles.loginForm}>
              <Text style={[styles.label, { color: '#0f172a', marginTop: 0 }]}>Email Address</Text>
              <TextInput
                style={[styles.input, { backgroundColor: '#ffffff', borderColor: '#cbd5e1', color: '#0f172a' }]}
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                keyboardType="email-address"
              />

              <Text style={[styles.label, { color: '#0f172a' }]}>Password</Text>
              <View style={[styles.passwordInputWrap, { backgroundColor: '#ffffff', borderColor: '#cbd5e1' }]}>
                <TextInput
                  style={[styles.passwordInputField, { color: '#0f172a' }]}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry={!showLoginPassword}
                />
                <TouchableOpacity
                  onPress={() => setShowLoginPassword((prev) => !prev)}
                  accessibilityLabel={showLoginPassword ? 'Hide password' : 'Show password'}
                  style={styles.eyeToggleBtn}
                  activeOpacity={0.7}
                >
                  <Image
                    source={showLoginPassword ? require('./assets/eye-off.png') : require('./assets/eye.png')}
                    style={styles.eyeIconImg}
                    resizeMode="contain"
                  />
                </TouchableOpacity>
              </View>

              <TouchableOpacity style={styles.primaryBtn} onPress={handleLogin} disabled={authLoading}>
                {authLoading ? (
                  <ActivityIndicator color="#fde68a" />
                ) : (
                  <Text style={styles.primaryBtnText}>Sign In to ZPPSU Locator</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  // Grouped locations for Tables & Trays tab
  const deskLocations = locations.filter((l) => l.location_type !== 'file_rack');
  const rackLocations = locations.filter((l) => l.location_type === 'file_rack');

  // ==========================================
  // AUTHENTICATED PORTAL VIEW (Web Mobile Match)
  // ==========================================
  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
      <StatusBar barStyle="light-content" backgroundColor="#5c0606" />

      {/* Sticky Maroon & Gold Header + Collapsible Hamburger Drawer */}
      <View style={styles.headerWrapper}>
        <View style={styles.headerBar}>
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => navigateToTab('locator')}
            style={styles.headerLeft}
          >
            <Image
              source={require('./assets/zppsu-logo.png')}
              style={styles.headerLogo}
              resizeMode="contain"
            />
            <View style={{ flex: 1 }}>
              <Text style={styles.headerUniv} numberOfLines={2}>
                {(settings.institution_name || 'Zamboanga Peninsula Polytechnic State University').toUpperCase()}
              </Text>
              <Text style={styles.headerTitle} numberOfLines={1}>
                {settings.office_name || 'ZPPSU Supply Section'}
              </Text>
              <View style={styles.docuTrackBadge}>
                <Text style={styles.docuTrackBadgeText}>DocuTrack</Text>
              </View>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.hamburgerBtn}
            onPress={() => setMenuOpen((prev) => !prev)}
            activeOpacity={0.8}
          >
            <Text style={styles.hamburgerIcon}>{menuOpen ? '✕' : '☰'}</Text>
            {!menuOpen && (pendingRequestsCount > 0 || (isAdmin && pendingUsersCount > 0)) && (
              <View style={styles.hamburgerDot} />
            )}
          </TouchableOpacity>
        </View>

        {/* Collapsible Hamburger Menu Drawer (Exact Match to Screenshot 1) */}
        {menuOpen && (
          <View style={styles.drawerContainer}>
            {/* Signed-In User Card */}
            <View style={styles.drawerUserCard}>
              <View style={{ flex: 1 }}>
                <Text style={styles.drawerUserName} numberOfLines={1}>
                  {user?.name}
                </Text>
                <Text style={styles.drawerUserRole} numberOfLines={2}>
                  {formatRoleLabel(user?.role)}
                </Text>
              </View>
              <View style={styles.drawerUserBtns}>
                <TouchableOpacity style={styles.drawerPassBtn} onPress={openPasswordModal}>
                  <Text style={styles.drawerPassBtnText}>🔒 Password</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.drawerLogoutBtn} onPress={handleLogout}>
                  <Text style={styles.drawerLogoutBtnText}>Logout</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Role-Aware Navigation Items */}
            <View style={styles.drawerNavList}>
              <TouchableOpacity
                style={[styles.drawerNavItem, activeTab === 'locator' && styles.drawerNavItemActive]}
                onPress={() => navigateToTab('locator')}
              >
                <View style={styles.drawerNavLeft}>
                  <Text style={{ fontSize: 14 }}>📄</Text>
                  <Text style={[styles.drawerNavText, activeTab === 'locator' && styles.drawerNavTextActive]}>
                    PR &amp; PO Locator
                  </Text>
                </View>
                <Text style={[styles.drawerNavChevron, activeTab === 'locator' && styles.drawerNavChevronActive]}>›</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.drawerNavItem, activeTab === 'locations' && styles.drawerNavItemActive]}
                onPress={() => navigateToTab('locations')}
              >
                <View style={styles.drawerNavLeft}>
                  <Text style={{ fontSize: 14 }}>🗂</Text>
                  <Text style={[styles.drawerNavText, activeTab === 'locations' && styles.drawerNavTextActive]}>
                    Tables &amp; Trays ({locations.length})
                  </Text>
                </View>
                <Text style={[styles.drawerNavChevron, activeTab === 'locations' && styles.drawerNavChevronActive]}>›</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.drawerNavItem, activeTab === 'requests' && styles.drawerNavItemActive]}
                onPress={() => navigateToTab('requests')}
              >
                <View style={styles.drawerNavLeft}>
                  <Text style={{ fontSize: 14 }}>📋</Text>
                  <Text style={[styles.drawerNavText, activeTab === 'requests' && styles.drawerNavTextActive]}>
                    {isStaff ? 'My Requests' : isOfficer ? 'Approvals' : 'Requests'}
                  </Text>
                </View>
                {pendingRequestsCount > 0 ? (
                  <View style={[styles.drawerBadge, activeTab === 'requests' && styles.drawerBadgeActive]}>
                    <Text style={[styles.drawerBadgeText, activeTab === 'requests' && styles.drawerBadgeTextActive]}>
                      {pendingRequestsCount} Pending
                    </Text>
                  </View>
                ) : (
                  <Text style={[styles.drawerNavChevron, activeTab === 'requests' && styles.drawerNavChevronActive]}>›</Text>
                )}
              </TouchableOpacity>

              {canViewReports && (
                <TouchableOpacity
                  style={[styles.drawerNavItem, activeTab === 'reports' && styles.drawerNavItemActive]}
                  onPress={() => navigateToTab('reports')}
                >
                  <View style={styles.drawerNavLeft}>
                    <Text style={{ fontSize: 14 }}>📊</Text>
                    <Text style={[styles.drawerNavText, activeTab === 'reports' && styles.drawerNavTextActive]}>
                      Reports &amp; Audit
                    </Text>
                  </View>
                  <Text style={[styles.drawerNavChevron, activeTab === 'reports' && styles.drawerNavChevronActive]}>›</Text>
                </TouchableOpacity>
              )}

              {isAdmin && (
                <TouchableOpacity
                  style={[styles.drawerNavItem, activeTab === 'users' && styles.drawerNavItemActive]}
                  onPress={() => navigateToTab('users')}
                >
                  <View style={styles.drawerNavLeft}>
                    <Text style={{ fontSize: 14 }}>👥</Text>
                    <Text style={[styles.drawerNavText, activeTab === 'users' && styles.drawerNavTextActive]}>
                      Accounts &amp; Roles
                    </Text>
                  </View>
                  {pendingUsersCount > 0 ? (
                    <View style={[styles.drawerBadge, activeTab === 'users' && styles.drawerBadgeActive]}>
                      <Text style={[styles.drawerBadgeText, activeTab === 'users' && styles.drawerBadgeTextActive]}>
                        {pendingUsersCount} Pending
                      </Text>
                    </View>
                  ) : (
                    <Text style={[styles.drawerNavChevron, activeTab === 'users' && styles.drawerNavChevronActive]}>›</Text>
                  )}
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={[styles.drawerNavItem, activeTab === 'settings' && styles.drawerNavItemActive]}
                onPress={() => navigateToTab('settings')}
              >
                <View style={styles.drawerNavLeft}>
                  <Text style={{ fontSize: 14 }}>⚙</Text>
                  <Text style={[styles.drawerNavText, activeTab === 'settings' && styles.drawerNavTextActive]}>
                    General Settings
                  </Text>
                </View>
                <Text style={[styles.drawerNavChevron, activeTab === 'settings' && styles.drawerNavChevronActive]}>›</Text>
              </TouchableOpacity>
            </View>

            {/* Drawer Footer Quick Actions (Officer & Head ONLY) */}
            {canManageRecords ? (
              <View style={styles.drawerFooterActions}>
                <TouchableOpacity style={styles.drawerAddLocBtn} onPress={() => openAddLocationModal('desk_tray')}>
                  <Text style={styles.drawerAddLocText}>+ Location</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.drawerRecordBtn} onPress={() => openAddDocumentModal()}>
                  <Text style={styles.drawerRecordText}>+ Record PR / PO</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.staffAccessNote}>
                <Text style={styles.staffAccessNoteText}>
                  👁 Search &amp; Request Access • Approvals required by Supply Officer / Head
                </Text>
              </View>
            )}
          </View>
        )}
      </View>

      {/* Main Scrollable Portal Content */}
      <ScrollView
        contentContainerStyle={styles.mainScrollContent}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={loading || locationsLoading || requestsLoading}
            onRefresh={refreshAll}
            tintColor="#7a0000"
          />
        }
      >
        {/* Page Heading */}
        <View style={styles.pageHeadingWrap}>
          <Text style={[styles.pageTitle, { color: theme.accentText }]}>{pageHeaderMeta.title}</Text>
          <Text style={[styles.pageSubtitle, { color: theme.muted }]}>{pageHeaderMeta.sub}</Text>
        </View>

        {/* Utility Status Card (Matches Web Mobile Screenshot 2) */}
        <View style={[styles.utilityCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
          <View style={[styles.utilityRowTop, { borderBottomColor: theme.border }]}>
            <View style={[styles.onlinePill, !apiOnline && styles.offlinePill]}>
              <View style={[styles.onlineDot, !apiOnline && { backgroundColor: '#ef4444' }]} />
              <Text style={[styles.onlineText, !apiOnline && { color: '#b91c1c' }]}>
                {apiOnline ? 'Online' : 'Offline'}
              </Text>
            </View>

            <View style={styles.utilityTopRight}>
              <TouchableOpacity style={styles.bellBtn} onPress={() => setShowNotifModal(true)}>
                <Text style={styles.bellIcon}>🔔</Text>
                {liveNotifications.length > 0 && (
                  <View style={styles.bellBadge}>
                    <Text style={styles.bellBadgeText}>{liveNotifications.length}</Text>
                  </View>
                )}
              </TouchableOpacity>
              <Text style={[styles.liveClockText, { color: theme.accentText }]}>
                🕒 {formattedClockTime}
              </Text>
            </View>
          </View>

          <View style={styles.utilityRowBottom}>
            <View style={styles.themeSwitchWrap}>
              <Switch
                value={darkMode}
                onValueChange={setDarkMode}
                trackColor={{ false: '#e7e5e4', true: '#7a0000' }}
                thumbColor={darkMode ? '#f59e0b' : '#ffffff'}
              />
              <Text style={[styles.themeSwitchLabel, { color: theme.text }]}>
                {darkMode ? 'Dark Mode' : 'Light Mode'}
              </Text>
            </View>

            <View style={styles.utilityLinksRight}>
              <TouchableOpacity style={styles.utilityLinkBtn} onPress={() => navigateToTab('settings')}>
                <Text style={[styles.utilityLinkText, { color: theme.muted }]}>⚙ Settings</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.utilityLinkBtn} onPress={() => setShowHelpModal(true)}>
                <Text style={[styles.utilityLinkText, { color: theme.muted }]}>❓ Help</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {/* 4 Summary KPI Cards (2x2 Grid — Always Visible Like Web) */}
        <View style={styles.kpiGrid}>
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => {
              setStatusFilter('');
              setLocationFilterId('');
              navigateToTab('locator');
            }}
            style={[styles.kpiCard, { backgroundColor: theme.card, borderColor: theme.border, borderLeftColor: '#7a0000' }]}
          >
            <View style={styles.kpiInfo}>
              <Text style={[styles.kpiLabel, { color: theme.muted }]} numberOfLines={1}>Total PR &amp; PO</Text>
              <Text style={[styles.kpiValue, { color: theme.accentText }]}>{totalDocsCount}</Text>
              <Text style={[styles.kpiSub, { color: theme.muted }]} numberOfLines={1}>Logged in DocuTrack</Text>
            </View>
            <View style={[styles.kpiIconBox, { backgroundColor: darkMode ? '#3b1515' : '#fef2f2' }]}>
              <Text style={styles.kpiIconText}>📄</Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => {
              setStatusFilter('on_desk');
              navigateToTab('locator');
            }}
            style={[styles.kpiCard, { backgroundColor: theme.card, borderColor: theme.border, borderLeftColor: '#0284c7' }]}
          >
            <View style={styles.kpiInfo}>
              <Text style={[styles.kpiLabel, { color: theme.muted }]} numberOfLines={1}>On Desk / Ready</Text>
              <Text style={[styles.kpiValue, { color: '#0284c7' }]}>{onDeskCount}</Text>
              <Text style={[styles.kpiSub, { color: theme.muted }]} numberOfLines={1}>Ready on Table</Text>
            </View>
            <View style={[styles.kpiIconBox, { backgroundColor: darkMode ? '#0c2a42' : '#f0f9ff' }]}>
              <Text style={styles.kpiIconText}>✓</Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => {
              setStatusFilter('released');
              navigateToTab('locator');
            }}
            style={[styles.kpiCard, { backgroundColor: theme.card, borderColor: theme.border, borderLeftColor: '#d97706' }]}
          >
            <View style={styles.kpiInfo}>
              <Text style={[styles.kpiLabel, { color: theme.muted }]} numberOfLines={1}>Borrowed / Rel.</Text>
              <Text style={[styles.kpiValue, { color: '#d97706' }]}>{borrowedCount + releasedCount}</Text>
              <Text style={[styles.kpiSub, { color: theme.muted }]} numberOfLines={1}>
                {borrowedCount} Borrowed • {releasedCount} Rel.
              </Text>
            </View>
            <View style={[styles.kpiIconBox, { backgroundColor: darkMode ? '#3d2508' : '#fffbeb' }]}>
              <Text style={styles.kpiIconText}>🕒</Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => navigateToTab('locations')}
            style={[styles.kpiCard, { backgroundColor: theme.card, borderColor: theme.border, borderLeftColor: '#b45309' }]}
          >
            <View style={styles.kpiInfo}>
              <Text style={[styles.kpiLabel, { color: theme.muted }]} numberOfLines={1}>Tables &amp; Trays</Text>
              <Text style={[styles.kpiValue, { color: theme.accentText }]}>{locations.length}</Text>
              <Text style={[styles.kpiSub, { color: theme.muted }]} numberOfLines={1}>
                {tablesCount} Tables • {racksCount} Racks
              </Text>
            </View>
            <View style={[styles.kpiIconBox, { backgroundColor: darkMode ? '#3b1515' : '#fef2f2' }]}>
              <Text style={styles.kpiIconText}>🗂</Text>
            </View>
          </TouchableOpacity>
        </View>

        {/* ========================================== */}
        {/* TAB 1: PR & PO LOCATOR                     */}
        {/* ========================================== */}
        {activeTab === 'locator' && (
          <View style={{ gap: 12 }}>
            {/* Search & Filter Card (Matches Web Mobile Screenshot 2) */}
            <View style={[styles.filterCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
              <View style={styles.searchRow}>
                <TextInput
                  style={[styles.searchInput, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                  placeholder="Search PR No., PO No., Supplier..."
                  placeholderTextColor={theme.muted}
                  value={search}
                  onChangeText={setSearch}
                  onSubmitEditing={() => fetchDocuments(search)}
                />
                <TouchableOpacity style={styles.searchBtn} onPress={() => fetchDocuments(search)}>
                  <Text style={styles.searchBtnText}>Search</Text>
                </TouchableOpacity>
              </View>

              {/* Table / Tray Filter Dropdown */}
              <TouchableOpacity
                style={[styles.dropdownBtn, { backgroundColor: theme.inputBg, borderColor: theme.border }]}
                onPress={() => setShowLocFilterModal(true)}
              >
                <Text style={[styles.dropdownBtnText, { color: theme.text }]} numberOfLines={1}>
                  {selectedFilterLocation
                    ? `${selectedFilterLocation.location_code} — ${selectedFilterLocation.zone_label || 'Spot'}`
                    : `All Tables & Trays (${locations.length})`}
                </Text>
                <Text style={{ color: theme.muted, fontSize: 14 }}>▾</Text>
              </TouchableOpacity>

              {/* 4-Way Segmented Status Bar */}
              <View style={[styles.segmentedBar, { backgroundColor: theme.pillBg }]}>
                {[
                  { label: 'All', val: '' },
                  { label: 'On Desk', val: 'on_desk' },
                  { label: 'Borrowed', val: 'checked_out' },
                  { label: 'Released', val: 'released' },
                ].map((tab) => {
                  const active = statusFilter === tab.val;
                  return (
                    <TouchableOpacity
                      key={tab.label}
                      style={[styles.segmentedBtn, active && styles.segmentedBtnActive]}
                      onPress={() => setStatusFilter(tab.val)}
                    >
                      <Text
                        style={[
                          styles.segmentedText,
                          { color: theme.muted },
                          active && styles.segmentedTextActive,
                        ]}
                      >
                        {tab.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* Documents List */}
            {loading && displayedDocuments.length === 0 ? (
              <ActivityIndicator size="large" color="#7a0000" style={{ marginTop: 28 }} />
            ) : displayedDocuments.length === 0 ? (
              <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border, alignItems: 'center', paddingVertical: 28 }]}>
                <Text style={[styles.metaText, { color: theme.muted }]}>No matching PR/PO records found.</Text>
              </View>
            ) : (
              displayedDocuments.map((item) => {
                const available = isDocOnDesk(item.physical_status);
                const pendingReq = hasPendingCheckoutForDoc(item.id);
                const st = getStatusBadgeStyle(item.physical_status, darkMode);
                const isRack = item.storage_location?.location_type === 'file_rack';

                return (
                  <View key={item.id} style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
                    <View style={styles.cardHeader}>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.prText, { color: theme.accentText }]}>PR: {item.pr_number}</Text>
                        <Text style={[styles.poText, { color: theme.muted }]}>PO: {item.po_number}</Text>
                      </View>
                      <View style={[styles.statusPill, { backgroundColor: st.bg, borderColor: st.border }]}>
                        <View style={[styles.statusDot, { backgroundColor: st.dot }]} />
                        <Text style={[styles.statusPillText, { color: st.text }]}>{st.label}</Text>
                      </View>
                    </View>

                    <Text style={[styles.titleText, { color: theme.text }]}>{item.title_particulars}</Text>
                    <Text style={[styles.metaText, { color: theme.muted }]}>
                      {item.supplier_name} • {item.end_user_unit}
                    </Text>
                    <Text style={[styles.metaText, { color: theme.muted }]}>
                      Completed: {item.date_completed}
                      {item.total_amount !== null && item.total_amount !== undefined && item.total_amount !== ''
                        ? ` • ₱${Number(item.total_amount).toLocaleString('en-PH', { minimumFractionDigits: 2 })}`
                        : ''}
                    </Text>
                    {item.created_at && (
                      <Text style={[styles.metaText, { color: theme.accentText, fontWeight: '600', marginTop: 2 }]}>
                        🕒 {formatShortDateTime(item.created_at)}
                      </Text>
                    )}

                    {/* Current Table / Desk Spot Banner */}
                    <TouchableOpacity
                      activeOpacity={0.8}
                      onPress={() => item.storage_location_id && handleInspectLocation(item.storage_location_id)}
                      style={[
                        styles.coordBox,
                        {
                          backgroundColor: isRack ? theme.rackBg : theme.coordBg,
                          borderColor: isRack ? theme.rackBorder : theme.coordBorder,
                        },
                      ]}
                    >
                      <Text style={[styles.coordLabel, { color: isRack ? '#0d9488' : theme.coordLabel }]}>
                        {isRack ? 'OPEN FILE RACK SPOT:' : 'CURRENT TABLE / DESK SPOT:'}
                      </Text>
                      <Text style={[styles.coordValue, { color: isRack ? theme.rackText : theme.coordText }]}>
                        {item.storage_location?.location_code || 'Unassigned'}
                        {item.storage_location?.zone_label ? ` • ${item.storage_location.zone_label}` : ''}
                        {item.storage_location?.shelf_no ? ` ➔ ${item.storage_location.shelf_no}` : ''}
                      </Text>
                    </TouchableOpacity>

                    {/* Role-Aware Action Row */}
                    <View style={styles.cardActionRow}>
                      <TouchableOpacity
                        style={[styles.detailsBtn, { backgroundColor: theme.subBg, borderColor: theme.border }]}
                        onPress={() => handleInspectDocument(item.id)}
                      >
                        <Text style={[styles.detailsBtnText, { color: theme.text }]}>Details</Text>
                      </TouchableOpacity>

                      {canManageRecords ? (
                        <TouchableOpacity
                          style={[
                            styles.actionBtnFlex,
                            available
                              ? styles.actionBtnMaroon
                              : item.physical_status === 'released'
                              ? styles.actionBtnViolet
                              : styles.actionBtnGreen,
                          ]}
                          onPress={() => {
                            setSelectedDoc(item);
                            setActionType('released');
                            setBorrowerName(item.physical_status === 'released' ? (item.released_to || '') : '');
                            setReleasedOffice('');
                            setPurpose('');
                          }}
                        >
                          <Text style={[styles.actionBtnText, !available && { color: '#ffffff' }]}>
                            {available
                              ? 'Borrow / Release'
                              : item.physical_status === 'released'
                              ? 'Re-Receive'
                              : 'Log Return'}
                          </Text>
                        </TouchableOpacity>
                      ) : available ? (
                        pendingReq ? (
                          <View style={[styles.actionBtnFlex, styles.pendingPillBtn]}>
                            <Text style={styles.pendingPillText}>Pending Approval</Text>
                          </View>
                        ) : (
                          <TouchableOpacity
                            style={[styles.actionBtnFlex, styles.actionBtnMaroon]}
                            onPress={() => openCheckoutRequestModal(item)}
                          >
                            <Text style={styles.actionBtnText}>Request Use / Release</Text>
                          </TouchableOpacity>
                        )
                      ) : (
                        <View style={[styles.actionBtnFlex, { backgroundColor: theme.subBg, borderWidth: 1, borderColor: theme.border }]}>
                          <Text style={[styles.disabledBtnText, { color: theme.muted }]}>
                            {item.physical_status === 'released' ? 'Released' : 'Unavailable'}
                          </Text>
                        </View>
                      )}
                    </View>
                  </View>
                );
              })
            )}
          </View>
        )}

        {/* ========================================== */}
        {/* TAB 2: TABLES & TRAYS                      */}
        {/* ========================================== */}
        {activeTab === 'locations' && (
          <View style={{ gap: 12 }}>
            <View style={[styles.infoBanner, { backgroundColor: theme.card, borderColor: theme.border }]}>
              <Text style={[styles.infoBannerTitle, { color: theme.accentText }]}>
                Active Supply Section Spots
              </Text>
              <Text style={[styles.infoBannerSub, { color: theme.muted }]}>
                {isStaff
                  ? 'Tap any table or rack to inspect its PR/PO documents, or submit a request for a new table/rack.'
                  : 'Tap any table or rack to view its contents, edit its label, or log a new PR/PO directly there.'}
              </Text>
              {canManageRecords ? (
                <View style={styles.staffReqActions}>
                  <TouchableOpacity style={[styles.smallGoldBtn, { flex: 1 }]} onPress={() => openAddLocationModal('desk_tray')}>
                    <Text style={styles.smallGoldBtnText}>+ Add Table / Tray</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[styles.smallMaroonBtn, { flex: 1 }]} onPress={() => openAddLocationModal('file_rack')}>
                    <Text style={styles.smallMaroonBtnText}>+ Add Open Rack</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <TouchableOpacity style={[styles.smallGoldBtn, { marginTop: 10 }]} onPress={openNewLocationRequestModal}>
                  <Text style={styles.smallGoldBtnText}>+ Request New Table / Rack</Text>
                </TouchableOpacity>
              )}
            </View>

            {[
              { title: 'TABLES & DESKS', items: deskLocations, isRack: false },
              { title: 'OPEN RACKS', items: rackLocations, isRack: true },
            ]
              .filter((grp) => grp.items.length > 0)
              .map((grp) => (
                <View key={grp.title} style={{ gap: 10 }}>
                  <View style={styles.groupBanner}>
                    <View style={styles.groupBannerPill}>
                      <Text style={styles.groupBannerPillText}>{grp.title}</Text>
                    </View>
                    <Text style={styles.groupBannerCount}>
                      {grp.items.length} {grp.isRack ? 'Rack(s)' : 'Table(s)'} •{' '}
                      {grp.items.reduce((sum, l) => sum + (l.documents_count || 0), 0)} Active Docs
                    </Text>
                  </View>

                  {grp.items.map((loc) => {
                    const used = loc.documents_count || 0;
                    const max = loc.max_capacity || 50;
                    const pct = Math.min(100, Math.round((used / max) * 100));
                    return (
                      <TouchableOpacity
                        key={loc.id}
                        activeOpacity={0.85}
                        onPress={() => handleInspectLocation(loc.id)}
                        style={[
                          styles.card,
                          {
                            backgroundColor: theme.card,
                            borderColor: theme.border,
                            borderLeftColor: grp.isRack ? '#0d9488' : '#0284c7',
                          },
                        ]}
                      >
                        <View style={styles.cardHeader}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                            <View style={[styles.locCodeChip, { backgroundColor: grp.isRack ? '#0d9488' : '#0284c7' }]}>
                              <Text style={styles.locCodeChipText}>{loc.location_code}</Text>
                            </View>
                            <Text style={[styles.metaText, { color: theme.muted, fontWeight: '700' }]}>
                              {loc.shelf_no || (grp.isRack ? 'Main Tier' : 'Main Surface')}
                            </Text>
                          </View>
                          <Text style={[styles.metaText, { color: theme.accentText, fontWeight: '800' }]}>
                            {used} / {max} docs
                          </Text>
                        </View>

                        <Text style={[styles.titleText, { color: theme.text }]}>
                          {loc.zone_label || loc.location_code}
                        </Text>
                        {!!loc.description && (
                          <Text style={[styles.metaText, { color: theme.muted }]}>{loc.description}</Text>
                        )}

                        <View style={[styles.progressTrack, { backgroundColor: theme.pillBg }]}>
                          <View
                            style={[
                              styles.progressFill,
                              {
                                width: `${pct}%`,
                                backgroundColor: pct >= 90 ? '#dc2626' : grp.isRack ? '#0d9488' : '#0284c7',
                              },
                            ]}
                          />
                        </View>

                        {canManageRecords && (
                          <View style={styles.staffReqActions}>
                            <TouchableOpacity
                              style={[styles.detailsBtn, { flex: 1, backgroundColor: theme.subBg, borderColor: theme.border, paddingVertical: 8 }]}
                              onPress={() => openEditLocationModal(loc)}
                            >
                              <Text style={[styles.detailsBtnText, { color: theme.text, fontSize: 12 }]}>Edit Location</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={[styles.smallGoldBtn, { flex: 1, paddingVertical: 8 }]}
                              onPress={() => openAddDocumentModal(loc.id)}
                            >
                              <Text style={styles.smallGoldBtnText}>+ Add PR / PO</Text>
                            </TouchableOpacity>
                          </View>
                        )}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ))}
          </View>
        )}

        {/* ========================================== */}
        {/* TAB 3: REQUESTS / APPROVALS / MY REQUESTS  */}
        {/* ========================================== */}
        {activeTab === 'requests' && (
          <View style={{ gap: 12 }}>
            {isStaff && (
              <View style={[styles.infoBanner, { backgroundColor: theme.card, borderColor: theme.border }]}>
                <Text style={[styles.infoBannerTitle, { color: theme.accentText }]}>Submit a New Request</Text>
                <Text style={[styles.infoBannerSub, { color: theme.muted }]}>
                  Request relocation for an On-Desk PR/PO or request a new Supply Table / Rack.
                </Text>
                <View style={styles.staffReqActions}>
                  <TouchableOpacity style={[styles.smallGoldBtn, { flex: 1 }]} onPress={() => openRelocationModal()}>
                    <Text style={styles.smallGoldBtnText}>+ Request Relocation</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[styles.smallMaroonBtn, { flex: 1 }]} onPress={openNewLocationRequestModal}>
                    <Text style={styles.smallMaroonBtnText}>+ Request Table</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            <View style={[styles.segmentedBar, { backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border }]}>
              {[
                { label: `All (${requests.length})`, val: '' },
                { label: `Pending (${pendingRequestsCount})`, val: 'pending' },
                { label: 'Approved', val: 'approved' },
                { label: 'Rejected', val: 'rejected' },
              ].map((f) => {
                const active = reqStatusFilter === f.val;
                return (
                  <TouchableOpacity
                    key={f.label}
                    style={[styles.segmentedBtn, active && styles.segmentedBtnActive]}
                    onPress={() => setReqStatusFilter(f.val)}
                  >
                    <Text style={[styles.segmentedText, { color: theme.muted, fontSize: 11 }, active && styles.segmentedTextActive]}>
                      {f.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {filteredRequests.length === 0 ? (
              <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border, alignItems: 'center', paddingVertical: 28 }]}>
                <Text style={[styles.metaText, { color: theme.muted, textAlign: 'center' }]}>
                  {isStaff
                    ? 'You have not submitted any requests yet.'
                    : 'No requests match the selected filter.'}
                </Text>
              </View>
            ) : (
              filteredRequests.map((req) => {
                const typeLabel =
                  req.type === 'checkout'
                    ? 'Check-Out'
                    : req.type === 'release'
                    ? 'Official Release'
                    : req.type === 'relocation'
                    ? 'Relocation'
                    : 'New Location';
                const statusColor =
                  req.status === 'approved'
                    ? { bg: '#ecfdf5', border: '#a7f3d0', text: '#047857', dot: '#10b981' }
                    : req.status === 'rejected'
                    ? { bg: '#fef2f2', border: '#fecaca', text: '#b91c1c', dot: '#ef4444' }
                    : { bg: '#fffbeb', border: '#fde68a', text: '#b45309', dot: '#f59e0b' };

                return (
                  <View key={req.id} style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
                    <View style={styles.cardHeader}>
                      <View style={styles.reqTypePill}>
                        <Text style={styles.reqTypeText}>{typeLabel}</Text>
                      </View>
                      <View style={[styles.statusPill, { backgroundColor: statusColor.bg, borderColor: statusColor.border }]}>
                        <View style={[styles.statusDot, { backgroundColor: statusColor.dot }]} />
                        <Text style={[styles.statusPillText, { color: statusColor.text }]}>
                          {String(req.status || 'pending').toUpperCase()}
                        </Text>
                      </View>
                    </View>

                    {req.type === 'new_location' ? (
                      <View style={{ marginBottom: 6 }}>
                        <Text style={[styles.prText, { color: theme.accentText }]}>
                          {req.payload?.location_code} — {req.payload?.zone_label || 'New Spot'}
                        </Text>
                        <Text style={[styles.metaText, { color: theme.muted }]}>
                          Capacity: {req.payload?.max_capacity || 50} docs
                        </Text>
                      </View>
                    ) : (
                      <View style={{ marginBottom: 6 }}>
                        <Text style={[styles.prText, { color: theme.accentText }]}>
                          PR: {req.document?.pr_number || 'N/A'} • PO: {req.document?.po_number || 'N/A'}
                        </Text>
                        <Text style={[styles.titleText, { color: theme.text, marginBottom: 2 }]}>
                          {req.document?.title_particulars || 'Document'}
                        </Text>
                        {req.type === 'relocation' && (
                          <Text style={[styles.metaText, { color: '#2563eb', fontWeight: '700' }]}>
                            {req.payload?.from_location_code || req.document?.storage_location?.location_code} ➔ {req.target_location?.location_code}
                          </Text>
                        )}
                      </View>
                    )}

                    <View style={[styles.reqMetaBox, { backgroundColor: theme.subBg }]}>
                      <Text style={[styles.metaText, { color: theme.text, fontWeight: '700' }]}>
                        By {req.requester?.name || 'User'} ({formatRoleShort(req.requester?.role)}) • {formatShortDateTime(req.created_at)}
                      </Text>
                      {!!req.borrower_name && (
                        <Text style={[styles.metaText, { color: theme.accentText, fontWeight: '600', marginTop: 2 }]}>
                          {req.type === 'release' ? 'Receiver:' : 'Borrower:'} {req.borrower_name}
                          {req.payload?.released_office ? ` (${req.payload.released_office})` : ''}
                        </Text>
                      )}
                      {!!req.purpose && (
                        <Text style={[styles.metaText, { color: theme.muted, marginTop: 2 }]}>Purpose: {req.purpose}</Text>
                      )}
                      {!!req.review_notes && (
                        <Text style={[styles.metaText, { color: theme.muted, fontStyle: 'italic', marginTop: 4 }]}>
                          Review Note: &ldquo;{req.review_notes}&rdquo;
                        </Text>
                      )}
                    </View>

                    {canManageRecords && req.status === 'pending' && (
                      <View style={styles.decisionRow}>
                        <TouchableOpacity
                          style={[styles.decisionBtn, styles.approveBtn]}
                          onPress={() => {
                            setReviewNotes('');
                            setReviewTarget({ req, mode: 'approve' });
                          }}
                        >
                          <Text style={styles.decisionBtnText}>✓ Approve</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.decisionBtn, styles.rejectBtn]}
                          onPress={() => {
                            setReviewNotes('');
                            setReviewTarget({ req, mode: 'reject' });
                          }}
                        >
                          <Text style={[styles.decisionBtnText, { color: '#b91c1c' }]}>✕ Reject</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                );
              })
            )}
          </View>
        )}

        {/* ========================================== */}
        {/* TAB 4: REPORTS & AUDIT (OFFICER & HEAD)    */}
        {/* ========================================== */}
        {activeTab === 'reports' && canViewReports && (
          <View style={{ gap: 12 }}>
            <View style={[styles.segmentedBar, { backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border }]}>
              {[
                { label: `Released (${(reportData?.released_documents || []).length})`, val: 'released' },
                { label: `Borrowed (${(reportData?.borrowed_documents || []).length})`, val: 'borrowed' },
                { label: 'Audit Log', val: 'audit' },
              ].map((t) => {
                const active = reportSubTab === t.val;
                return (
                  <TouchableOpacity
                    key={t.val}
                    style={[styles.segmentedBtn, active && styles.segmentedBtnActive]}
                    onPress={() => setReportSubTab(t.val)}
                  >
                    <Text style={[styles.segmentedText, { color: theme.muted }, active && styles.segmentedTextActive]}>
                      {t.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {reportLoading && !reportData ? (
              <ActivityIndicator size="large" color="#7a0000" style={{ marginTop: 28 }} />
            ) : reportSubTab === 'released' ? (
              (reportData?.released_documents || []).length === 0 ? (
                <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border, alignItems: 'center', paddingVertical: 28 }]}>
                  <Text style={[styles.metaText, { color: theme.muted }]}>No PR/PO documents have been officially released yet.</Text>
                </View>
              ) : (
                (reportData?.released_documents || []).map((r) => (
                  <View key={r.id} style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border, borderLeftColor: '#7c3aed' }]}>
                    <View style={styles.cardHeader}>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.prText, { color: theme.accentText }]}>PR: {r.pr_number}</Text>
                        <Text style={[styles.poText, { color: theme.muted }]}>PO: {r.po_number}</Text>
                      </View>
                      <View style={[styles.statusPill, { backgroundColor: '#f5f3ff', borderColor: '#ddd6fe' }]}>
                        <View style={[styles.statusDot, { backgroundColor: '#8b5cf6' }]} />
                        <Text style={[styles.statusPillText, { color: '#6d28d9' }]}>Released</Text>
                      </View>
                    </View>
                    <Text style={[styles.titleText, { color: theme.text }]}>{r.title_particulars}</Text>
                    <View style={[styles.reqMetaBox, { backgroundColor: theme.subBg }]}>
                      <Text style={[styles.metaText, { color: theme.text, fontWeight: '700' }]}>
                        Received By: {r.released_to}{r.released_office ? ` (${r.released_office})` : ''}
                      </Text>
                      <Text style={[styles.metaText, { color: theme.muted }]}>
                        Released At: {formatShortDateTime(r.released_at)}
                      </Text>
                      {!!r.release_remarks && (
                        <Text style={[styles.metaText, { color: theme.muted }]}>Remarks: {r.release_remarks}</Text>
                      )}
                    </View>
                    <TouchableOpacity
                      style={[styles.actionBtnFlex, styles.actionBtnViolet, { marginTop: 10 }]}
                      onPress={() => {
                        setSelectedDoc({ id: r.id, pr_number: r.pr_number, po_number: r.po_number, physical_status: 'released' });
                        setBorrowerName(r.released_to || '');
                        setPurpose('Re-received back at Supply Section');
                      }}
                    >
                      <Text style={[styles.actionBtnText, { color: '#ffffff' }]}>Log Re-Receipt / Return</Text>
                    </TouchableOpacity>
                  </View>
                ))
              )
            ) : reportSubTab === 'borrowed' ? (
              (reportData?.borrowed_documents || []).length === 0 ? (
                <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border, alignItems: 'center', paddingVertical: 28 }]}>
                  <Text style={[styles.metaText, { color: theme.muted }]}>No documents are currently checked out / borrowed.</Text>
                </View>
              ) : (
                (reportData?.borrowed_documents || []).map((b) => (
                  <View key={b.id} style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border, borderLeftColor: b.is_overdue ? '#dc2626' : '#d97706' }]}>
                    <View style={styles.cardHeader}>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.prText, { color: theme.accentText }]}>PR: {b.pr_number}</Text>
                        <Text style={[styles.poText, { color: theme.muted }]}>PO: {b.po_number}</Text>
                      </View>
                      <View style={[styles.statusPill, b.is_overdue ? { backgroundColor: '#fef2f2', borderColor: '#fecaca' } : { backgroundColor: '#fffbeb', borderColor: '#fde68a' }]}>
                        <Text style={[styles.statusPillText, { color: b.is_overdue ? '#b91c1c' : '#b45309' }]}>
                          {b.is_overdue ? 'Overdue' : 'Within Limit'}
                        </Text>
                      </View>
                    </View>
                    <Text style={[styles.titleText, { color: theme.text }]}>{b.title_particulars}</Text>
                    <View style={[styles.reqMetaBox, { backgroundColor: theme.subBg }]}>
                      <Text style={[styles.metaText, { color: theme.text, fontWeight: '700' }]}>
                        Borrower: {b.borrower_name} ({b.days_out} {b.days_out === 1 ? 'day' : 'days'} out)
                      </Text>
                      <Text style={[styles.metaText, { color: theme.muted }]}>{formatShortDateTime(b.borrowed_at)}</Text>
                      {!!b.purpose && <Text style={[styles.metaText, { color: theme.muted }]}>{b.purpose}</Text>}
                    </View>
                    <TouchableOpacity
                      style={[styles.actionBtnFlex, styles.actionBtnGreen, { marginTop: 10 }]}
                      onPress={() => {
                        setSelectedDoc({ id: b.id, pr_number: b.pr_number, po_number: b.po_number, physical_status: 'checked_out' });
                        setBorrowerName(b.borrower_name || '');
                        setPurpose('Returned to Supply Desk');
                      }}
                    >
                      <Text style={[styles.actionBtnText, { color: '#ffffff' }]}>Log Return</Text>
                    </TouchableOpacity>
                  </View>
                ))
              )
            ) : (
              <View style={{ gap: 10 }}>
                <TextInput
                  style={[styles.input, { backgroundColor: theme.card, borderColor: theme.border, color: theme.text }]}
                  placeholder="Filter audit logs by user, action, or PR/PO..."
                  placeholderTextColor={theme.muted}
                  value={auditSearch}
                  onChangeText={setAuditSearch}
                />
                {filteredAuditLogs.slice(0, 60).map((log) => (
                  <View key={log.id} style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border, padding: 12 }]}>
                    <View style={styles.cardHeader}>
                      <Text style={[styles.metaText, { color: theme.accentText, fontWeight: '800', flex: 1 }]}>
                        {log.user_name || 'System'} ({formatRoleShort(log.user_role)})
                      </Text>
                      <Text style={[styles.metaText, { color: theme.muted, fontSize: 10.5 }]}>
                        {formatShortDateTime(log.created_at)}
                      </Text>
                    </View>
                    <Text style={[styles.metaText, { color: theme.text }]}>{log.description}</Text>
                  </View>
                ))}
              </View>
            )}
          </View>
        )}

        {/* ========================================== */}
        {/* TAB 5: ACCOUNTS & ROLES (ADMIN ONLY)       */}
        {/* ========================================== */}
        {activeTab === 'users' && isAdmin && (
          <View style={{ gap: 10 }}>
            {usersLoading && usersList.length === 0 ? (
              <ActivityIndicator size="large" color="#7a0000" style={{ marginTop: 28 }} />
            ) : (
              usersList.map((u) => (
                <View key={u.id} style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border, borderLeftColor: u.is_active ? '#059669' : '#f59e0b' }]}>
                  <View style={styles.cardHeader}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.titleText, { color: theme.text, marginBottom: 1 }]}>{u.name}</Text>
                      <Text style={[styles.metaText, { color: theme.muted }]}>{u.email}</Text>
                      <Text style={[styles.metaText, { color: theme.accentText, fontWeight: '700', marginTop: 2 }]}>
                        {formatRoleShort(u.role)}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.statusPill,
                        u.is_active
                          ? { backgroundColor: '#ecfdf5', borderColor: '#a7f3d0' }
                          : { backgroundColor: '#fffbeb', borderColor: '#fde68a' },
                      ]}
                    >
                      <Text style={[styles.statusPillText, { color: u.is_active ? '#047857' : '#b45309' }]}>
                        {u.is_active ? 'Approved' : 'Pending'}
                      </Text>
                    </View>
                  </View>

                  {Number(u.id) !== Number(user?.id) && (
                    <TouchableOpacity
                      style={[
                        styles.decisionBtn,
                        u.is_active ? styles.rejectBtn : styles.approveBtn,
                        { marginTop: 8 },
                      ]}
                      onPress={() => handleToggleUserStatus(u)}
                    >
                      <Text style={[styles.decisionBtnText, u.is_active && { color: '#b91c1c' }]}>
                        {u.is_active ? 'Revoke Access' : '✓ Approve Account'}
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              ))
            )}
          </View>
        )}

        {/* ========================================== */}
        {/* TAB 6: GENERAL SETTINGS (FULL WEB PARITY)  */}
        {/* ========================================== */}
        {activeTab === 'settings' && (
          <View style={{ gap: 12 }}>
            {/* Configuration Sections Navigation Grid (Matches Web Mobile) */}
            <View style={[styles.infoBanner, { backgroundColor: theme.card, borderColor: theme.border, padding: 12 }]}>
              <Text style={{ fontSize: 10, fontWeight: '800', color: theme.muted, letterSpacing: 0.6, marginBottom: 8 }}>
                CONFIGURATION SECTIONS
              </Text>
              <View style={styles.settingsNavGrid}>
                {[
                  { id: 'password', label: '🔒 My Password' },
                  { id: 'display', label: '⚙ Display & Clock' },
                  { id: 'institution', label: '🏛 Institution' },
                  { id: 'archival', label: '📦 Archival & Rules' },
                  { id: 'security', label: '🛡 Security Policies' },
                  ...(isAdmin ? [{ id: 'backup', label: '🗄 Backup & Restore' }] : []),
                ].map((sec) => {
                  const active = settingsSection === sec.id;
                  return (
                    <TouchableOpacity
                      key={sec.id}
                      style={[
                        styles.settingsNavBtn,
                        { backgroundColor: theme.subBg, borderColor: theme.border },
                        active && styles.settingsNavBtnActive,
                      ]}
                      onPress={() => {
                        setSettingsSection(sec.id);
                        if (sec.id === 'backup' && isAdmin) fetchBackupStatus();
                      }}
                    >
                      <Text
                        style={[
                          styles.settingsNavBtnText,
                          { color: theme.text },
                          active && styles.settingsNavBtnTextActive,
                        ]}
                        numberOfLines={1}
                      >
                        {sec.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* Active Settings Section Panel */}
            <View style={[styles.settingsPanel, { backgroundColor: theme.card, borderColor: theme.border }]}>
              {/* Maroon & Gold Section Banner */}
              <View style={styles.settingsPanelHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.settingsPanelTitle}>
                    {settingsSection === 'password' && 'My Account Password'}
                    {settingsSection === 'display' && 'Display, Clock & Interface'}
                    {settingsSection === 'institution' && 'Institution & System Branding'}
                    {settingsSection === 'archival' && 'Storage & PR/PO Rules'}
                    {settingsSection === 'security' && 'Account Governance & Security'}
                    {settingsSection === 'backup' && 'Database Backup & Restore'}
                  </Text>
                  <Text style={styles.settingsPanelSub}>
                    {settingsSection === 'password' && 'Change your personal account password anytime — available for all stakeholders.'}
                    {settingsSection === 'display' && 'Personalize live clock format, theme appearance, and card density.'}
                    {settingsSection === 'institution' && 'Customize university name, office title, and active fiscal year.'}
                    {settingsSection === 'archival' && 'Configure default table/rack capacity, warnings, and PR/PO code prefixes.'}
                    {settingsSection === 'security' && 'Control self-registration and Supply Head approval rules.'}
                    {settingsSection === 'backup' && 'Export a complete JSON snapshot or restore safely without losing passwords or audit logs.'}
                  </Text>
                </View>
              </View>

              {/* Read-Only Banner for Non-Admin on Global Sections */}
              {!isAdmin && settingsSection !== 'password' && settingsSection !== 'display' && (
                <View style={styles.readOnlyBanner}>
                  <Text style={styles.readOnlyBannerText}>
                    Read-Only View: Only the Supply Head (System Admin) can modify global settings. You can still update My Password and Display &amp; Clock.
                  </Text>
                </View>
              )}

              <View style={{ padding: 14 }}>
                {/* SECTION 1: MY PASSWORD (ALL ROLES) */}
                {settingsSection === 'password' && (
                  <View>
                    <View style={[styles.reqMetaBox, { backgroundColor: theme.subBg, marginBottom: 10 }]}>
                      <Text style={{ fontSize: 13, fontWeight: '800', color: theme.text }}>{user?.name}</Text>
                      <Text style={[styles.metaText, { color: theme.muted }]}>
                        {user?.email} • {formatRoleShort(user?.role)}
                      </Text>
                    </View>

                    {!!passwordSuccessMsg && (
                      <View style={styles.successBanner}>
                        <Text style={styles.successBannerText}>✓ {passwordSuccessMsg}</Text>
                      </View>
                    )}
                    {!!passwordErrorMsg && (
                      <View style={styles.errorBanner}>
                        <Text style={styles.errorBannerText}>{passwordErrorMsg}</Text>
                      </View>
                    )}

                    <Text style={[styles.label, { color: theme.text }]}>Current Password *</Text>
                    <TextInput
                      style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                      placeholder="Enter current password"
                      placeholderTextColor={theme.muted}
                      secureTextEntry
                      value={currentPassword}
                      onChangeText={setCurrentPassword}
                    />

                    <Text style={[styles.label, { color: theme.text }]}>New Password * (min. 6 characters)</Text>
                    <TextInput
                      style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                      placeholder="Enter new password"
                      placeholderTextColor={theme.muted}
                      secureTextEntry
                      value={newPassword}
                      onChangeText={setNewPassword}
                    />

                    <Text style={[styles.label, { color: theme.text }]}>Confirm New Password *</Text>
                    <TextInput
                      style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                      placeholder="Re-enter new password"
                      placeholderTextColor={theme.muted}
                      secureTextEntry
                      value={confirmPassword}
                      onChangeText={setConfirmPassword}
                    />

                    <TouchableOpacity
                      style={[styles.smallMaroonBtn, { marginTop: 14 }]}
                      onPress={() => handleUpdatePassword(false)}
                      disabled={submitting}
                    >
                      <Text style={styles.smallMaroonBtnText}>
                        {submitting ? 'Updating Password...' : '🔒 Update My Password'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}

                {/* SECTION 2: DISPLAY & CLOCK (ALL ROLES) */}
                {settingsSection === 'display' && (
                  <View style={{ gap: 10 }}>
                    <View style={[styles.switchRowCard, { backgroundColor: theme.subBg, borderColor: theme.border }]}>
                      <View style={{ flex: 1, paddingRight: 10 }}>
                        <Text style={{ fontSize: 13, fontWeight: '700', color: theme.text }}>Dark Mode Appearance</Text>
                        <Text style={[styles.metaText, { color: theme.muted }]}>Switch between Light and Dark theme.</Text>
                      </View>
                      <Switch
                        value={darkMode}
                        onValueChange={setDarkMode}
                        trackColor={{ false: '#cbd5e1', true: '#7a0000' }}
                        thumbColor={darkMode ? '#f59e0b' : '#ffffff'}
                      />
                    </View>

                    <View style={[styles.switchRowCard, { backgroundColor: theme.subBg, borderColor: theme.border }]}>
                      <View style={{ flex: 1, paddingRight: 10 }}>
                        <Text style={{ fontSize: 13, fontWeight: '700', color: theme.text }}>24-Hour Clock Format</Text>
                        <Text style={[styles.metaText, { color: theme.muted }]}>Display military 24-hour time instead of AM/PM.</Text>
                      </View>
                      <Switch
                        value={settingsForm.time_format === '24h'}
                        onValueChange={(v) => {
                          setTime24h(v);
                          setSettingsForm((prev) => ({ ...prev, time_format: v ? '24h' : '12h' }));
                        }}
                        trackColor={{ false: '#cbd5e1', true: '#7a0000' }}
                        thumbColor={settingsForm.time_format === '24h' ? '#f59e0b' : '#ffffff'}
                      />
                    </View>

                    <View style={[styles.switchRowCard, { backgroundColor: theme.subBg, borderColor: theme.border }]}>
                      <View style={{ flex: 1, paddingRight: 10 }}>
                        <Text style={{ fontSize: 13, fontWeight: '700', color: theme.text }}>Show Live Seconds</Text>
                        <Text style={[styles.metaText, { color: theme.muted }]}>Include seconds in the real-time status clock.</Text>
                      </View>
                      <Switch
                        value={settingsForm.show_seconds !== false}
                        onValueChange={(v) => setSettingsForm((prev) => ({ ...prev, show_seconds: v }))}
                        trackColor={{ false: '#cbd5e1', true: '#7a0000' }}
                        thumbColor={settingsForm.show_seconds !== false ? '#f59e0b' : '#ffffff'}
                      />
                    </View>

                    <View style={[styles.switchRowCard, { backgroundColor: theme.subBg, borderColor: theme.border }]}>
                      <View style={{ flex: 1, paddingRight: 10 }}>
                        <Text style={{ fontSize: 13, fontWeight: '700', color: theme.text }}>Compact List Density</Text>
                        <Text style={[styles.metaText, { color: theme.muted }]}>Sync table row density preference across devices.</Text>
                      </View>
                      <Switch
                        value={Boolean(settingsForm.compact_table)}
                        onValueChange={(v) => setSettingsForm((prev) => ({ ...prev, compact_table: v }))}
                        trackColor={{ false: '#cbd5e1', true: '#7a0000' }}
                        thumbColor={settingsForm.compact_table ? '#f59e0b' : '#ffffff'}
                      />
                    </View>
                  </View>
                )}

                {/* SECTION 3: INSTITUTION & BRANDING */}
                {settingsSection === 'institution' && (
                  <View>
                    <Text style={[styles.label, { color: theme.text, marginTop: 0 }]}>University / Institution Name</Text>
                    <TextInput
                      editable={isAdmin}
                      style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text, opacity: isAdmin ? 1 : 0.65 }]}
                      value={String(settingsForm.institution_name || '')}
                      onChangeText={(v) => setSettingsForm((prev) => ({ ...prev, institution_name: v }))}
                    />

                    <Text style={[styles.label, { color: theme.text }]}>Office / Section Title</Text>
                    <TextInput
                      editable={isAdmin}
                      style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text, opacity: isAdmin ? 1 : 0.65 }]}
                      value={String(settingsForm.office_name || '')}
                      onChangeText={(v) => setSettingsForm((prev) => ({ ...prev, office_name: v }))}
                    />

                    <Text style={[styles.label, { color: theme.text }]}>Active Fiscal Year</Text>
                    <TextInput
                      editable={isAdmin}
                      style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text, opacity: isAdmin ? 1 : 0.65 }]}
                      value={String(settingsForm.fiscal_year || '')}
                      onChangeText={(v) => setSettingsForm((prev) => ({ ...prev, fiscal_year: v }))}
                    />

                    <Text style={[styles.label, { color: theme.text }]}>Header System Subtitle</Text>
                    <TextInput
                      editable={isAdmin}
                      style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text, opacity: isAdmin ? 1 : 0.65 }]}
                      value={String(settingsForm.system_subtitle || '')}
                      onChangeText={(v) => setSettingsForm((prev) => ({ ...prev, system_subtitle: v }))}
                    />

                    <Text style={[styles.label, { color: theme.text }]}>Locator Section Heading</Text>
                    <TextInput
                      editable={isAdmin}
                      style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text, opacity: isAdmin ? 1 : 0.65 }]}
                      value={String(settingsForm.archive_heading || '')}
                      onChangeText={(v) => setSettingsForm((prev) => ({ ...prev, archive_heading: v }))}
                    />

                    <Text style={[styles.label, { color: theme.text }]}>Locator Section Subtitle</Text>
                    <TextInput
                      editable={isAdmin}
                      multiline
                      style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text, opacity: isAdmin ? 1 : 0.65 }]}
                      value={String(settingsForm.archive_description || '')}
                      onChangeText={(v) => setSettingsForm((prev) => ({ ...prev, archive_description: v }))}
                    />
                  </View>
                )}

                {/* SECTION 4: ARCHIVAL & PR/PO RULES */}
                {settingsSection === 'archival' && (
                  <View>
                    <View style={[styles.switchRowCard, { backgroundColor: theme.subBg, borderColor: theme.border, marginBottom: 8 }]}>
                      <View style={{ flex: 1, paddingRight: 10 }}>
                        <Text style={{ fontSize: 13, fontWeight: '700', color: theme.text }}>Enforce PR &amp; PO Code Prefix</Text>
                        <Text style={[styles.metaText, { color: theme.muted }]}>Require defined prefixes when logging new records.</Text>
                      </View>
                      <Switch
                        disabled={!isAdmin}
                        value={settingsForm.enforce_pr_po_format !== false}
                        onValueChange={(v) => setSettingsForm((prev) => ({ ...prev, enforce_pr_po_format: v }))}
                        trackColor={{ false: '#cbd5e1', true: '#7a0000' }}
                        thumbColor={settingsForm.enforce_pr_po_format !== false ? '#f59e0b' : '#ffffff'}
                      />
                    </View>

                    <View style={styles.twoColRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.label, { color: theme.text }]}>PR Prefix</Text>
                        <TextInput
                          editable={isAdmin}
                          autoCapitalize="characters"
                          style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text, opacity: isAdmin ? 1 : 0.65 }]}
                          value={String(settingsForm.pr_prefix || '')}
                          onChangeText={(v) => setSettingsForm((prev) => ({ ...prev, pr_prefix: v.toUpperCase() }))}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.label, { color: theme.text }]}>PO Prefix</Text>
                        <TextInput
                          editable={isAdmin}
                          autoCapitalize="characters"
                          style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text, opacity: isAdmin ? 1 : 0.65 }]}
                          value={String(settingsForm.po_prefix || '')}
                          onChangeText={(v) => setSettingsForm((prev) => ({ ...prev, po_prefix: v.toUpperCase() }))}
                        />
                      </View>
                    </View>

                    <View style={styles.twoColRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.label, { color: theme.text }]}>Default Capacity</Text>
                        <TextInput
                          editable={isAdmin}
                          keyboardType="numeric"
                          style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text, opacity: isAdmin ? 1 : 0.65 }]}
                          value={String(settingsForm.default_box_capacity ?? 50)}
                          onChangeText={(v) => setSettingsForm((prev) => ({ ...prev, default_box_capacity: v.replace(/\D/g, '') }))}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.label, { color: theme.text }]}>Near-Full %</Text>
                        <TextInput
                          editable={isAdmin}
                          keyboardType="numeric"
                          style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text, opacity: isAdmin ? 1 : 0.65 }]}
                          value={String(settingsForm.box_warning_threshold ?? 80)}
                          onChangeText={(v) => setSettingsForm((prev) => ({ ...prev, box_warning_threshold: v.replace(/\D/g, '') }))}
                        />
                      </View>
                    </View>

                    <Text style={[styles.label, { color: theme.text }]}>Standard Borrow Period (Days)</Text>
                    <TextInput
                      editable={isAdmin}
                      keyboardType="numeric"
                      style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text, opacity: isAdmin ? 1 : 0.65 }]}
                      value={String(settingsForm.default_borrow_days ?? 7)}
                      onChangeText={(v) => setSettingsForm((prev) => ({ ...prev, default_borrow_days: v.replace(/\D/g, '') }))}
                    />
                  </View>
                )}

                {/* SECTION 5: SECURITY POLICIES */}
                {settingsSection === 'security' && (
                  <View style={{ gap: 10 }}>
                    <View style={[styles.switchRowCard, { backgroundColor: theme.subBg, borderColor: theme.border }]}>
                      <View style={{ flex: 1, paddingRight: 10 }}>
                        <Text style={{ fontSize: 13, fontWeight: '700', color: theme.text }}>Allow Self-Registration</Text>
                        <Text style={[styles.metaText, { color: theme.muted }]}>Let Supply Officers &amp; Staff create new role accounts.</Text>
                      </View>
                      <Switch
                        disabled={!isAdmin}
                        value={settingsForm.allow_self_registration !== false}
                        onValueChange={(v) => setSettingsForm((prev) => ({ ...prev, allow_self_registration: v }))}
                        trackColor={{ false: '#cbd5e1', true: '#7a0000' }}
                        thumbColor={settingsForm.allow_self_registration !== false ? '#f59e0b' : '#ffffff'}
                      />
                    </View>

                    <View style={[styles.switchRowCard, { backgroundColor: theme.subBg, borderColor: theme.border }]}>
                      <View style={{ flex: 1, paddingRight: 10 }}>
                        <Text style={{ fontSize: 13, fontWeight: '700', color: theme.text }}>Require Supply Head Approval</Text>
                        <Text style={[styles.metaText, { color: theme.muted }]}>New registrations stay pending until verified by the Supply Head.</Text>
                      </View>
                      <Switch
                        disabled={!isAdmin}
                        value={settingsForm.require_admin_approval !== false}
                        onValueChange={(v) => setSettingsForm((prev) => ({ ...prev, require_admin_approval: v }))}
                        trackColor={{ false: '#cbd5e1', true: '#7a0000' }}
                        thumbColor={settingsForm.require_admin_approval !== false ? '#f59e0b' : '#ffffff'}
                      />
                    </View>
                  </View>
                )}

                {/* SECTION 6: BACKUP & RESTORE (SUPPLY HEAD / ADMIN ONLY) */}
                {settingsSection === 'backup' && isAdmin && (
                  <View style={{ gap: 12 }}>
                    {/* Live Database Snapshot Counts */}
                    <View style={[styles.reqMetaBox, { backgroundColor: theme.subBg, borderWidth: 1, borderColor: theme.border }]}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                        <Text style={{ fontSize: 12.5, fontWeight: '800', color: theme.accentText }}>Live Database Status</Text>
                        <TouchableOpacity onPress={fetchBackupStatus}>
                          <Text style={{ fontSize: 11.5, fontWeight: '700', color: '#0284c7' }}>
                            {backupLoading ? 'Refreshing...' : '↻ Refresh'}
                          </Text>
                        </TouchableOpacity>
                      </View>
                      <Text style={[styles.metaText, { color: theme.muted, marginBottom: 8 }]}>
                        Last Backup:{' '}
                        {backupStatus?.last_backup_at
                          ? `${formatShortDateTime(backupStatus.last_backup_at)}${backupStatus.last_backup_by ? ` by ${backupStatus.last_backup_by}` : ''}`
                          : 'No backup exported yet'}
                      </Text>
                      <View style={styles.backupCountGrid}>
                        {[
                          { label: 'Tables/Racks', val: backupStatus?.counts?.storage_locations ?? locations.length },
                          { label: 'PR/PO Docs', val: backupStatus?.counts?.documents ?? totalDocsCount },
                          { label: 'Movements', val: backupStatus?.counts?.retrieval_logs ?? 0 },
                          { label: 'Requests', val: backupStatus?.counts?.approval_requests ?? requests.length },
                          { label: 'Accounts', val: backupStatus?.counts?.users ?? usersList.length },
                          { label: 'Audit Logs', val: backupStatus?.counts?.audit_logs ?? 0 },
                        ].map((s) => (
                          <View key={s.label} style={[styles.backupStatTile, { backgroundColor: theme.card, borderColor: theme.border }]}>
                            <Text style={{ fontSize: 10, fontWeight: '700', color: theme.muted }}>{s.label}</Text>
                            <Text style={{ fontSize: 16, fontWeight: '900', color: theme.accentText, marginTop: 2 }}>{s.val}</Text>
                          </View>
                        ))}
                      </View>
                    </View>

                    {/* 1. Export Full Backup */}
                    <View style={[styles.backupExportCard, { borderColor: '#6ee7b7' }]}>
                      <Text style={{ fontSize: 13, fontWeight: '800', color: '#065f46' }}>
                        1. Export Full System Backup (.json)
                      </Text>
                      <Text style={{ fontSize: 11.5, color: '#047857', marginTop: 3, lineHeight: 16 }}>
                        Generates a complete JSON snapshot of all Tables, PR/PO records, Movements, Requests, Accounts, Settings, and Audit Logs, then opens your phone&apos;s Share sheet to save it to Google Drive, Files, or Email.
                      </Text>
                      <TouchableOpacity
                        style={[styles.decisionBtn, styles.approveBtn, { marginTop: 10 }]}
                        onPress={handleExportBackup}
                        disabled={backupExporting}
                      >
                        <Text style={styles.decisionBtnText}>
                          {backupExporting ? 'Generating Backup...' : '⬇ Export & Share Backup (.json)'}
                        </Text>
                      </TouchableOpacity>
                      {!!lastExportedJson && (
                        <Text style={{ fontSize: 10.5, color: '#065f46', marginTop: 6, fontWeight: '600' }}>
                          ✓ Latest snapshot ready ({Math.round(lastExportedJson.length / 1024)} KB)
                        </Text>
                      )}
                    </View>

                    {/* 2. Restore from Backup JSON */}
                    <View style={styles.backupRestoreCard}>
                      <Text style={{ fontSize: 13, fontWeight: '800', color: '#7a0000' }}>
                        2. Restore Database from Backup (.json)
                      </Text>
                      <Text style={{ fontSize: 11.5, color: '#78350f', marginTop: 3, lineHeight: 16 }}>
                        Paste the contents of a previously exported ZPPSU DocuTrack .json backup below. Current user passwords and latest Audit Logs are automatically preserved.
                      </Text>
                      <TextInput
                        multiline
                        numberOfLines={4}
                        style={[
                          styles.input,
                          {
                            backgroundColor: theme.inputBg,
                            borderColor: '#f59e0b',
                            color: theme.text,
                            minHeight: 92,
                            textAlignVertical: 'top',
                            marginTop: 8,
                            fontSize: 12,
                          },
                        ]}
                        placeholder='Paste ZPPSU DocuTrack JSON backup here (starts with {"app":"ZPPSU DocuTrack"...)'
                        placeholderTextColor={theme.muted}
                        value={restoreJsonText}
                        onChangeText={setRestoreJsonText}
                      />
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 }}>
                        <Switch
                          value={confirmRestore}
                          onValueChange={setConfirmRestore}
                          trackColor={{ false: '#cbd5e1', true: '#7a0000' }}
                          thumbColor={confirmRestore ? '#f59e0b' : '#ffffff'}
                        />
                        <Text style={{ flex: 1, fontSize: 11.5, color: '#78350f', fontWeight: '600' }}>
                          I confirm restoring tables and PR/PO records from this backup snapshot.
                        </Text>
                      </View>
                      <TouchableOpacity
                        style={[
                          styles.smallMaroonBtn,
                          { marginTop: 10, opacity: !restoreJsonText.trim() || !confirmRestore || backupRestoring ? 0.5 : 1 },
                        ]}
                        disabled={!restoreJsonText.trim() || !confirmRestore || backupRestoring}
                        onPress={handleRestoreBackup}
                      >
                        <Text style={styles.smallMaroonBtnText}>
                          {backupRestoring ? 'Restoring Database...' : '⬆ Restore Backup Now'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                )}
              </View>

              {/* Bottom Save & Reset Footer (Matches Web) */}
              {settingsSection !== 'password' && settingsSection !== 'backup' && (
                <View style={[styles.settingsFooter, { backgroundColor: theme.subBg, borderTopColor: theme.border }]}>
                  <TouchableOpacity
                    style={[
                      styles.cancelBtn,
                      { borderColor: theme.border, opacity: settingsResetting || (!isAdmin && settingsSection !== 'display') ? 0.45 : 1 },
                    ]}
                    disabled={settingsResetting || (!isAdmin && settingsSection !== 'display')}
                    onPress={handleResetSettings}
                  >
                    <Text style={[styles.cancelBtnText, { color: theme.text, fontSize: 12 }]}>
                      {settingsResetting ? 'Resetting...' : 'Reset Defaults'}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.confirmBtn,
                      { opacity: settingsSaving || (!isAdmin && settingsSection !== 'display') ? 0.45 : 1 },
                    ]}
                    disabled={settingsSaving || (!isAdmin && settingsSection !== 'display')}
                    onPress={handleSaveSettings}
                  >
                    <Text style={[styles.confirmBtnText, { fontSize: 12 }]}>
                      {settingsSaving ? 'Saving...' : 'Save Settings'}
                    </Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          </View>
        )}
      </ScrollView>

      {/* ========================================== */}
      {/* MODAL: TABLE / TRAY FILTER PICKER          */}
      {/* ========================================== */}
      <Modal visible={showLocFilterModal} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: theme.card, maxHeight: '80%' }]}>
            <Text style={[styles.modalTitle, { color: theme.accentText }]}>Filter by Table / Tray</Text>
            <Text style={[styles.modalSub, { color: theme.muted }]}>Choose a location to filter PR &amp; PO records.</Text>
            <ScrollView style={{ maxHeight: 340 }}>
              <View style={[styles.pickerBox, { borderColor: theme.border, backgroundColor: theme.inputBg }]}>
                <TouchableOpacity
                  style={[styles.pickerItem, !locationFilterId && styles.pickerItemActive]}
                  onPress={() => {
                    setLocationFilterId('');
                    setShowLocFilterModal(false);
                  }}
                >
                  <Text style={[styles.pickerItemText, { color: !locationFilterId ? '#fde68a' : theme.text }]}>
                    {!locationFilterId ? '✓ ' : ''}All Tables &amp; Trays ({locations.length})
                  </Text>
                </TouchableOpacity>
                {locations.map((loc) => {
                  const picked = String(loc.id) === String(locationFilterId);
                  return (
                    <TouchableOpacity
                      key={loc.id}
                      style={[styles.pickerItem, picked && styles.pickerItemActive]}
                      onPress={() => {
                        setLocationFilterId(String(loc.id));
                        setShowLocFilterModal(false);
                      }}
                    >
                      <Text style={[styles.pickerItemText, { color: picked ? '#fde68a' : theme.text }]}>
                        {picked ? '✓ ' : ''}{loc.location_code} — {loc.zone_label || 'Spot'} ({loc.documents_count || 0})
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </ScrollView>
            <TouchableOpacity style={[styles.confirmBtn, { marginTop: 14, alignItems: 'center' }]} onPress={() => setShowLocFilterModal(false)}>
              <Text style={styles.confirmBtnText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* ========================================== */}
      {/* MODAL: NOTIFICATIONS / ALERTS              */}
      {/* ========================================== */}
      <Modal visible={showNotifModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: theme.card, maxHeight: '80%' }]}>
            <Text style={[styles.modalTitle, { color: theme.accentText }]}>Live Notifications</Text>
            <Text style={[styles.modalSub, { color: theme.muted }]}>Tap any alert to jump straight to that section.</Text>
            <ScrollView style={{ maxHeight: 340 }}>
              {liveNotifications.length === 0 ? (
                <Text style={[styles.metaText, { color: theme.muted, textAlign: 'center', paddingVertical: 20 }]}>
                  All clear! No pending alerts right now.
                </Text>
              ) : (
                liveNotifications.map((n) => (
                  <TouchableOpacity
                    key={n.id}
                    style={[styles.reqMetaBox, { backgroundColor: theme.subBg, marginBottom: 8 }]}
                    onPress={n.onPress}
                  >
                    <Text style={{ fontSize: 10.5, fontWeight: '800', color: theme.accentText }}>{n.tag.toUpperCase()}</Text>
                    <Text style={[styles.metaText, { color: theme.text, marginTop: 2 }]}>{n.title}</Text>
                  </TouchableOpacity>
                ))
              )}
            </ScrollView>
            <TouchableOpacity style={[styles.confirmBtn, { marginTop: 14, alignItems: 'center' }]} onPress={() => setShowNotifModal(false)}>
              <Text style={styles.confirmBtnText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* ========================================== */}
      {/* MODAL: QUICK HELP GUIDE                    */}
      {/* ========================================== */}
      <Modal visible={showHelpModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: theme.card, maxHeight: '84%' }]}>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={[styles.modalTitle, { color: theme.accentText }]}>ZPPSU DocuTrack Guide</Text>
              <Text style={[styles.modalSub, { color: theme.muted }]}>PR &amp; PO Desk &amp; Release Tracking System</Text>

              <View style={[styles.reqMetaBox, { backgroundColor: theme.subBg, marginBottom: 8 }]}>
                <Text style={{ fontSize: 12.5, fontWeight: '800', color: theme.accentText }}>1. Tables, Trays &amp; Open Racks</Text>
                <Text style={[styles.metaText, { color: theme.text, marginTop: 2 }]}>
                  Open the menu (☰) ➔ Tables &amp; Trays to view Supply Section desks, counters, and open file racks.
                </Text>
              </View>
              <View style={[styles.reqMetaBox, { backgroundColor: theme.subBg, marginBottom: 8 }]}>
                <Text style={{ fontSize: 12.5, fontWeight: '800', color: theme.accentText }}>2. Official Releases &amp; Borrows</Text>
                <Text style={[styles.metaText, { color: theme.text, marginTop: 2 }]}>
                  Supply Officers and the Supply Head can directly log Official Releases, returnable Borrows, and Returns. Supply Staff can submit requests for approval.
                </Text>
              </View>
              <View style={[styles.reqMetaBox, { backgroundColor: theme.subBg }]}>
                <Text style={{ fontSize: 12.5, fontWeight: '800', color: theme.accentText }}>3. Relocation Lock &amp; Security</Text>
                <Text style={[styles.metaText, { color: theme.text, marginTop: 2 }]}>
                  Borrowed and Released documents cannot be relocated until returned or re-received. All stakeholders can update their own password anytime under General Settings.
                </Text>
              </View>
            </ScrollView>
            <TouchableOpacity style={[styles.confirmBtn, { marginTop: 14, alignItems: 'center' }]} onPress={() => setShowHelpModal(false)}>
              <Text style={styles.confirmBtnText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* ========================================== */}
      {/* MODAL 1: DOCUMENT DETAILS & HISTORY        */}
      {/* ========================================== */}
      <Modal visible={!!inspectedDoc} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: theme.card, maxHeight: '88%' }]}>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={[styles.modalTitle, { color: theme.accentText }]}>PR: {inspectedDoc?.pr_number}</Text>
              <Text style={[styles.modalSub, { color: theme.muted }]}>
                PO: {inspectedDoc?.po_number} •{' '}
                {inspectedDoc?.physical_status === 'released'
                  ? 'Released'
                  : isDocOnDesk(inspectedDoc?.physical_status)
                  ? 'On Desk'
                  : 'Borrowed'}
              </Text>

              <View style={[styles.coordBox, { backgroundColor: theme.coordBg, borderColor: theme.coordBorder, marginTop: 0, marginBottom: 10 }]}>
                <Text style={[styles.coordLabel, { color: theme.coordLabel }]}>HOLDING LOCATION:</Text>
                <Text style={[styles.coordValue, { color: theme.coordText }]}>
                  {inspectedDoc?.storage_location?.location_code || 'Unassigned'}
                  {inspectedDoc?.storage_location?.zone_label ? ` • ${inspectedDoc.storage_location.zone_label}` : ''}
                  {inspectedDoc?.storage_location?.shelf_no ? ` ➔ ${inspectedDoc.storage_location.shelf_no}` : ''}
                </Text>
              </View>

              {inspectedDoc?.physical_status === 'released' && (
                <View style={[styles.reqMetaBox, { backgroundColor: darkMode ? '#2e1065' : '#f5f3ff', marginBottom: 10, borderWidth: 1, borderColor: '#8b5cf6' }]}>
                  <Text style={{ fontSize: 11, fontWeight: '800', color: darkMode ? '#ddd6fe' : '#6d28d9' }}>
                    OFFICIALLY RELEASED
                  </Text>
                  <Text style={[styles.metaText, { color: theme.text, marginTop: 2 }]}>
                    Received By: {inspectedDoc.released_to || 'Recorded Receiver'}
                    {inspectedDoc.released_office ? ` (${inspectedDoc.released_office})` : ''}
                  </Text>
                  {!!inspectedDoc.released_at && (
                    <Text style={[styles.metaText, { color: theme.muted }]}>
                      Released At: {formatShortDateTime(inspectedDoc.released_at)}
                    </Text>
                  )}
                  {!!inspectedDoc.release_remarks && (
                    <Text style={[styles.metaText, { color: theme.muted }]}>Remarks: {inspectedDoc.release_remarks}</Text>
                  )}
                </View>
              )}

              <View style={[styles.reqMetaBox, { backgroundColor: theme.subBg, marginBottom: 12 }]}>
                <Text style={[styles.metaText, { color: theme.text, fontWeight: '700' }]}>{inspectedDoc?.title_particulars}</Text>
                <Text style={[styles.metaText, { color: theme.muted, marginTop: 4 }]}>Supplier: {inspectedDoc?.supplier_name}</Text>
                <Text style={[styles.metaText, { color: theme.muted }]}>End-User Unit: {inspectedDoc?.end_user_unit}</Text>
                <Text style={[styles.metaText, { color: theme.muted }]}>
                  Quantity: {inspectedDoc?.quantity || 1}
                  {inspectedDoc?.total_amount !== null && inspectedDoc?.total_amount !== undefined && inspectedDoc?.total_amount !== ''
                    ? ` • Total: ₱${Number(inspectedDoc.total_amount).toLocaleString('en-PH', { minimumFractionDigits: 2 })}`
                    : ''}
                </Text>
                <Text style={[styles.metaText, { color: theme.muted }]}>Date Completed: {inspectedDoc?.date_completed}</Text>
                {!!inspectedDoc?.encoder?.name && (
                  <Text style={[styles.metaText, { color: theme.muted }]}>Recorded By: {inspectedDoc.encoder.name}</Text>
                )}
              </View>

              <Text style={[styles.label, { color: theme.text, marginTop: 0 }]}>Movement &amp; Release History</Text>
              {detailsLoading ? (
                <ActivityIndicator color="#7a0000" style={{ marginVertical: 12 }} />
              ) : !inspectedDoc?.retrieval_logs || inspectedDoc.retrieval_logs.length === 0 ? (
                <Text style={[styles.metaText, { color: theme.muted, marginBottom: 10 }]}>
                  No borrow, release, or movement history yet.
                </Text>
              ) : (
                inspectedDoc.retrieval_logs.map((log) => (
                  <View key={log.id} style={[styles.reqMetaBox, { backgroundColor: theme.subBg, marginBottom: 8 }]}>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: theme.accentText }}>
                      {log.action === 'released'
                        ? 'Officially Released'
                        : log.action === 'checked_out'
                        ? 'Borrowed (Checked Out)'
                        : log.action === 'relocated'
                        ? 'Relocated'
                        : 'Returned / Re-Received'}
                    </Text>
                    <Text style={[styles.metaText, { color: theme.text }]}>
                      {log.action === 'released' ? 'Received By:' : 'By:'} {log.borrower_name}
                    </Text>
                    {!!log.purpose && <Text style={[styles.metaText, { color: theme.muted }]}>{log.purpose}</Text>}
                    <Text style={[styles.metaText, { color: theme.muted, fontSize: 11 }]}>
                      {formatShortDateTime(log.logged_at)}
                    </Text>
                  </View>
                ))
              )}

              {canManageRecords && inspectedDoc && (
                <TouchableOpacity
                  style={[styles.smallGoldBtn, { marginTop: 8 }]}
                  onPress={() => {
                    const target = inspectedDoc;
                    setInspectedDoc(null);
                    openEditDocumentModal(target);
                  }}
                >
                  <Text style={styles.smallGoldBtnText}>Edit PR / PO Record</Text>
                </TouchableOpacity>
              )}

              {isStaff && inspectedDoc && (
                <View style={{ gap: 8, marginTop: 8 }}>
                  {isDocOnDesk(inspectedDoc.physical_status) && !hasPendingCheckoutForDoc(inspectedDoc.id) && (
                    <TouchableOpacity
                      style={styles.smallGoldBtn}
                      onPress={() => {
                        const target = inspectedDoc;
                        setInspectedDoc(null);
                        openCheckoutRequestModal(target);
                      }}
                    >
                      <Text style={styles.smallGoldBtnText}>Request Check-Out / Release</Text>
                    </TouchableOpacity>
                  )}
                  {isDocOnDesk(inspectedDoc.physical_status) ? (
                    <TouchableOpacity
                      style={[styles.cancelBtn, { borderColor: theme.border, alignItems: 'center' }]}
                      onPress={() => {
                        const target = inspectedDoc;
                        setInspectedDoc(null);
                        openRelocationModal(target);
                      }}
                    >
                      <Text style={[styles.cancelBtnText, { color: theme.accentText }]}>Request Relocation</Text>
                    </TouchableOpacity>
                  ) : (
                    <View style={[styles.reqMetaBox, { backgroundColor: theme.subBg, alignItems: 'center' }]}>
                      <Text style={[styles.metaText, { color: theme.muted, fontWeight: '600' }]}>
                        Cannot relocate while {inspectedDoc.physical_status === 'released' ? 'Released' : 'Borrowed'}.
                      </Text>
                    </View>
                  )}
                </View>
              )}
            </ScrollView>

            <TouchableOpacity style={[styles.confirmBtn, { marginTop: 14, alignItems: 'center' }]} onPress={() => setInspectedDoc(null)}>
              <Text style={styles.confirmBtnText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* ========================================== */}
      {/* MODAL 2: LOCATION CONTENTS MANIFEST        */}
      {/* ========================================== */}
      <Modal visible={!!inspectedLocation} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: theme.card, maxHeight: '85%' }]}>
            <Text style={[styles.modalTitle, { color: theme.accentText }]}>
              {inspectedLocation?.location_code} — {inspectedLocation?.zone_label || 'Table / Spot'}
            </Text>
            <Text style={[styles.modalSub, { color: theme.muted }]}>
              {inspectedLocation?.shelf_no || 'Main Surface'} • {(inspectedLocation?.documents || []).length} / {inspectedLocation?.max_capacity || 50} docs
            </Text>
            <ScrollView style={{ maxHeight: 340 }}>
              {(!inspectedLocation?.documents || inspectedLocation.documents.length === 0) ? (
                <Text style={[styles.metaText, { color: theme.muted, textAlign: 'center', marginVertical: 20 }]}>
                  No documents currently assigned to this location.
                </Text>
              ) : (
                inspectedLocation.documents.map((doc) => (
                  <TouchableOpacity
                    key={doc.id}
                    style={[styles.reqMetaBox, { backgroundColor: theme.subBg, marginBottom: 8 }]}
                    onPress={() => {
                      setInspectedLocation(null);
                      handleInspectDocument(doc.id);
                    }}
                  >
                    <Text style={{ fontSize: 13, fontWeight: '700', color: theme.accentText }}>
                      PR: {doc.pr_number} • PO: {doc.po_number}
                    </Text>
                    <Text style={[styles.metaText, { color: theme.text }]}>{doc.title_particulars}</Text>
                    <Text style={[styles.metaText, { color: theme.muted }]}>
                      {doc.end_user_unit} • {isDocOnDesk(doc.physical_status) ? 'On Desk' : doc.physical_status === 'released' ? 'Released' : 'Borrowed'}
                    </Text>
                  </TouchableOpacity>
                ))
              )}
            </ScrollView>
            <View style={styles.modalActions}>
              {canManageRecords && inspectedLocation && (
                <TouchableOpacity
                  style={[styles.smallGoldBtn, { flex: 1 }]}
                  onPress={() => {
                    const locId = inspectedLocation.id;
                    setInspectedLocation(null);
                    openAddDocumentModal(locId);
                  }}
                >
                  <Text style={styles.smallGoldBtnText}>+ Record PR / PO Here</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity style={[styles.confirmBtn, { alignItems: 'center' }]} onPress={() => setInspectedLocation(null)}>
                <Text style={styles.confirmBtnText}>Close</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ========================================== */}
      {/* MODAL 3: DIRECT RELEASE/BORROW (OFFICER+)  */}
      {/* ========================================== */}
      <Modal visible={!!selectedDoc && canManageRecords} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: theme.card }]}>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Text style={[styles.modalTitle, { color: theme.accentText }]}>
                {isDocOnDesk(selectedDoc?.physical_status)
                  ? (actionType === 'released' ? 'Official Document Release' : 'Borrow Document (Returnable)')
                  : 'Return / Re-Receive Document'}
              </Text>
              <Text style={[styles.modalSub, { color: theme.muted }]}>
                PR: {selectedDoc?.pr_number} | PO: {selectedDoc?.po_number}
              </Text>

              {isDocOnDesk(selectedDoc?.physical_status) && (
                <View style={styles.modeRow}>
                  <TouchableOpacity
                    style={[styles.modeBtn, actionType === 'released' && styles.modeBtnReleaseActive]}
                    onPress={() => setActionType('released')}
                  >
                    <Text style={[styles.modeBtnText, actionType === 'released' && styles.modeBtnTextActive]}>
                      Official Release
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.modeBtn, actionType === 'checked_out' && styles.modeBtnBorrowActive]}
                    onPress={() => setActionType('checked_out')}
                  >
                    <Text style={[styles.modeBtnText, actionType === 'checked_out' && styles.modeBtnTextActive]}>
                      Borrow (Returnable)
                    </Text>
                  </TouchableOpacity>
                </View>
              )}

              <Text style={[styles.label, { color: theme.text }]}>
                {isDocOnDesk(selectedDoc?.physical_status) && actionType === 'released'
                  ? 'Receiver Name *'
                  : 'Borrower / Staff Name *'}
              </Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                placeholder={actionType === 'released' ? 'e.g., Ms. Reyes / End-User' : 'e.g., COA Auditor / Supply Staff'}
                placeholderTextColor={theme.muted}
                value={borrowerName}
                onChangeText={setBorrowerName}
              />

              {isDocOnDesk(selectedDoc?.physical_status) && actionType === 'released' && (
                <>
                  <Text style={[styles.label, { color: theme.text }]}>Receiving Office *</Text>
                  <TextInput
                    style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                    placeholder="e.g., Accounting Office, Budget Office, BAC"
                    placeholderTextColor={theme.muted}
                    value={releasedOffice}
                    onChangeText={setReleasedOffice}
                  />
                  <View style={styles.officeChipWrap}>
                    {COMMON_RELEASE_OFFICES.map((office) => (
                      <TouchableOpacity
                        key={office}
                        style={[styles.officeChip, { backgroundColor: theme.subBg, borderColor: theme.border }]}
                        onPress={() => setReleasedOffice(office)}
                      >
                        <Text style={[styles.officeChipText, { color: theme.text }]}>{office}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </>
              )}

              <Text style={[styles.label, { color: theme.text }]}>Purpose / Remarks</Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                placeholder={actionType === 'released' ? 'e.g., Forwarded for voucher processing' : 'e.g., Audit verification'}
                placeholderTextColor={theme.muted}
                value={purpose}
                onChangeText={setPurpose}
              />

              <View style={styles.modalActions}>
                <TouchableOpacity style={[styles.cancelBtn, { borderColor: theme.border }]} onPress={() => setSelectedDoc(null)}>
                  <Text style={[styles.cancelBtnText, { color: theme.text }]}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.confirmBtn} onPress={handleLogAction} disabled={submitting}>
                  <Text style={styles.confirmBtnText}>{submitting ? 'Saving...' : 'Confirm'}</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ========================================== */}
      {/* MODAL 4: STAFF REQUEST CHECK-OUT / RELEASE */}
      {/* ========================================== */}
      <Modal visible={!!checkoutRequestDoc} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: theme.card }]}>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Text style={[styles.modalTitle, { color: theme.accentText }]}>
                {reqFlowType === 'release' ? 'Request Official Release' : 'Request Document Check-Out'}
              </Text>
              <Text style={[styles.modalSub, { color: theme.muted }]}>
                PR: {checkoutRequestDoc?.pr_number} • PO: {checkoutRequestDoc?.po_number}
              </Text>

              <View style={styles.modeRow}>
                <TouchableOpacity
                  style={[styles.modeBtn, reqFlowType === 'checkout' && styles.modeBtnBorrowActive]}
                  onPress={() => setReqFlowType('checkout')}
                >
                  <Text style={[styles.modeBtnText, reqFlowType === 'checkout' && styles.modeBtnTextActive]}>
                    Borrow (Returnable)
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.modeBtn, reqFlowType === 'release' && styles.modeBtnReleaseActive]}
                  onPress={() => setReqFlowType('release')}
                >
                  <Text style={[styles.modeBtnText, reqFlowType === 'release' && styles.modeBtnTextActive]}>
                    Official Release
                  </Text>
                </TouchableOpacity>
              </View>

              <Text style={[styles.label, { color: theme.text }]}>
                {reqFlowType === 'release' ? 'Receiver Name *' : 'Borrower Name *'}
              </Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                placeholder="e.g., Juan Dela Cruz"
                placeholderTextColor={theme.muted}
                value={reqBorrowerName}
                onChangeText={setReqBorrowerName}
              />

              {reqFlowType === 'release' && (
                <>
                  <Text style={[styles.label, { color: theme.text }]}>Receiving Office *</Text>
                  <TextInput
                    style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                    placeholder="e.g., Accounting Office"
                    placeholderTextColor={theme.muted}
                    value={reqReleasedOffice}
                    onChangeText={setReqReleasedOffice}
                  />
                  <View style={styles.officeChipWrap}>
                    {COMMON_RELEASE_OFFICES.map((office) => (
                      <TouchableOpacity
                        key={office}
                        style={[styles.officeChip, { backgroundColor: theme.subBg, borderColor: theme.border }]}
                        onPress={() => setReqReleasedOffice(office)}
                      >
                        <Text style={[styles.officeChipText, { color: theme.text }]}>{office}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </>
              )}

              <Text style={[styles.label, { color: theme.text }]}>Purpose / Reason *</Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                placeholder={reqFlowType === 'release' ? 'e.g., Forwarded for voucher processing' : 'e.g., End-user verification'}
                placeholderTextColor={theme.muted}
                value={reqPurpose}
                onChangeText={setReqPurpose}
              />

              <View style={styles.modalActions}>
                <TouchableOpacity style={[styles.cancelBtn, { borderColor: theme.border }]} onPress={() => setCheckoutRequestDoc(null)}>
                  <Text style={[styles.cancelBtnText, { color: theme.text }]}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.confirmBtn} onPress={handleSubmitCheckoutRequest} disabled={submitting}>
                  <Text style={styles.confirmBtnText}>{submitting ? 'Sending...' : 'Submit Request'}</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ========================================== */}
      {/* MODAL 5: STAFF REQUEST RELOCATION          */}
      {/* ========================================== */}
      <Modal visible={showRelocModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: theme.card, maxHeight: '88%' }]}>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Text style={[styles.modalTitle, { color: theme.accentText }]}>Submit Relocation Request</Text>
              <Text style={[styles.modalSub, { color: theme.muted }]}>
                Request to move an active PR/PO document to another Supply Table, Tray, or Open Rack.
              </Text>

              <Text style={[styles.label, { color: theme.text }]}>Select On-Desk Document *</Text>
              <Text style={[styles.metaText, { color: theme.muted, marginBottom: 6 }]}>
                Tap an active PR/PO below. Borrowed and Released documents cannot be relocated.
              </Text>
              <View style={[styles.pickerBox, { borderColor: theme.border, backgroundColor: theme.inputBg }]}>
                {relocDocsLoading && relocDocs.length === 0 ? (
                  <ActivityIndicator color="#7a0000" style={{ paddingVertical: 16 }} />
                ) : relocDocs.length === 0 ? (
                  <Text style={[styles.metaText, { color: theme.muted, padding: 12, textAlign: 'center' }]}>
                    No active On-Desk documents available to relocate.
                  </Text>
                ) : (
                  relocDocs.map((d) => {
                    const picked = String(d.id) === String(relocDocId);
                    return (
                      <TouchableOpacity
                        key={d.id}
                        activeOpacity={0.75}
                        style={[styles.pickerItem, picked && styles.pickerItemActive]}
                        onPress={() => {
                          setRelocDocId(String(d.id));
                          if (String(d.storage_location_id) === String(relocTargetLocId)) {
                            const otherLoc = locations.find((l) => Number(l.id) !== Number(d.storage_location_id));
                            if (otherLoc) setRelocTargetLocId(String(otherLoc.id));
                          }
                        }}
                      >
                        <Text style={[styles.pickerItemText, { color: picked ? '#fde68a' : theme.text }]}>
                          {picked ? '✓ ' : ''}PR {d.pr_number} / PO {d.po_number} ({d.storage_location?.location_code || 'Unassigned'})
                        </Text>
                        {!!d.title_particulars && (
                          <Text numberOfLines={1} style={{ fontSize: 11, color: picked ? '#fef3c7' : theme.muted, marginTop: 2 }}>
                            {d.title_particulars}
                          </Text>
                        )}
                      </TouchableOpacity>
                    );
                  })
                )}
              </View>

              <Text style={[styles.label, { color: theme.text }]}>Target Table / Desk / Rack *</Text>
              <View style={[styles.pickerBox, { borderColor: theme.border, backgroundColor: theme.inputBg }]}>
                {locations.map((l) => {
                  const picked = String(l.id) === String(relocTargetLocId);
                  return (
                    <TouchableOpacity
                      key={l.id}
                      activeOpacity={0.75}
                      style={[styles.pickerItem, picked && styles.pickerItemActive]}
                      onPress={() => setRelocTargetLocId(String(l.id))}
                    >
                      <Text style={[styles.pickerItemText, { color: picked ? '#fde68a' : theme.text }]}>
                        {picked ? '✓ ' : ''}{l.location_code} — {l.zone_label || 'Spot'} ({l.documents_count || 0}/{l.max_capacity || 50})
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={[styles.label, { color: theme.text }]}>Reason for Relocation *</Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                placeholder="e.g., Moving PR/PO from Receiving Table to Supply Officer Desk"
                placeholderTextColor={theme.muted}
                value={relocPurpose}
                onChangeText={setRelocPurpose}
              />

              <View style={styles.modalActions}>
                <TouchableOpacity style={[styles.cancelBtn, { borderColor: theme.border }]} onPress={() => setShowRelocModal(false)}>
                  <Text style={[styles.cancelBtnText, { color: theme.text }]}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.confirmBtn, relocDocs.length === 0 && { opacity: 0.5 }]}
                  onPress={handleSubmitRelocationRequest}
                  disabled={submitting || relocDocs.length === 0}
                >
                  <Text style={styles.confirmBtnText}>{submitting ? 'Sending...' : 'Queue Request'}</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ========================================== */}
      {/* MODAL 6: STAFF REQUEST NEW TABLE / RACK    */}
      {/* ========================================== */}
      <Modal visible={showNewLocReqModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: theme.card, maxHeight: '88%' }]}>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Text style={[styles.modalTitle, { color: theme.accentText }]}>Request New Table / Rack</Text>
              <Text style={[styles.modalSub, { color: theme.muted }]}>
                Your request will be reviewed by the Supply Officer or Supply Head.
              </Text>

              <View style={styles.modeRow}>
                <TouchableOpacity
                  style={[styles.modeBtn, newLocType === 'desk_tray' && styles.modeBtnBorrowActive]}
                  onPress={() => {
                    setNewLocType('desk_tray');
                    setNewLocCode(getNextSuggestedCode('TBL-'));
                  }}
                >
                  <Text style={[styles.modeBtnText, newLocType === 'desk_tray' && styles.modeBtnTextActive]}>
                    Table / Desk Tray
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.modeBtn, newLocType === 'file_rack' && styles.modeBtnReleaseActive]}
                  onPress={() => {
                    setNewLocType('file_rack');
                    setNewLocCode(getNextSuggestedCode('RCK-'));
                  }}
                >
                  <Text style={[styles.modeBtnText, newLocType === 'file_rack' && styles.modeBtnTextActive]}>
                    Open File Rack
                  </Text>
                </TouchableOpacity>
              </View>

              <Text style={[styles.label, { color: theme.text }]}>Short Code *</Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                placeholder={newLocType === 'desk_tray' ? 'e.g., TBL-04' : 'e.g., RCK-02'}
                placeholderTextColor={theme.muted}
                autoCapitalize="characters"
                value={newLocCode}
                onChangeText={setNewLocCode}
              />

              <Text style={[styles.label, { color: theme.text }]}>Table / Desk / Rack Name *</Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                placeholder="e.g., Receiving Counter / BAC Verification Desk"
                placeholderTextColor={theme.muted}
                value={newLocZone}
                onChangeText={setNewLocZone}
              />

              <Text style={[styles.label, { color: theme.text }]}>Tray / Tier Label (Optional)</Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                placeholder="e.g., Incoming PR/PO, Top Tier"
                placeholderTextColor={theme.muted}
                value={newLocTray}
                onChangeText={setNewLocTray}
              />

              <Text style={[styles.label, { color: theme.text }]}>Max Docs Capacity</Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                keyboardType="numeric"
                value={newLocCap}
                onChangeText={setNewLocCap}
              />

              <Text style={[styles.label, { color: theme.text }]}>Justification / Reason *</Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                placeholder="e.g., Additional desk tray for Q4 deliveries"
                placeholderTextColor={theme.muted}
                value={newLocPurpose}
                onChangeText={setNewLocPurpose}
              />

              <View style={styles.modalActions}>
                <TouchableOpacity style={[styles.cancelBtn, { borderColor: theme.border }]} onPress={() => setShowNewLocReqModal(false)}>
                  <Text style={[styles.cancelBtnText, { color: theme.text }]}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.confirmBtn} onPress={handleSubmitNewLocationRequest} disabled={submitting}>
                  <Text style={styles.confirmBtnText}>{submitting ? 'Sending...' : 'Submit Request'}</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ========================================== */}
      {/* MODAL 7: APPROVE / REJECT (OFFICER / HEAD) */}
      {/* ========================================== */}
      <Modal visible={!!reviewTarget && canManageRecords} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: theme.card }]}>
            <Text style={[styles.modalTitle, { color: reviewTarget?.mode === 'approve' ? '#047857' : '#b91c1c' }]}>
              {reviewTarget?.mode === 'approve' ? 'Approve Staff Request' : 'Reject Staff Request'}
            </Text>
            <Text style={[styles.modalSub, { color: theme.muted }]}>
              Requested by {reviewTarget?.req?.requester?.name || 'Supply Staff'}
            </Text>

            <Text style={[styles.label, { color: theme.text }]}>
              Review Notes {reviewTarget?.mode === 'reject' ? '*' : '(Optional)'}
            </Text>
            <TextInput
              style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
              placeholder={reviewTarget?.mode === 'approve' ? 'e.g., Approved for release' : 'e.g., Document still needed for inspection'}
              placeholderTextColor={theme.muted}
              value={reviewNotes}
              onChangeText={setReviewNotes}
            />

            <View style={styles.modalActions}>
              <TouchableOpacity style={[styles.cancelBtn, { borderColor: theme.border }]} onPress={() => setReviewTarget(null)}>
                <Text style={[styles.cancelBtnText, { color: theme.text }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.confirmBtn, reviewTarget?.mode === 'approve' ? { backgroundColor: '#059669' } : { backgroundColor: '#dc2626' }]}
                onPress={handleReviewDecision}
                disabled={submitting}
              >
                <Text style={[styles.confirmBtnText, { color: '#ffffff' }]}>
                  {submitting ? 'Processing...' : reviewTarget?.mode === 'approve' ? 'Confirm Approve' : 'Confirm Reject'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ========================================== */}
      {/* MODAL 8: UPDATE MY PASSWORD (ALL ROLES)    */}
      {/* ========================================== */}
      <Modal visible={showPasswordModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: theme.card }]}>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Text style={[styles.modalTitle, { color: theme.accentText }]}>Update My Password</Text>
              <Text style={[styles.modalSub, { color: theme.muted }]}>
                {user?.name} • {user?.email}
              </Text>

              {!!passwordErrorMsg && (
                <View style={styles.errorBanner}>
                  <Text style={styles.errorBannerText}>{passwordErrorMsg}</Text>
                </View>
              )}

              <Text style={[styles.label, { color: theme.text }]}>Current Password *</Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                placeholder="Enter current password"
                placeholderTextColor={theme.muted}
                secureTextEntry
                value={currentPassword}
                onChangeText={setCurrentPassword}
              />

              <Text style={[styles.label, { color: theme.text }]}>New Password * (min. 6 characters)</Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                placeholder="Enter new password"
                placeholderTextColor={theme.muted}
                secureTextEntry
                value={newPassword}
                onChangeText={setNewPassword}
              />

              <Text style={[styles.label, { color: theme.text }]}>Confirm New Password *</Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                placeholder="Re-enter new password"
                placeholderTextColor={theme.muted}
                secureTextEntry
                value={confirmPassword}
                onChangeText={setConfirmPassword}
              />

              <View style={styles.modalActions}>
                <TouchableOpacity style={[styles.cancelBtn, { borderColor: theme.border }]} onPress={() => setShowPasswordModal(false)}>
                  <Text style={[styles.cancelBtnText, { color: theme.text }]}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.confirmBtn} onPress={() => handleUpdatePassword(true)} disabled={submitting}>
                  <Text style={styles.confirmBtnText}>{submitting ? 'Updating...' : 'Update Password'}</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ========================================== */}
      {/* MODAL 9: RECORD / EDIT PR & PO (OFFICER+)  */}
      {/* ========================================== */}
      <Modal visible={showDocModal && canManageRecords} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: theme.card, maxHeight: '90%' }]}>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Text style={[styles.modalTitle, { color: theme.accentText }]}>
                {editingDoc ? `Edit PR ${editingDoc.pr_number}` : 'Record PR & PO Document'}
              </Text>
              <Text style={[styles.modalSub, { color: theme.muted }]}>
                {editingDoc ? `PO: ${editingDoc.po_number}` : 'Log a new PR / PO and assign its current Table, Tray, or Open Rack.'}
              </Text>

              <Text style={[styles.label, { color: theme.text }]}>PR Number *</Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                placeholder="e.g., PR-2026-08-0142"
                placeholderTextColor={theme.muted}
                autoCapitalize="characters"
                value={docForm.pr_number}
                onChangeText={(val) => setDocForm((prev) => ({ ...prev, pr_number: val }))}
              />

              <Text style={[styles.label, { color: theme.text }]}>PO Number *</Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                placeholder="e.g., PO-2026-08-0098"
                placeholderTextColor={theme.muted}
                autoCapitalize="characters"
                value={docForm.po_number}
                onChangeText={(val) => setDocForm((prev) => ({ ...prev, po_number: val }))}
              />

              <Text style={[styles.label, { color: theme.text }]}>Particulars / Title *</Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                placeholder="e.g., Procurement of Office Bond Paper"
                placeholderTextColor={theme.muted}
                value={docForm.title_particulars}
                onChangeText={(val) => setDocForm((prev) => ({ ...prev, title_particulars: val }))}
              />

              <Text style={[styles.label, { color: theme.text }]}>Supplier Name *</Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                placeholder="e.g., Zamboanga Office Depot"
                placeholderTextColor={theme.muted}
                value={docForm.supplier_name}
                onChangeText={(val) => setDocForm((prev) => ({ ...prev, supplier_name: val }))}
              />

              <Text style={[styles.label, { color: theme.text }]}>End-User Unit *</Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                placeholder="e.g., CICS Department / Registrar Office"
                placeholderTextColor={theme.muted}
                value={docForm.end_user_unit}
                onChangeText={(val) => setDocForm((prev) => ({ ...prev, end_user_unit: val }))}
              />

              <View style={styles.twoColRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.label, { color: theme.text }]}>Quantity *</Text>
                  <TextInput
                    style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                    keyboardType="numeric"
                    placeholder="1"
                    placeholderTextColor={theme.muted}
                    value={docForm.quantity}
                    onChangeText={(val) => updateDocPricing(val, docForm.unit_price)}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.label, { color: theme.text }]}>Unit Price (PHP)</Text>
                  <TextInput
                    style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                    keyboardType="decimal-pad"
                    placeholder="e.g., 250.00"
                    placeholderTextColor={theme.muted}
                    value={docForm.unit_price}
                    onChangeText={(val) => updateDocPricing(docForm.quantity, val)}
                  />
                </View>
              </View>

              <View style={styles.totalAmountBox}>
                <Text style={styles.totalAmountLabel}>Total Amount (Auto-Calculated):</Text>
                <Text style={styles.totalAmountVal}>
                  {docForm.total_amount !== '' && !Number.isNaN(Number(docForm.total_amount))
                    ? `₱${Number(docForm.total_amount).toLocaleString('en-PH', { minimumFractionDigits: 2 })}`
                    : '₱0.00'}
                </Text>
              </View>

              <Text style={[styles.label, { color: theme.text }]}>Date Completed * (YYYY-MM-DD)</Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={theme.muted}
                value={docForm.date_completed}
                onChangeText={(val) => setDocForm((prev) => ({ ...prev, date_completed: val }))}
              />

              <Text style={[styles.label, { color: theme.text }]}>
                Table / Desk / Rack Spot *
                {editingDoc && !isDocOnDesk(editingDoc.physical_status)
                  ? ` (Locked while ${editingDoc.physical_status === 'released' ? 'Released' : 'Borrowed'})`
                  : ''}
              </Text>
              {editingDoc && !isDocOnDesk(editingDoc.physical_status) ? (
                <View style={[styles.reqMetaBox, { backgroundColor: theme.subBg, borderWidth: 1, borderColor: '#f59e0b' }]}>
                  <Text style={[styles.metaText, { color: theme.text, fontWeight: '700' }]}>
                    {editingDoc.storage_location?.location_code || 'Assigned Spot'}
                    {editingDoc.storage_location?.zone_label ? ` — ${editingDoc.storage_location.zone_label}` : ''}
                  </Text>
                  <Text style={[styles.metaText, { color: theme.muted, marginTop: 2 }]}>
                    Cannot relocate while {editingDoc.physical_status === 'released' ? 'Released' : 'Borrowed'}. Return or re-receive it first.
                  </Text>
                </View>
              ) : (
                <View style={[styles.pickerBox, { borderColor: theme.border, backgroundColor: theme.inputBg }]}>
                  {locations.map((loc) => {
                    const picked = String(loc.id) === String(docForm.storage_location_id);
                    return (
                      <TouchableOpacity
                        key={loc.id}
                        activeOpacity={0.75}
                        style={[styles.pickerItem, picked && styles.pickerItemActive]}
                        onPress={() => setDocForm((prev) => ({ ...prev, storage_location_id: String(loc.id) }))}
                      >
                        <Text style={[styles.pickerItemText, { color: picked ? '#fde68a' : theme.text }]}>
                          {picked ? '✓ ' : ''}{loc.location_code} — {loc.zone_label || 'Spot'} ({loc.documents_count || 0}/{loc.max_capacity || 50})
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}

              <View style={styles.modalActions}>
                <TouchableOpacity
                  style={[styles.cancelBtn, { borderColor: theme.border }]}
                  onPress={() => {
                    setShowDocModal(false);
                    setEditingDoc(null);
                  }}
                >
                  <Text style={[styles.cancelBtnText, { color: theme.text }]}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.confirmBtn} onPress={handleSaveDocument} disabled={submitting}>
                  <Text style={styles.confirmBtnText}>
                    {submitting ? 'Saving...' : editingDoc ? 'Update Record' : 'Save Record'}
                  </Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ========================================== */}
      {/* MODAL 10: ADD / EDIT LOCATION (OFFICER+)   */}
      {/* ========================================== */}
      <Modal visible={showLocModal && canManageRecords} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: theme.card, maxHeight: '88%' }]}>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Text style={[styles.modalTitle, { color: theme.accentText }]}>
                {editingLoc ? `Edit Location (${editingLoc.location_code})` : 'Add Holding Location'}
              </Text>
              <Text style={[styles.modalSub, { color: theme.muted }]}>
                Create or update a Supply Section Table / Desk Tray or Open File Rack.
              </Text>

              <View style={styles.modeRow}>
                <TouchableOpacity
                  style={[styles.modeBtn, locForm.location_type === 'desk_tray' && styles.modeBtnBorrowActive]}
                  onPress={() =>
                    setLocForm((prev) => ({
                      ...prev,
                      location_type: 'desk_tray',
                      location_code: editingLoc ? prev.location_code : getNextSuggestedCode('TBL-'),
                    }))
                  }
                >
                  <Text style={[styles.modeBtnText, locForm.location_type === 'desk_tray' && styles.modeBtnTextActive]}>
                    Table / Desk Tray
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.modeBtn, locForm.location_type === 'file_rack' && styles.modeBtnReleaseActive]}
                  onPress={() =>
                    setLocForm((prev) => ({
                      ...prev,
                      location_type: 'file_rack',
                      location_code: editingLoc ? prev.location_code : getNextSuggestedCode('RCK-'),
                    }))
                  }
                >
                  <Text style={[styles.modeBtnText, locForm.location_type === 'file_rack' && styles.modeBtnTextActive]}>
                    Open File Rack
                  </Text>
                </TouchableOpacity>
              </View>

              <Text style={[styles.label, { color: theme.text }]}>Short Code *</Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                placeholder={locForm.location_type === 'file_rack' ? 'e.g., RCK-01' : 'e.g., TBL-04'}
                placeholderTextColor={theme.muted}
                autoCapitalize="characters"
                value={locForm.location_code}
                onChangeText={(val) => setLocForm((prev) => ({ ...prev, location_code: val.toUpperCase() }))}
              />

              <Text style={[styles.label, { color: theme.text }]}>
                {locForm.location_type === 'file_rack' ? 'Rack / Organizer Name *' : 'Table / Desk Name *'}
              </Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                placeholder={locForm.location_type === 'file_rack' ? 'e.g., Active FY 2026 Rack' : 'e.g., Receiving Table / Supply Officer Desk'}
                placeholderTextColor={theme.muted}
                value={locForm.zone_label}
                onChangeText={(val) => setLocForm((prev) => ({ ...prev, zone_label: val }))}
              />

              <Text style={[styles.label, { color: theme.text }]}>
                {locForm.location_type === 'file_rack' ? 'Tier / Section (Optional)' : 'Tray / Stack Label (Optional)'}
              </Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                placeholder={locForm.location_type === 'file_rack' ? 'e.g., Top Tier, Binder A' : 'e.g., Incoming PR/PO, For Release'}
                placeholderTextColor={theme.muted}
                value={locForm.shelf_no}
                onChangeText={(val) => setLocForm((prev) => ({ ...prev, shelf_no: val }))}
              />

              <Text style={[styles.label, { color: theme.text }]}>Description (Optional)</Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                placeholder="e.g., Active PR/POs awaiting release"
                placeholderTextColor={theme.muted}
                value={locForm.description}
                onChangeText={(val) => setLocForm((prev) => ({ ...prev, description: val }))}
              />

              <Text style={[styles.label, { color: theme.text }]}>Max Docs Capacity *</Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                keyboardType="numeric"
                placeholder="50"
                placeholderTextColor={theme.muted}
                value={locForm.max_capacity}
                onChangeText={(val) => setLocForm((prev) => ({ ...prev, max_capacity: val.replace(/\D/g, '').slice(0, 4) }))}
              />

              <View style={styles.modalActions}>
                <TouchableOpacity
                  style={[styles.cancelBtn, { borderColor: theme.border }]}
                  onPress={() => {
                    setShowLocModal(false);
                    setEditingLoc(null);
                  }}
                >
                  <Text style={[styles.cancelBtnText, { color: theme.text }]}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.confirmBtn} onPress={handleSaveLocation} disabled={submitting}>
                  <Text style={styles.confirmBtnText}>
                    {submitting ? 'Saving...' : editingLoc ? 'Update Location' : 'Add Location'}
                  </Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
