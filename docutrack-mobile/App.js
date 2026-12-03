import React, { useState, useEffect, useMemo } from 'react';
import {
  StyleSheet, Text, View, TextInput, TouchableOpacity,
  FlatList, Modal, ActivityIndicator, Alert, SafeAreaView,
  StatusBar, Image, NativeModules, ScrollView, RefreshControl,
  KeyboardAvoidingView, Platform
} from 'react-native';
import axios from 'axios';

// Auto-detect PC LAN IP from Expo Go's Metro host URL, with current PC Wi-Fi IPv4 fallback
const detectExpoHostIp = () => {
  try {
    const scriptURL = NativeModules?.SourceCode?.scriptURL;
    if (scriptURL) {
      const match = String(scriptURL).match(/^https?:\/\/([^:/]+)/i);
      const host = match?.[1];
      if (host && host !== 'localhost' && host !== '127.0.0.1' && /^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
        return host;
      }
    }
  } catch {
    // Fallback below
  }
  return '192.168.68.108'; // Default PC Wi-Fi IPv4 (change if needed)
};

const buildApiBase = (rawHost) => {
  const cleaned = String(rawHost || '').trim().replace(/\/+$/, '');
  if (!cleaned) return `http://${DEFAULT_LAN_IP}:8000/api`;
  if (/^https?:\/\//i.test(cleaned)) {
    return cleaned.endsWith('/api') ? cleaned : `${cleaned}/api`;
  }
  return `http://${cleaned}:8000/api`;
};

const DEFAULT_LAN_IP = detectExpoHostIp();

const COMMON_RELEASE_OFFICES = [
  'Accounting Office',
  'Budget Office',
  'BAC / Procurement',
  'End-User Unit',
  'COA / Audit',
  'Cashier / Finance',
];

const formatRoleShort = (role) => {
  if (role === 'admin') return 'Supply Head';
  if (role === 'supply_officer') return 'Supply Officer';
  return 'Supply Staff';
};

const formatRoleLabel = (role) => {
  if (role === 'admin') return 'Supply Head (System Admin)';
  if (role === 'supply_officer') return 'Supply Officer';
  return 'Supply Staff';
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

export default function App() {
  const [token, setToken] = useState(null);
  const [user, setUser] = useState(null);
  const [darkMode, setDarkMode] = useState(false);
  const [currentTime, setCurrentTime] = useState(() => new Date());
  const [serverHost, setServerHost] = useState(DEFAULT_LAN_IP);
  const [editingServer, setEditingServer] = useState(false);
  const apiBase = buildApiBase(serverHost);

  // Role Flags (Exact match with Web App & Backend API)
  const isAdmin = user?.role === 'admin';
  const isOfficer = user?.role === 'supply_officer';
  const isStaff = user?.role === 'supply_staff';
  const canManageRecords = isAdmin || isOfficer;

  // Navigation Tab: 'locator' | 'locations' | 'requests'
  const [activeTab, setActiveTab] = useState('locator');

  // Login State
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  // Locator & Search State
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(false);

  // Locations (Tables, Desks & Open Racks)
  const [locations, setLocations] = useState([]);
  const [locationsLoading, setLocationsLoading] = useState(false);
  const [inspectedLocation, setInspectedLocation] = useState(null);

  // Approval Requests ('My Requests' for Staff, 'Approvals' for Head/Officer)
  const [requests, setRequests] = useState([]);
  const [requestsLoading, setRequestsLoading] = useState(false);
  const [reqStatusFilter, setReqStatusFilter] = useState('');

  // Document Details Modal (Read-only info + role-appropriate actions)
  const [inspectedDoc, setInspectedDoc] = useState(null);
  const [detailsLoading, setDetailsLoading] = useState(false);

  // Direct Borrow / Release / Return Modal (Supply Head & Supply Officer ONLY)
  const [selectedDoc, setSelectedDoc] = useState(null);
  const [actionType, setActionType] = useState('released');
  const [borrowerName, setBorrowerName] = useState('');
  const [releasedOffice, setReleasedOffice] = useState('');
  const [purpose, setPurpose] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Staff Request Check-Out / Official Release Modal (Supply Staff)
  const [checkoutRequestDoc, setCheckoutRequestDoc] = useState(null);
  const [reqFlowType, setReqFlowType] = useState('checkout'); // 'checkout' | 'release'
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

  // Staff New Table / Rack Location Request Modal
  const [showNewLocReqModal, setShowNewLocReqModal] = useState(false);
  const [newLocType, setNewLocType] = useState('desk_tray');
  const [newLocCode, setNewLocCode] = useState('');
  const [newLocZone, setNewLocZone] = useState('');
  const [newLocTray, setNewLocTray] = useState('');
  const [newLocCap, setNewLocCap] = useState('50');
  const [newLocPurpose, setNewLocPurpose] = useState('');

  // Officer / Head Review Decision Modal (Approve / Reject)
  const [reviewTarget, setReviewTarget] = useState(null); // { req, mode: 'approve' | 'reject' }
  const [reviewNotes, setReviewNotes] = useState('');

  // Self-Service Password Update Modal (All Stakeholder Roles)
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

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

  const api = useMemo(
    () =>
      axios.create({
        baseURL: apiBase,
        timeout: 10000,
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
    second: '2-digit',
    hour12: true,
  });

  const formattedClockDate = currentTime.toLocaleDateString('en-PH', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  const theme = darkMode
    ? {
        bg: '#121010',
        card: '#1c1919',
        inputBg: '#151212',
        subBg: '#252020',
        border: '#44403c',
        text: '#f5f5f4',
        muted: '#a8a29e',
        accentText: '#fbbf24',
        pillBg: '#292524',
        coordBg: '#1f2937',
        coordBorder: '#0284c7',
      }
    : {
        bg: '#fafaf9',
        card: '#ffffff',
        inputBg: '#ffffff',
        subBg: '#f5f5f4',
        border: '#e7e5e4',
        text: '#0f172a',
        muted: '#64748b',
        accentText: '#7a0000',
        pillBg: '#e7e5e4',
        coordBg: '#f0f9ff',
        coordBorder: '#7dd3fc',
      };

  useEffect(() => {
    if (token) {
      fetchDocuments();
      fetchLocations();
      fetchRequests();
    }
  }, [token]);

  useEffect(() => {
    if (token) {
      fetchDocuments();
    }
  }, [statusFilter]);

  const fetchDocuments = async (queryText = search) => {
    setLoading(true);
    try {
      const res = await api.get('/documents', {
        params: { search: queryText, physical_status: statusFilter },
      });
      setDocuments(res.data.data || []);
    } catch (err) {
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
    } catch {
      // Non-blocking
    } finally {
      setRequestsLoading(false);
    }
  };

  const handleInspectDocument = async (docId) => {
    setDetailsLoading(true);
    const localDoc = documents.find((d) => d.id === docId) || null;
    setInspectedDoc(localDoc);
    try {
      const res = await api.get(`/documents/${docId}`);
      setInspectedDoc(res.data);
    } catch {
      // Keep local snapshot if fetch fails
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

  const hasPendingCheckoutForDoc = (docId) =>
    requests.some(
      (r) =>
        r.status === 'pending' &&
        (r.type === 'checkout' || r.type === 'release') &&
        Number(r.document_id) === Number(docId)
    );

  const pendingRequestsCount = requests.filter((r) => r.status === 'pending').length;

  const filteredRequests = reqStatusFilter
    ? requests.filter((r) => r.status === reqStatusFilter)
    : requests;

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
        { timeout: 7000 }
      );
      setToken(res.data.token);
      setUser(res.data.user);
      setActiveTab('locator');
    } catch (err) {
      if (err.response?.data?.message) {
        Alert.alert('Sign In Blocked', err.response.data.message);
      } else {
        Alert.alert(
          'Connection Error',
          `Could not reach ${apiBase}.\n\nMake sure:\n1. Phone & PC are on the same Wi-Fi.\n2. Laravel is running with:\n   php artisan serve --host=0.0.0.0 --port=8000\n3. Windows Firewall allows port 8000.\n\nDetails: ${err.message}`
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
    setLocations([]);
    setRequests([]);
    setInspectedDoc(null);
    setInspectedLocation(null);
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
      fetchDocuments();
      fetchLocations();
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

    const localEligible = documents.filter((d) => isDocOnDesk(d.physical_status));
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

    // Fetch fresh unfiltered list so active On-Desk documents always appear even if Locator was filtered
    setRelocDocsLoading(true);
    try {
      const [docsRes, locsRes] = await Promise.all([
        api.get('/documents'),
        api.get('/locations'),
      ]);
      const allDocs = Array.isArray(docsRes.data?.data) ? docsRes.data.data : [];
      const freshEligible = allDocs.filter((d) => isDocOnDesk(d.physical_status));
      const freshLocs = Array.isArray(locsRes.data) ? locsRes.data : locsRes.data?.data || [];
      freshLocs.sort((a, b) =>
        String(a.location_code || '').localeCompare(String(b.location_code || ''), undefined, {
          numeric: true,
          sensitivity: 'base',
        })
      );
      if (freshLocs.length > 0) {
        setLocations(freshLocs);
      }

      const mergedDocs = doc
        ? [doc, ...freshEligible.filter((d) => Number(d.id) !== Number(doc.id))]
        : freshEligible;
      setRelocDocs(mergedDocs);

      if (!initialChosen && mergedDocs.length > 0) {
        const pickedDoc = mergedDocs[0];
        setRelocDocId(String(pickedDoc.id));
        const nextLoc =
          freshLocs.find((l) => Number(l.id) !== Number(pickedDoc.storage_location_id)) ||
          freshLocs[0];
        if (nextLoc) {
          setRelocTargetLocId(String(nextLoc.id));
        }
      } else if (!fallbackLoc && freshLocs.length > 0) {
        const nextLoc =
          freshLocs.find((l) => !initialChosen || Number(l.id) !== Number(initialChosen.storage_location_id)) ||
          freshLocs[0];
        if (nextLoc) {
          setRelocTargetLocId(String(nextLoc.id));
        }
      }
    } catch {
      // Keep local snapshot if refresh fails
    } finally {
      setRelocDocsLoading(false);
    }
  };

  const handleSubmitRelocationRequest = async () => {
    if (!relocDocId || !relocTargetLocId) {
      Alert.alert('Required', 'Please select both a document and a target Table / Desk / Rack.');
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

  // Staff Request: New Table / Desk / Rack Location
  const openNewLocationRequestModal = () => {
    setNewLocType('desk_tray');
    setNewLocCode('');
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
    setShowPasswordModal(true);
  };

  const handleUpdatePassword = async () => {
    if (!currentPassword) {
      Alert.alert('Required', 'Please enter your current password.');
      return;
    }
    if (!newPassword || newPassword.length < 6) {
      Alert.alert('Invalid Password', 'New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      Alert.alert('Mismatch', 'New password and confirmation do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.put('/account/password', {
        current_password: currentPassword,
        new_password: newPassword,
        new_password_confirmation: confirmPassword,
      });
      setShowPasswordModal(false);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      Alert.alert(
        'Password Changed Successfully',
        'Your password has been changed successfully.'
      );
    } catch (err) {
      Alert.alert('Update Failed', err.response?.data?.message || 'Could not update your password.');
    } finally {
      setSubmitting(false);
    }
  };

  // Helper: Suggest next location code (e.g., TBL-04 or RCK-02)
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
    if (!canManageRecords) {
      Alert.alert('Access Denied', 'Only Supply Head and Supply Officer can add or edit locations.');
      return;
    }
    const cleanCode = locForm.location_code.trim().toUpperCase().replace(/\s+/g, '-');
    if (!cleanCode || !/^[A-Z0-9_-]+$/.test(cleanCode)) {
      Alert.alert('Invalid Code', 'Location Code is required (letters, numbers, dashes only, e.g., TBL-04 or RCK-01).');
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
      fetchLocations();
      fetchDocuments();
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
    if (!canManageRecords) {
      Alert.alert('Access Denied', 'Only Supply Head and Supply Officer can record or edit PR/PO documents.');
      return;
    }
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
      fetchDocuments();
      fetchLocations();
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
      fetchRequests();
      fetchDocuments();
      fetchLocations();
      Alert.alert('Done', wasApprove ? 'Request approved and executed.' : 'Request rejected.');
    } catch (err) {
      Alert.alert('Error', err.response?.data?.message || 'Could not process review decision.');
    } finally {
      setSubmitting(false);
    }
  };

  // ==========================================
  // LOGIN VIEW
  // ==========================================
  if (!token) {
    return (
      <SafeAreaView style={[styles.loginContainer, darkMode && { backgroundColor: '#120404' }]}>
        <StatusBar barStyle="light-content" />
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={{ flex: 1, justifyContent: 'center' }}
        >
          <View style={[styles.loginCard, { backgroundColor: theme.card }]}>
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
              <Text style={[styles.label, { color: theme.text }]}>Email Address</Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                keyboardType="email-address"
              />

              <Text style={[styles.label, { color: theme.text }]}>Password</Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                value={password}
                onChangeText={setPassword}
                secureTextEntry
              />

              <TouchableOpacity style={styles.primaryBtn} onPress={handleLogin} disabled={authLoading}>
                {authLoading ? (
                  <ActivityIndicator color="#fde68a" />
                ) : (
                  <Text style={styles.primaryBtnText}>Sign In to ZPPSU Locator</Text>
                )}
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setEditingServer((prev) => !prev)}>
                <Text style={styles.serverHint}>
                  API Server: {apiBase} {editingServer ? '(Hide)' : '(Tap to change IP)'}
                </Text>
              </TouchableOpacity>
              {editingServer && (
                <TextInput
                  style={[styles.input, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text, marginTop: 8 }]}
                  value={serverHost}
                  onChangeText={setServerHost}
                  placeholder="PC Wi-Fi IPv4 (e.g., 192.168.68.108)"
                  placeholderTextColor={theme.muted}
                  autoCapitalize="none"
                  keyboardType="numbers-and-punctuation"
                />
              )}
            </View>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  // ==========================================
  // AUTHENTICATED PORTAL VIEW
  // ==========================================
  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
      <StatusBar barStyle="light-content" />

      {/* Top Bar */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Image
            source={require('./assets/zppsu-logo.png')}
            style={styles.headerLogo}
            resizeMode="contain"
          />
          <View style={{ flexShrink: 1 }}>
            <Text style={styles.headerUniv}>ZPPSU SUPPLY SECTION</Text>
            <Text style={styles.headerTitle}>DocuTrack Locator</Text>
            <Text style={styles.headerSubtitle} numberOfLines={1}>
              {user?.name}
            </Text>
          </View>
        </View>
        <View style={styles.headerRight}>
          <TouchableOpacity style={styles.themeBtn} onPress={openPasswordModal}>
            <Text style={styles.themeBtnText}>🔑</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.themeBtn} onPress={() => setDarkMode((prev) => !prev)}>
            <Text style={styles.themeBtnText}>{darkMode ? '☀' : '☾'}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
            <Text style={styles.logoutText}>Logout</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Real-Time Clock & Role Access Strip */}
      <View style={[styles.subClockStrip, { backgroundColor: darkMode ? '#260303' : '#4a0404' }]}>
        <Text style={styles.subClockText}>
          {isStaff
            ? `SEARCH & REQUEST MODE  •  ${formattedClockTime}`
            : `LIVE: ${formattedClockDate}  •  ${formattedClockTime}`}
        </Text>
      </View>

      {/* Primary Navigation Tabs (Matches Web Role Access) */}
      <View style={[styles.navTabs, { backgroundColor: theme.card, borderColor: theme.border }]}>
        <TouchableOpacity
          style={[styles.navTabBtn, activeTab === 'locator' && styles.navTabActive]}
          onPress={() => setActiveTab('locator')}
        >
          <Text style={[styles.navTabText, { color: theme.muted }, activeTab === 'locator' && styles.navTabTextActive]}>
            PR &amp; PO Locator
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.navTabBtn, activeTab === 'locations' && styles.navTabActive]}
          onPress={() => {
            setActiveTab('locations');
            fetchLocations();
          }}
        >
          <Text style={[styles.navTabText, { color: theme.muted }, activeTab === 'locations' && styles.navTabTextActive]}>
            Tables ({locations.length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.navTabBtn, activeTab === 'requests' && styles.navTabActive]}
          onPress={() => {
            setActiveTab('requests');
            fetchRequests();
          }}
        >
          <View style={styles.navTabInner}>
            <Text style={[styles.navTabText, { color: theme.muted }, activeTab === 'requests' && styles.navTabTextActive]}>
              {isStaff ? 'My Requests' : isOfficer ? 'Approvals' : 'Requests'}
            </Text>
            {pendingRequestsCount > 0 && (
              <View style={styles.navBadge}>
                <Text style={styles.navBadgeText}>{pendingRequestsCount}</Text>
              </View>
            )}
          </View>
        </TouchableOpacity>
      </View>

      {/* ========================================== */}
      {/* TAB 1: PR & PO LOCATOR                     */}
      {/* ========================================== */}
      {activeTab === 'locator' && (
        <>
          <View style={[styles.searchSection, { backgroundColor: theme.card, borderColor: theme.border }]}>
            {canManageRecords && (
              <View style={styles.managerActionRow}>
                <TouchableOpacity
                  style={[styles.smallGoldBtn, { flex: 1 }]}
                  onPress={() => openAddDocumentModal()}
                >
                  <Text style={styles.smallGoldBtnText}>+ Record PR / PO</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.smallMaroonBtn, { flex: 1 }]}
                  onPress={() => openAddLocationModal('desk_tray')}
                >
                  <Text style={styles.smallMaroonBtnText}>+ Add Location</Text>
                </TouchableOpacity>
              </View>
            )}
            <View style={styles.searchRow}>
              <TextInput
                style={[styles.searchInput, { backgroundColor: theme.inputBg, borderColor: theme.border, color: theme.text }]}
                placeholder="Search PR No., PO No., Supplier, Unit..."
                placeholderTextColor={theme.muted}
                value={search}
                onChangeText={setSearch}
                onSubmitEditing={() => fetchDocuments(search)}
              />
              <TouchableOpacity style={styles.searchBtn} onPress={() => fetchDocuments(search)}>
                <Text style={styles.searchBtnText}>Find</Text>
              </TouchableOpacity>
            </View>

            {/* Filter Pills */}
            <View style={styles.filterRow}>
              {[
                { label: 'All', val: '' },
                { label: 'On Desk', val: 'on_desk' },
                { label: 'Borrowed', val: 'checked_out' },
                { label: 'Released', val: 'released' },
              ].map((tab) => (
                <TouchableOpacity
                  key={tab.label}
                  style={[
                    styles.filterPill,
                    { backgroundColor: theme.pillBg },
                    statusFilter === tab.val && styles.filterPillActive,
                  ]}
                  onPress={() => setStatusFilter(tab.val)}
                >
                  <Text
                    style={[
                      styles.filterText,
                      { color: theme.muted },
                      statusFilter === tab.val && styles.filterTextActive,
                    ]}
                  >
                    {tab.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          {loading && documents.length === 0 ? (
            <ActivityIndicator size="large" color={darkMode ? '#f59e0b' : '#7a0000'} style={{ marginTop: 40 }} />
          ) : (
            <FlatList
              data={documents}
              keyExtractor={(item) => String(item.id)}
              contentContainerStyle={{ padding: 14, paddingBottom: 28 }}
              refreshControl={
                <RefreshControl
                  refreshing={loading}
                  onRefresh={() => {
                    fetchDocuments();
                    fetchRequests();
                  }}
                  tintColor="#7a0000"
                />
              }
              ListEmptyComponent={
                <Text style={[styles.emptyText, { color: theme.muted }]}>No matching PR/PO records found.</Text>
              }
              renderItem={({ item }) => {
                const available = isDocOnDesk(item.physical_status);
                const pendingReq = hasPendingCheckoutForDoc(item.id);
                return (
                  <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
                    <View style={styles.cardHeader}>
                      <View style={{ flexShrink: 1, paddingRight: 8 }}>
                        <Text style={[styles.prText, { color: theme.accentText }]}>PR: {item.pr_number}</Text>
                        <Text style={[styles.poText, { color: theme.muted }]}>PO: {item.po_number}</Text>
                      </View>
                      <View
                        style={[
                          styles.statusBadge,
                          available
                            ? styles.badgeGreen
                            : item.physical_status === 'released'
                            ? styles.badgeViolet
                            : styles.badgeAmber,
                        ]}
                      >
                        <Text
                          style={[
                            styles.statusBadgeText,
                            item.physical_status === 'released' && { color: '#5b21b6' },
                          ]}
                        >
                          {available
                            ? 'ON DESK'
                            : item.physical_status === 'released'
                            ? 'RELEASED'
                            : 'BORROWED'}
                        </Text>
                      </View>
                    </View>

                    <Text style={[styles.titleText, { color: theme.text }]}>{item.title_particulars}</Text>
                    <Text style={[styles.metaText, { color: theme.muted }]}>Supplier: {item.supplier_name}</Text>
                    <Text style={[styles.metaText, { color: theme.muted }]}>
                      End-User: {item.end_user_unit} • Completed: {item.date_completed}
                    </Text>
                    {item.created_at && (
                      <Text style={[styles.metaText, { color: theme.accentText, fontWeight: '600', marginTop: 2 }]}>
                        Recorded: {formatShortDateTime(item.created_at)}
                      </Text>
                    )}

                    {/* Current Table / Desk Spot Banner */}
                    <TouchableOpacity
                      activeOpacity={0.8}
                      onPress={() => item.storage_location_id && handleInspectLocation(item.storage_location_id)}
                      style={[
                        styles.coordBox,
                        { backgroundColor: theme.coordBg, borderColor: theme.coordBorder },
                      ]}
                    >
                      <Text style={[styles.coordLabel, { color: darkMode ? '#38bdf8' : '#0369a1' }]}>
                        CURRENT TABLE / DESK SPOT:
                      </Text>
                      <Text style={[styles.coordValue, { color: darkMode ? '#e0f2fe' : '#0c4a6e' }]}>
                        {item.storage_location?.location_code || 'Unassigned'}
                        {item.storage_location?.zone_label ? `  •  ${item.storage_location.zone_label}` : ''}
                        {item.storage_location?.shelf_no ? `  ➔  ${item.storage_location.shelf_no}` : ''}
                      </Text>
                    </TouchableOpacity>

                    {/* Role-Aware Action Row (Exact Match with Web) */}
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
                          <Text
                            style={[
                              styles.actionBtnText,
                              !available && { color: '#ffffff' },
                            ]}
                          >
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
              }}
            />
          )}
        </>
      )}

      {/* ========================================== */}
      {/* TAB 2: TABLES, DESKS & OPEN RACKS          */}
      {/* ========================================== */}
      {activeTab === 'locations' && (
        <FlatList
          data={locations}
          keyExtractor={(loc) => String(loc.id)}
          contentContainerStyle={{ padding: 14, paddingBottom: 28 }}
          refreshControl={
            <RefreshControl refreshing={locationsLoading} onRefresh={fetchLocations} tintColor="#7a0000" />
          }
          ListHeaderComponent={
            <View style={{ marginBottom: 12 }}>
              <View style={[styles.infoBanner, { backgroundColor: theme.card, borderColor: theme.border }]}>
                <Text style={[styles.infoBannerTitle, { color: theme.accentText }]}>
                  Supply Section Tables, Trays &amp; Open Racks
                </Text>
                <Text style={[styles.infoBannerSub, { color: theme.muted }]}>
                  {isStaff
                    ? 'Tap any table or rack to view its active PR/PO documents, or submit a New Table / Rack request for approval.'
                    : 'Tap any table or rack to inspect its documents, or add a new Supply Table / Open Rack.'}
                </Text>
                {canManageRecords ? (
                  <View style={styles.staffReqActions}>
                    <TouchableOpacity
                      style={[styles.smallGoldBtn, { flex: 1 }]}
                      onPress={() => openAddLocationModal('desk_tray')}
                    >
                      <Text style={styles.smallGoldBtnText}>+ Add Table / Tray</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.smallMaroonBtn, { flex: 1 }]}
                      onPress={() => openAddLocationModal('file_rack')}
                    >
                      <Text style={styles.smallMaroonBtnText}>+ Add Open Rack</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <TouchableOpacity style={[styles.smallGoldBtn, { marginTop: 10 }]} onPress={openNewLocationRequestModal}>
                    <Text style={styles.smallGoldBtnText}>+ Request New Table / Rack</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          }
          ListEmptyComponent={
            <Text style={[styles.emptyText, { color: theme.muted }]}>No tables, trays, or open racks configured yet.</Text>
          }
          renderItem={({ item: loc }) => {
            const used = loc.documents_count || 0;
            const max = loc.max_capacity || 50;
            const pct = Math.min(100, Math.round((used / max) * 100));
            const isRack = loc.location_type === 'file_rack';
            return (
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => handleInspectLocation(loc.id)}
                style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border, borderLeftColor: isRack ? '#0d9488' : '#0284c7' }]}
              >
                <View style={styles.cardHeader}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <View style={[styles.locCodeChip, { backgroundColor: isRack ? '#0d9488' : '#0284c7' }]}>
                      <Text style={styles.locCodeChipText}>{loc.location_code}</Text>
                    </View>
                    <Text style={[styles.metaText, { color: theme.muted, fontWeight: '700' }]}>
                      {isRack ? 'Open Rack' : 'Table / Desk Tray'}
                    </Text>
                  </View>
                  <Text style={[styles.metaText, { color: theme.accentText, fontWeight: '700' }]}>
                    {used} / {max} docs
                  </Text>
                </View>

                <Text style={[styles.titleText, { color: theme.text }]}>
                  {loc.zone_label || loc.location_code}
                </Text>
                {!!loc.shelf_no && (
                  <Text style={[styles.metaText, { color: theme.muted }]}>
                    Tray / Spot: {loc.shelf_no}
                  </Text>
                )}
                {!!loc.description && (
                  <Text style={[styles.metaText, { color: theme.muted, marginTop: 2 }]}>{loc.description}</Text>
                )}

                <View style={[styles.progressTrack, { backgroundColor: theme.pillBg }]}>
                  <View
                    style={[
                      styles.progressFill,
                      {
                        width: `${pct}%`,
                        backgroundColor: pct >= 90 ? '#dc2626' : isRack ? '#0d9488' : '#0284c7',
                      },
                    ]}
                  />
                </View>

                {canManageRecords && (
                  <View style={styles.staffReqActions}>
                    <TouchableOpacity
                      style={[styles.detailsBtn, { flex: 1, backgroundColor: theme.subBg, borderColor: theme.border, paddingVertical: 7 }]}
                      onPress={() => openEditLocationModal(loc)}
                    >
                      <Text style={[styles.detailsBtnText, { color: theme.text, fontSize: 12 }]}>Edit Location</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.smallGoldBtn, { flex: 1, paddingVertical: 7 }]}
                      onPress={() => openAddDocumentModal(loc.id)}
                    >
                      <Text style={styles.smallGoldBtnText}>+ Add PR / PO</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </TouchableOpacity>
            );
          }}
        />
      )}

      {/* ========================================== */}
      {/* TAB 3: MY REQUESTS (STAFF) / APPROVALS     */}
      {/* ========================================== */}
      {activeTab === 'requests' && (
        <FlatList
          data={filteredRequests}
          keyExtractor={(req) => String(req.id)}
          contentContainerStyle={{ padding: 14, paddingBottom: 28 }}
          refreshControl={
            <RefreshControl refreshing={requestsLoading} onRefresh={fetchRequests} tintColor="#7a0000" />
          }
          ListHeaderComponent={
            <View style={{ marginBottom: 12, gap: 10 }}>
              <View style={[styles.infoBanner, { backgroundColor: theme.card, borderColor: theme.border }]}>
                <Text style={[styles.infoBannerTitle, { color: theme.accentText }]}>
                  {isStaff ? 'My Submitted Requests' : 'Pending & Reviewed Staff Approvals'}
                </Text>
                <Text style={[styles.infoBannerSub, { color: theme.muted }]}>
                  {isStaff
                    ? 'Track approval status for your Borrow, Official Release, Relocation, and New Table requests.'
                    : 'Review, approve, or reject requests submitted by Supply Staff.'}
                </Text>

                {isStaff && (
                  <View style={styles.staffReqActions}>
                    <TouchableOpacity
                      style={[styles.smallGoldBtn, { flex: 1 }]}
                      onPress={() => openRelocationModal()}
                    >
                      <Text style={styles.smallGoldBtnText}>+ Request Relocation</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.smallMaroonBtn, { flex: 1 }]}
                      onPress={openNewLocationRequestModal}
                    >
                      <Text style={styles.smallMaroonBtnText}>+ Request Table</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>

              <View style={styles.filterRow}>
                {[
                  { label: `All (${requests.length})`, val: '' },
                  { label: `Pending (${pendingRequestsCount})`, val: 'pending' },
                  { label: 'Approved', val: 'approved' },
                  { label: 'Rejected', val: 'rejected' },
                ].map((f) => (
                  <TouchableOpacity
                    key={f.label}
                    style={[
                      styles.filterPill,
                      { backgroundColor: theme.pillBg },
                      reqStatusFilter === f.val && styles.filterPillActive,
                    ]}
                    onPress={() => setReqStatusFilter(f.val)}
                  >
                    <Text
                      style={[
                        styles.filterText,
                        { color: theme.muted },
                        reqStatusFilter === f.val && styles.filterTextActive,
                      ]}
                    >
                      {f.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          }
          ListEmptyComponent={
            <Text style={[styles.emptyText, { color: theme.muted }]}>
              {isStaff
                ? 'You have not submitted any requests yet. Open PR & PO Locator to request use/release or relocation.'
                : 'No requests match the selected filter.'}
            </Text>
          }
          renderItem={({ item: req }) => {
            const typeLabel =
              req.type === 'checkout'
                ? 'Check-Out'
                : req.type === 'release'
                ? 'Official Release'
                : req.type === 'relocation'
                ? 'Relocation'
                : 'New Location';
            const statusBg =
              req.status === 'approved'
                ? styles.badgeGreen
                : req.status === 'rejected'
                ? styles.badgeRed
                : styles.badgeAmber;

            return (
              <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
                <View style={styles.cardHeader}>
                  <View style={styles.reqTypePill}>
                    <Text style={styles.reqTypeText}>{typeLabel}</Text>
                  </View>
                  <View style={[styles.statusBadge, statusBg]}>
                    <Text style={styles.statusBadgeText}>{String(req.status || 'pending').toUpperCase()}</Text>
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

                {/* ONLY Supply Head & Supply Officer see Approve / Reject buttons */}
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
          }}
        />
      )}

      {/* ========================================== */}
      {/* MODAL 1: DOCUMENT DETAILS & HISTORY        */}
      {/* ========================================== */}
      <Modal visible={!!inspectedDoc} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: theme.card, maxHeight: '88%' }]}>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={[styles.modalTitle, { color: theme.accentText }]}>
                PR: {inspectedDoc?.pr_number}
              </Text>
              <Text style={[styles.modalSub, { color: theme.muted }]}>
                PO: {inspectedDoc?.po_number} • {inspectedDoc?.physical_status === 'released' ? 'Released' : isDocOnDesk(inspectedDoc?.physical_status) ? 'On Desk' : 'Borrowed'}
              </Text>

              <View style={[styles.coordBox, { backgroundColor: theme.coordBg, borderColor: theme.coordBorder, marginTop: 0, marginBottom: 10 }]}>
                <Text style={[styles.coordLabel, { color: darkMode ? '#38bdf8' : '#0369a1' }]}>HOLDING LOCATION:</Text>
                <Text style={[styles.coordValue, { color: darkMode ? '#e0f2fe' : '#0c4a6e' }]}>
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
                    <Text style={[styles.metaText, { color: theme.muted }]}>
                      Remarks: {inspectedDoc.release_remarks}
                    </Text>
                  )}
                </View>
              )}

              <View style={[styles.reqMetaBox, { backgroundColor: theme.subBg, marginBottom: 12 }]}>
                <Text style={[styles.metaText, { color: theme.text, fontWeight: '700' }]}>
                  {inspectedDoc?.title_particulars}
                </Text>
                <Text style={[styles.metaText, { color: theme.muted, marginTop: 4 }]}>
                  Supplier: {inspectedDoc?.supplier_name}
                </Text>
                <Text style={[styles.metaText, { color: theme.muted }]}>
                  End-User Unit: {inspectedDoc?.end_user_unit}
                </Text>
                <Text style={[styles.metaText, { color: theme.muted }]}>
                  Quantity: {inspectedDoc?.quantity || 1}
                  {inspectedDoc?.total_amount !== null && inspectedDoc?.total_amount !== undefined && inspectedDoc?.total_amount !== ''
                    ? ` • Total: ₱${Number(inspectedDoc.total_amount).toLocaleString('en-PH', { minimumFractionDigits: 2 })}`
                    : ''}
                </Text>
                <Text style={[styles.metaText, { color: theme.muted }]}>
                  Date Completed: {inspectedDoc?.date_completed}
                </Text>
                {!!inspectedDoc?.encoder?.name && (
                  <Text style={[styles.metaText, { color: theme.muted }]}>
                    Recorded By: {inspectedDoc.encoder.name}
                  </Text>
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

              {/* Manager Edit Shortcut inside Details */}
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

              {/* Role-Aware Staff Request Shortcuts inside Details */}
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
                  style={[styles.smallGoldBtn, { flex: 1, justifyContent: 'center' }]}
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
            <ScrollView showsVerticalScrollIndicator={false}>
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
            <ScrollView showsVerticalScrollIndicator={false}>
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
                          <Text
                            numberOfLines={1}
                            style={{ fontSize: 11, color: picked ? '#fef3c7' : theme.muted, marginTop: 2 }}
                          >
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
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={[styles.modalTitle, { color: theme.accentText }]}>Request New Table / Rack</Text>
              <Text style={[styles.modalSub, { color: theme.muted }]}>
                Your request will be reviewed by the Supply Officer or Supply Head.
              </Text>

              <View style={styles.modeRow}>
                <TouchableOpacity
                  style={[styles.modeBtn, newLocType === 'desk_tray' && styles.modeBtnBorrowActive]}
                  onPress={() => setNewLocType('desk_tray')}
                >
                  <Text style={[styles.modeBtnText, newLocType === 'desk_tray' && styles.modeBtnTextActive]}>
                    Table / Desk Tray
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.modeBtn, newLocType === 'file_rack' && styles.modeBtnReleaseActive]}
                  onPress={() => setNewLocType('file_rack')}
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
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={[styles.modalTitle, { color: theme.accentText }]}>Update My Password</Text>
              <Text style={[styles.modalSub, { color: theme.muted }]}>
                {user?.name} • {user?.email}
              </Text>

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
                <TouchableOpacity style={styles.confirmBtn} onPress={handleUpdatePassword} disabled={submitting}>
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
            <ScrollView showsVerticalScrollIndicator={false}>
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

const styles = StyleSheet.create({
  themeBtn: { backgroundColor: '#3b0202', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6, borderWidth: 1, borderColor: '#f59e0b' },
  themeBtnText: { color: '#fcd34d', fontSize: 12, fontWeight: 'bold' },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  subClockStrip: { paddingVertical: 5, paddingHorizontal: 14, borderBottomWidth: 1, borderBottomColor: '#f59e0b' },
  subClockText: { color: '#fde68a', fontSize: 11, fontWeight: 'bold', textAlign: 'center', letterSpacing: 0.4 },
  loginContainer: { flex: 1, backgroundColor: '#3b0202', justifyContent: 'center', padding: 20 },
  loginCard: { backgroundColor: '#fff', borderRadius: 16, overflow: 'hidden', borderWidth: 2, borderColor: '#f59e0b' },
  loginBanner: { backgroundColor: '#5c0606', paddingVertical: 22, paddingHorizontal: 16, alignItems: 'center', borderBottomWidth: 3, borderBottomColor: '#f59e0b' },
  loginLogo: { width: 84, height: 84, marginBottom: 10 },
  univTitle: { fontSize: 10, fontWeight: 'bold', color: '#fcd34d', textAlign: 'center', letterSpacing: 0.6 },
  brandTitle: { fontSize: 21, fontWeight: 'bold', color: '#ffffff', marginTop: 2 },
  brandSub: { fontSize: 12, color: '#fde68a', marginTop: 4 },
  loginForm: { padding: 22 },
  label: { fontSize: 13, fontWeight: '600', color: '#334155', marginBottom: 6, marginTop: 10 },
  input: { borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 8, padding: 10, fontSize: 14, backgroundColor: '#fff' },
  primaryBtn: { backgroundColor: '#7a0000', padding: 14, borderRadius: 8, alignItems: 'center', marginTop: 20, borderWidth: 1, borderColor: '#f59e0b' },
  primaryBtnText: { color: '#fde68a', fontWeight: 'bold', fontSize: 15 },
  serverHint: { fontSize: 11, color: '#94a3b8', textAlign: 'center', marginTop: 14 },
  container: { flex: 1, backgroundColor: '#fafaf9' },
  header: { backgroundColor: '#5c0606', paddingHorizontal: 12, paddingBottom: 12, paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 0) + 10 : 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 3, borderBottomColor: '#f59e0b' },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, paddingRight: 8 },
  headerLogo: { width: 40, height: 40 },
  headerUniv: { color: '#fcd34d', fontSize: 9.5, fontWeight: 'bold', letterSpacing: 0.5 },
  headerTitle: { color: '#fff', fontSize: 16, fontWeight: 'bold' },
  headerSubtitle: { color: '#fde68a', fontSize: 11, marginTop: 1 },
  logoutBtn: { backgroundColor: '#3b0202', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6, borderWidth: 1, borderColor: '#f59e0b' },
  logoutText: { color: '#fde68a', fontSize: 12, fontWeight: '600' },
  navTabs: { flexDirection: 'row', borderBottomWidth: 1, paddingHorizontal: 8, paddingVertical: 6, gap: 6 },
  navTabBtn: { flex: 1, paddingVertical: 8, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  navTabActive: { backgroundColor: '#7a0000' },
  navTabInner: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  navTabText: { fontSize: 12, fontWeight: '700' },
  navTabTextActive: { color: '#fde68a' },
  navBadge: { backgroundColor: '#f59e0b', borderRadius: 10, paddingHorizontal: 5, paddingVertical: 1 },
  navBadgeText: { color: '#3b0202', fontSize: 10, fontWeight: '800' },
  searchSection: { backgroundColor: '#fff', padding: 12, borderBottomWidth: 1, borderColor: '#e7e5e4' },
  managerActionRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  twoColRow: { flexDirection: 'row', gap: 8 },
  totalAmountBox: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#ecfdf5', borderWidth: 1, borderColor: '#6ee7b7', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, marginTop: 10 },
  totalAmountLabel: { fontSize: 12, fontWeight: '700', color: '#065f46' },
  totalAmountVal: { fontSize: 14, fontWeight: '800', color: '#047857' },
  searchRow: { flexDirection: 'row', gap: 8 },
  searchInput: { flex: 1, borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, fontSize: 14 },
  searchBtn: { backgroundColor: '#7a0000', paddingHorizontal: 18, justifyContent: 'center', borderRadius: 8 },
  searchBtnText: { color: '#fde68a', fontWeight: 'bold' },
  filterRow: { flexDirection: 'row', gap: 6, marginTop: 10, flexWrap: 'wrap' },
  filterPill: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 20, backgroundColor: '#e7e5e4' },
  filterPillActive: { backgroundColor: '#7a0000' },
  filterText: { fontSize: 11.5, color: '#475569', fontWeight: '600' },
  filterTextActive: { color: '#fde68a' },
  card: { backgroundColor: '#fff', borderRadius: 12, padding: 14, marginBottom: 12, borderWidth: 1, borderColor: '#e7e5e4', borderLeftWidth: 4, borderLeftColor: '#7a0000' },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 6 },
  prText: { fontSize: 15, fontWeight: 'bold', color: '#7a0000' },
  poText: { fontSize: 12.5, fontWeight: '600', color: '#475569' },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
  badgeGreen: { backgroundColor: '#dcfce7' },
  badgeAmber: { backgroundColor: '#fef3c7' },
  badgeViolet: { backgroundColor: '#ede9fe' },
  badgeRed: { backgroundColor: '#fee2e2' },
  statusBadgeText: { fontSize: 10, fontWeight: 'bold', color: '#1e293b' },
  titleText: { fontSize: 14.5, fontWeight: '600', color: '#0f172a', marginBottom: 4 },
  metaText: { fontSize: 12, color: '#64748b' },
  coordBox: { borderWidth: 1, borderRadius: 8, padding: 10, marginTop: 10 },
  coordLabel: { fontSize: 10, fontWeight: 'bold' },
  coordValue: { fontSize: 14, fontWeight: 'bold', marginTop: 2 },
  cardActionRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  detailsBtn: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 8, borderWidth: 1, justifyContent: 'center', alignItems: 'center' },
  detailsBtnText: { fontSize: 12.5, fontWeight: '700' },
  actionBtnFlex: { flex: 1, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  actionBtnMaroon: { backgroundColor: '#7a0000' },
  actionBtnViolet: { backgroundColor: '#7c3aed' },
  actionBtnGreen: { backgroundColor: '#059669' },
  actionBtnText: { color: '#fde68a', fontWeight: 'bold', fontSize: 12.5 },
  pendingPillBtn: { backgroundColor: '#fef3c7', borderWidth: 1, borderColor: '#f59e0b' },
  pendingPillText: { color: '#92400e', fontWeight: '700', fontSize: 12.5 },
  disabledBtnText: { fontWeight: '600', fontSize: 12.5 },
  infoBanner: { borderRadius: 12, padding: 14, borderWidth: 1, borderTopWidth: 3, borderTopColor: '#7a0000' },
  infoBannerTitle: { fontSize: 15, fontWeight: '800' },
  infoBannerSub: { fontSize: 12, marginTop: 3, lineHeight: 17 },
  staffReqActions: { flexDirection: 'row', gap: 8, marginTop: 10 },
  smallGoldBtn: { backgroundColor: '#f59e0b', paddingVertical: 9, paddingHorizontal: 12, borderRadius: 8, alignItems: 'center' },
  smallGoldBtnText: { color: '#3b0202', fontWeight: '800', fontSize: 12 },
  smallMaroonBtn: { backgroundColor: '#7a0000', paddingVertical: 9, paddingHorizontal: 12, borderRadius: 8, alignItems: 'center' },
  smallMaroonBtnText: { color: '#fde68a', fontWeight: '800', fontSize: 12 },
  locCodeChip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  locCodeChipText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  progressTrack: { height: 7, borderRadius: 6, marginTop: 10, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 6 },
  reqTypePill: { backgroundColor: '#fef3c7', borderWidth: 1, borderColor: '#f59e0b', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  reqTypeText: { fontSize: 11, fontWeight: '800', color: '#7a0000' },
  reqMetaBox: { borderRadius: 8, padding: 10 },
  decisionRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  decisionBtn: { flex: 1, paddingVertical: 9, borderRadius: 8, alignItems: 'center' },
  approveBtn: { backgroundColor: '#059669' },
  rejectBtn: { backgroundColor: '#fee2e2', borderWidth: 1, borderColor: '#fca5a5' },
  decisionBtnText: { color: '#ffffff', fontWeight: '800', fontSize: 12.5 },
  modeRow: { flexDirection: 'row', gap: 8, marginBottom: 6 },
  modeBtn: { flex: 1, paddingVertical: 8, borderRadius: 8, backgroundColor: '#e7e5e4', alignItems: 'center' },
  modeBtnReleaseActive: { backgroundColor: '#6d28d9' },
  modeBtnBorrowActive: { backgroundColor: '#7a0000' },
  modeBtnText: { fontSize: 12, fontWeight: '700', color: '#475569' },
  modeBtnTextActive: { color: '#ffffff' },
  officeChipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  officeChip: { paddingHorizontal: 8, paddingVertical: 5, borderRadius: 6, borderWidth: 1 },
  officeChipText: { fontSize: 11, fontWeight: '600' },
  pickerBox: { borderWidth: 1, borderRadius: 8, overflow: 'hidden' },
  pickerItem: { paddingHorizontal: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: 'rgba(148,163,184,0.2)' },
  pickerItemActive: { backgroundColor: '#7a0000' },
  pickerItemText: { fontSize: 12, fontWeight: '600' },
  emptyText: { textAlign: 'center', color: '#64748b', marginTop: 40, paddingHorizontal: 20 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: 18 },
  modalCard: { backgroundColor: '#fff', borderRadius: 14, padding: 18, borderTopWidth: 4, borderTopColor: '#7a0000' },
  modalTitle: { fontSize: 17, fontWeight: 'bold', color: '#7a0000' },
  modalSub: { fontSize: 12, color: '#64748b', marginBottom: 12 },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 18 },
  cancelBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 8, borderWidth: 1, borderColor: '#cbd5e1' },
  cancelBtnText: { color: '#475569', fontWeight: '600' },
  confirmBtn: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: 8, backgroundColor: '#7a0000' },
  confirmBtnText: { color: '#fde68a', fontWeight: 'bold' },
});
