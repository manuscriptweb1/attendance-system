import React, { useState, useEffect, useMemo } from 'react';
import Sidebar from '../components/Sidebar';
import { useAuth } from '../context/AuthContext';
import ConfirmDialog from '../components/ConfirmDialog';
import AlertDialog from '../components/AlertDialog';
import ClearDataModal from '../components/ClearDataModal';
import SpecialLeaveBadge from '../components/smartAttendance/SpecialLeaveBadge';
import StatusBadge from '../components/ui/StatusBadge';
import { Spinner } from '../components/Loader';
import { getAllAttendance, resetAttendance, deleteAttendance, clearDataByDate } from '../services/api';
import { formatTime, formatDate, formatWorkingHours, formatTimeWithSeconds } from '../utils/formatTime';
import { getErrorMessage } from '../utils/errorHandler';
import { validateDateString } from '../utils/dateValidation';
import { resolveStorageUrl } from '../utils/storageUrl';
import { FiFilter, FiRefreshCw, FiTrash2, FiRotateCcw, FiCalendar, FiCheckCircle, FiClock, FiHome, FiTrendingUp, FiX, FiCamera } from 'react-icons/fi';
import { sortEmployeeRows } from '../utils/sorting';

const getLocalDateString = () => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`; };

const AdminAttendance = () => {
  const { hasPermission } = useAuth();
  const [attendance,   setAttendance]   = useState([]);
  const [loading,      setLoading]      = useState(true);
  const [filters,      setFilters]      = useState({ date: getLocalDateString(), status:'', employee_id:'', department:'', is_wfh:'' });
  const [searchTerm,   setSearchTerm]   = useState('');
  const [sortBy,       setSortBy]       = useState('name_asc');
  const [confirmDialog, setConfirmDialog] = useState({ isOpen:false, title:'', message:'', onConfirm:null, type:'info' });
  const [alertDialog,   setAlertDialog]   = useState({ isOpen:false, title:'', message:'', type:'success' });

  const [clearDialog, setClearDialog] = useState({ isOpen: false });
  const [selfieModal, setSelfieModal] = useState(null);

  const resolveSelfieUrl = (raw, opts = null) => {
    if (!raw) return null;
    return resolveStorageUrl(raw, opts);
  };

  const fetchAttendance = async () => {
    try { 
      setLoading(true); 
      // API expects filters
      const r = await getAllAttendance(filters); 
      if (r.data.success) setAttendance(r.data.attendance); 
    }
    catch (e) { setAlertDialog({ isOpen:true, title:'Error', message: getErrorMessage(e), type:'error' }); }
    finally { setLoading(false); }
  };
  
  useEffect(() => { 
    fetchAttendance(); 
    const handleUpdate = () => fetchAttendance();
    window.addEventListener('attendanceUpdated', handleUpdate);
    return () => window.removeEventListener('attendanceUpdated', handleUpdate);
  }, [filters]); // eslint-disable-line

  // Debounce search term changes to avoid excessive API requests
  useEffect(() => {
    const handler = setTimeout(() => {
      setFilters(f => {
        if (f.employee_id === searchTerm) return f;
        return { ...f, employee_id: searchTerm };
      });
    }, 300);
    return () => clearTimeout(handler);
  }, [searchTerm]);

  const handleFilterChange = (e) => {
    if (e.target.name === 'date') {
      const dateError = validateDateString(e.target.value, { allowFuture: false });
      if (dateError) {
        setAlertDialog({ isOpen: true, title: 'Error', message: dateError, type: 'error' });
        return; // do not update filter
      }
    }
    setFilters(f => ({ ...f, [e.target.name]: e.target.value }));
  };

  /* ─── ACTIONS ─── */

  const handleResetAttendance = (record, resetType) => {
    const resetText = resetType === 'check-in' ? 'Check-In' : 'Check-Out';
    setConfirmDialog({ isOpen:true, title:`Reset ${resetText}`, type:'warning', message:`Reset ${resetText} for "${record.name}" on ${formatDate(record.attendance_date)}?`,
      onConfirm: async () => {
        try { const r = await resetAttendance(record.id, resetType); if (r.data.success) { fetchAttendance(); } else throw new Error(r.data.message); }
        catch (e) { setAlertDialog({ isOpen:true, title:'Error', message: getErrorMessage(e), type:'error' }); }
      },
    });
  };

  const handleDeleteAttendance = record => setConfirmDialog({
    isOpen:true, title:'Delete Attendance Record', type:'danger',
    message:`Permanently delete the attendance record for "${record.name}" on ${formatDate(record.attendance_date)}?`,
    onConfirm: async () => {
      try { const r = await deleteAttendance(record.id); if (r.data.success) { fetchAttendance(); } else throw new Error(r.data.message); }
      catch (e) { setAlertDialog({ isOpen:true, title:'Error', message: getErrorMessage(e), type:'error' }); }
    },
  });

  const handleClearRange = async ({ fromDate, toDate }) => {
    try {
      setClearDialog(prev => ({ ...prev, isLoading: true }));
      const response = await clearDataByDate('attendance', { fromDate, toDate, confirmation: 'DELETE' });
      if (response.data.success) {
        setClearDialog({ isOpen: false, isLoading: false });
        setAlertDialog({ isOpen: true, title: 'Success', message: response.data.message || 'Records cleared successfully.', type: 'success' });
        fetchAttendance();
      } else {
        setClearDialog(prev => ({ ...prev, isLoading: false }));
        setAlertDialog({ isOpen: true, title: 'Error', message: response.data.message || 'Failed to clear attendance', type: 'error' });
      }
    } catch (error) {
      setClearDialog(prev => ({ ...prev, isLoading: false }));
      setAlertDialog({ isOpen: true, title: 'Error', message: getErrorMessage(error), type: 'error' });
    }
  };

  /* ─── COMPUTED STATS (For selected date only) ─── */
  const stats = useMemo(() => {
    let present = 0, late = 0, halfDay = 0, wfh = 0;
    // Absent cannot be perfectly calculated without total employee count, 
    // but we'll show Present, Late, Half Day, WFH based on records.
    attendance.forEach(a => {
      if (a.attendance_status === 'Present') present++;
      else if (a.attendance_status === 'Late') { present++; late++; }
      else if (a.attendance_status === 'Half Day') { halfDay++; }
      if (a.is_wfh) wfh++;
    });
    return { present, late, halfDay, wfh };
  }, [attendance]);

  return (
    <div className="flex h-screen bg-admin-bg dark-scroll">
      <Sidebar />
      <div className="flex-1 overflow-y-auto min-w-0 dark-scroll">
        <div className="px-5 py-6 lg:px-8 lg:py-8 max-w-[1600px] mx-auto pt-16 lg:pt-8">

          {/* ═══ HEADER ═══ */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5 mb-6 animate-fadeInUp stagger-1">
            <div>
              <h1 className="text-2xl lg:text-3xl font-extrabold text-admin-heading tracking-tight">Attendance Management</h1>
              <p className="text-sm text-admin-muted mt-1.5 font-medium">Monitor and manage employee attendance.</p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              {hasPermission('attendance', 'can_clear') && (
                <button onClick={() => setClearDialog({ isOpen: true })} className="admin-btn-neutral px-4 py-2.5 rounded-xl text-sm font-semibold hover:text-red-500 hover:border-red-500/50">
                  <FiTrash2 size={16} /> Clear Month
                </button>
              )}
            </div>
          </div>

          {/* ═══ TODAY'S SUMMARY ═══ */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6 animate-fadeInUp stagger-2">
            {[
              { label: 'Present',  value: stats.present, icon: FiCheckCircle, color: 'text-emerald-400', bg: 'bg-emerald-500/10 border-emerald-500/20' },
              { label: 'Late',     value: stats.late,    icon: FiClock,       color: 'text-amber-400',   bg: 'bg-amber-500/10 border-amber-500/20' },
              { label: 'Half Day', value: stats.halfDay, icon: FiTrendingUp,  color: 'text-yellow-500',  bg: 'bg-yellow-500/10 border-yellow-500/20' },
              { label: 'WFH',      value: stats.wfh,     icon: FiHome,        color: 'text-blue-400',    bg: 'bg-blue-500/10 border-blue-500/20' }
            ].map((stat, i) => (
              <div key={i} className="bg-admin-surface border border-admin-border rounded-2xl p-4 shadow-clay-admin flex items-center justify-between">
                <div>
                  <p className="text-[10px] font-bold text-admin-secondary uppercase tracking-wider mb-1">{stat.label}</p>
                  <p className="text-2xl font-extrabold text-admin-heading">{stat.value}</p>
                </div>
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center border ${stat.bg} ${stat.color}`}>
                  <stat.icon size={18} />
                </div>
              </div>
            ))}
          </div>

          {/* ═══ FILTERS ═══ */}
          <div className="bg-admin-surface border border-admin-border rounded-2xl p-5 mb-6 shadow-clay-admin animate-fadeInUp stagger-3">
            <div className="flex items-center gap-2 mb-4">
              <div className="w-8 h-8 rounded-xl bg-blue-500/10 flex items-center justify-center">
                <FiFilter size={14} className="text-blue-400" />
              </div>
              <h2 className="text-sm font-bold text-admin-text">Filter Records</h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4">
              <div>
                <label className="block text-[10px] font-bold text-admin-secondary uppercase tracking-wider mb-2">Date</label>
                <input type="date" name="date" value={filters.date} onChange={handleFilterChange} className="admin-input py-2.5 text-sm" />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-admin-secondary uppercase tracking-wider mb-2">Search Name / ID</label>
                <div className="relative">
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={e => setSearchTerm(e.target.value)}
                    placeholder="Search by name or ID..."
                    className="admin-input py-2.5 text-sm pr-8"
                  />
                  {searchTerm && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchTerm('');
                        setFilters(f => ({ ...f, employee_id: '' }));
                      }}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-admin-muted hover:text-admin-text p-1 cursor-pointer"
                      title="Clear search"
                    >
                      <FiX size={13} />
                    </button>
                  )}
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-admin-secondary uppercase tracking-wider mb-2">Department</label>
                <select name="department" value={filters.department || ''} onChange={handleFilterChange} className="admin-select py-2.5 text-sm text-admin-muted">
                  <option value="">All Depts</option>
                  {[...new Set(attendance.map(a=>a.department))].filter(Boolean).map(d => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-admin-secondary uppercase tracking-wider mb-2">Status</label>
                <select name="status" value={filters.status} onChange={handleFilterChange} className="admin-select py-2.5 text-sm text-admin-muted">
                  <option value="">All Statuses</option>
                  <option value="Currently Working">Currently Working</option>
                  <option value="Present">Present</option>
                  <option value="Late">Late</option>
                  <option value="Half Day">Half Day</option>
                  <option value="Absent">Absent</option>
                  <option value="Not Mention">Not Mention</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-admin-secondary uppercase tracking-wider mb-2">Work Type</label>
                <select name="is_wfh" value={filters.is_wfh || ''} onChange={handleFilterChange} className="admin-select py-2.5 text-sm text-admin-muted">
                  <option value="">All Types</option>
                  <option value="false">Office</option>
                  <option value="true">WFH</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-admin-secondary uppercase tracking-wider mb-2">Sort By</label>
                <select value={sortBy} onChange={e => setSortBy(e.target.value)} className="admin-select py-2.5 text-sm text-admin-muted cursor-pointer">
                  <option value="name_asc" className="text-slate-900">Name A-Z</option>
                  <option value="name_desc" className="text-slate-900">Name Z-A</option>
                  <option value="employee_id_asc" className="text-slate-900">Employee ID A-Z</option>
                  <option value="employee_id_desc" className="text-slate-900">Employee ID Z-A</option>

                </select>
              </div>
            </div>
          </div>

          {/* ═══ TABLE ═══ */}
          <div className="bg-admin-surface border border-admin-border rounded-2xl overflow-hidden shadow-clay-admin animate-fadeInUp stagger-4">
            {loading ? (
              <div className="flex flex-col items-center justify-center py-24">
                <Spinner size={36} color="blue" />
                <p className="text-sm font-medium text-admin-secondary mt-4 animate-pulse">Loading records...</p>
              </div>
            ) : (
              <div className="table-responsive attendance-table-wrapper overflow-y-auto max-h-[calc(100vh-320px)] min-h-[350px] dark-scroll relative">
                <table className="attendance-table divide-y divide-white/[0.04]">
                  <thead className="bg-admin-bg sticky top-0 z-10 shadow-sm">
                    <tr>{['DATE', 'EMP ID', 'NAME', 'DEPT', 'CHECK IN', 'CHECK OUT', 'HOURS', 'IN STATUS', 'OUT STATUS', 'STATUS', 'ABSENT REASON', 'TYPE', 'ACTIONS'].map(h => (
                      <th key={h} className={`px-3 py-2.5 text-[10px] font-bold text-admin-secondary uppercase tracking-widest whitespace-nowrap bg-admin-bg sticky top-0 z-10 ${h === 'ACTIONS' ? 'actions-column' : 'text-left'}`}>{h}</th>
                    ))}</tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.04]">
                    {(() => {
                      const sortedAttendance = sortEmployeeRows(attendance, sortBy);
                      return sortedAttendance.length > 0 ? sortedAttendance.map(r => (
                        <tr key={r.id} className="admin-table-row hover:bg-admin-elevated/[0.02] transition-colors group">
                        <td className="px-3 py-2.5 text-[11px] font-semibold text-admin-secondary whitespace-nowrap">{formatDate(r.attendance_date)}</td>
                        <td className="px-3 py-2.5 text-[11px] font-mono text-admin-text whitespace-nowrap">{r.emp_id}</td>
                        <td className="px-3 py-2.5 text-[11px] font-bold text-admin-text whitespace-nowrap">{r.name}</td>
                        <td className="px-3 py-2.5 text-[11px] text-admin-secondary whitespace-nowrap">{r.department}</td>
                        <td 
                          className="px-3 py-2.5 whitespace-nowrap"
                          title={r.login_time ? `Exact check-in: ${formatTimeWithSeconds(r.login_time)}` : undefined}
                        >
                          <div 
                            className="text-[11px] text-admin-secondary font-mono cursor-help"
                            title={r.login_time ? `Exact check-in: ${formatTimeWithSeconds(r.login_time)}` : undefined}
                          >
                            {formatTime(r.login_time) || '—'}
                          </div>
                        </td>
                        <td 
                          className="px-3 py-2.5 whitespace-nowrap"
                          title={r.logout_time ? `Exact check-out: ${formatTimeWithSeconds(r.logout_time)}` : undefined}
                        >
                          <div 
                            className="text-[11px] text-admin-secondary font-mono cursor-help"
                            title={r.logout_time ? `Exact check-out: ${formatTimeWithSeconds(r.logout_time)}` : undefined}
                          >
                            {formatTime(r.logout_time) || '—'}
                            {r.is_auto_checkout && r.logout_time && <span className="ml-1 text-[9px] text-amber-500/80 font-bold">(Auto)</span>}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-[11px] text-admin-secondary font-mono whitespace-nowrap">{r.logout_time ? formatWorkingHours(parseFloat(r.total_working_hours)) : '—'}</td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          {(() => {
                            if (r.checkin_status === 'late') return <span className="block text-[10px] text-amber-500 font-bold">Late {r.late_minutes}m</span>;
                            if (r.checkin_status === 'early') return <span className="block text-[10px] text-emerald-400 font-bold">On Time</span>;
                            if (r.login_time) return <span className="block text-[10px] text-emerald-400 font-bold">On Time</span>;
                            return <span className="block text-[10px] text-admin-muted font-bold">—</span>;
                          })()}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          {(() => {
                            if (r.checkout_status === 'late') return <span className="block text-[10px] text-amber-500 font-bold">Late</span>;
                            if (r.checkout_status === 'early') return <span className="block text-[10px] text-purple-400 font-bold">Early {r.early_minutes}m</span>;
                            if (r.logout_time) return <span className="block text-[10px] text-emerald-400 font-bold">On Time</span>;
                            return <span className="block text-[10px] text-admin-muted font-bold">—</span>;
                          })()}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <StatusBadge status={r.attendance_status || 'Not Mention'} dark />
                            {r.validation_method === 'Manual' && <span className="text-[10px] font-bold text-purple-500 bg-purple-500/10 border border-purple-500/20 px-2 py-0.5 rounded-full">Manual</span>}
                            {r.validation_method === 'Paid Leave' && <span className="text-[10px] font-bold text-emerald-400 bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 rounded-full">Paid Leave</span>}
                            <SpecialLeaveBadge record={r} />
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-[11px] font-semibold text-admin-secondary whitespace-nowrap">
                          {r.attendance_status === 'Absent' || r.attendance_status === 'Not Mention' || r.validation_method === 'Paid Leave' ? (r.absent_reason || '—') : '—'}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            {r.is_wfh ? <span className="text-[9px] font-bold text-blue-400 bg-blue-500/20 border border-blue-500/30 px-1.5 py-0.5 rounded-sm">WFH</span> : <span className="text-[9px] text-[#475569] font-medium">Office</span>}
                          </div>
                        </td>
                        <td className="actions-column px-3 py-2.5 whitespace-nowrap">
                          <div className="action-buttons opacity-50 group-hover:opacity-100 transition-opacity">
                            <button onClick={() => setSelfieModal(r)} title="View Check-In / Check-Out Selfies" className="action-icon-btn text-indigo-400 bg-admin-elevated border border-admin-border hover:bg-indigo-500/10 hover:border-indigo-500/20 transition-all shadow-sm"><FiCamera size={16} /></button>
                            {hasPermission('attendance', 'can_edit') && r.login_time && (
                              <button onClick={() => handleResetAttendance(r, 'check-in')} title="Reset Check-In" className="action-icon-btn text-amber-500 bg-admin-elevated border border-admin-border hover:bg-amber-500/10 hover:border-amber-500/20 transition-all shadow-sm"><FiRotateCcw size={16} /></button>
                            )}
                            {hasPermission('attendance', 'can_edit') && r.logout_time && (
                              <button onClick={() => handleResetAttendance(r, 'check-out')} title="Reset Check-Out" className="action-icon-btn text-blue-400 bg-admin-elevated border border-admin-border hover:bg-blue-500/10 hover:border-blue-500/20 transition-all shadow-sm"><FiRefreshCw size={16} /></button>
                            )}
                            {hasPermission('attendance', 'can_delete') && (
                              <button onClick={() => handleDeleteAttendance(r)} title="Delete Record" className="action-icon-btn text-red-500 bg-admin-elevated border border-admin-border hover:bg-red-500/10 hover:border-red-500/20 transition-all shadow-sm"><FiTrash2 size={16} /></button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )) : (
                      <tr><td colSpan={13} className="px-5 py-20 text-center">
                        <div className="flex flex-col items-center gap-3">
                          <div className="w-16 h-16 rounded-2xl bg-admin-elevated/[0.02] flex items-center justify-center">
                            <FiCalendar size={28} className="text-[#475569]" />
                          </div>
                          <div>
                            <p className="text-sm font-bold text-admin-muted">No records found</p>
                            <p className="text-xs font-medium text-admin-secondary mt-1">Try adjusting your filters</p>
                          </div>
                        </div>
                      </td></tr>
                    );
                    })()}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ═══ DIALOGS ═══ */}
      <ConfirmDialog isOpen={confirmDialog.isOpen} onClose={() => setConfirmDialog(d => ({ ...d, isOpen:false }))} onConfirm={() => { confirmDialog.onConfirm(); setConfirmDialog(d => ({ ...d, isOpen:false })); }} title={confirmDialog.title} message={confirmDialog.message} type={confirmDialog.type} confirmText={confirmDialog.type === 'danger' ? 'Delete' : 'Confirm'} />
      <AlertDialog   isOpen={alertDialog.isOpen}   onClose={() => setAlertDialog(d => ({ ...d, isOpen:false }))}   title={alertDialog.title}   message={alertDialog.message}   type={alertDialog.type} />
      <ClearDataModal
        isOpen={clearDialog.isOpen}
        onClose={() => setClearDialog({ isOpen: false, isLoading: false })}
        onConfirm={handleClearRange}
        loading={clearDialog.isLoading}
        title="Clear Attendance Logs"
        description="This will permanently delete attendance records between the selected dates. This action cannot be undone."
      />

      {selfieModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-admin-surface border border-admin-border rounded-2xl max-w-2xl w-full p-5 sm:p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-admin-border pb-3">
              <div>
                <h3 className="text-base font-bold text-admin-text flex items-center gap-2">
                  <FiCamera className="text-indigo-400" />
                  Attendance Selfies — {selfieModal.employee_name || selfieModal.name} ({selfieModal.employee_id})
                </h3>
                <p className="text-xs text-admin-secondary mt-0.5">{formatDate(selfieModal.attendance_date)}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelfieModal(null)}
                className="p-1.5 rounded-lg text-admin-secondary hover:text-admin-text hover:bg-admin-bg"
              >
                <FiX size={18} />
              </button>
            </div>

            {selfieModal.is_manual_entry || String(selfieModal.validation_method || '').toLowerCase() === 'manual' ? (
              <div className="py-10 text-center rounded-xl bg-admin-bg border border-admin-border">
                <p className="text-sm font-semibold text-admin-secondary">Attendance marked manually</p>
              </div>
            ) : (() => {
              const method = String(selfieModal.validation_method || '').trim();
              const isSmartScan = ['qr scan', 'barcode scan', 'face scan'].includes(method.toLowerCase()) ||
                ['kiosk', 'hr_mobile'].includes(String(selfieModal.device_source || '').toLowerCase());
              const emptyText = isSmartScan
                ? `Attendance marked via Smart Attendance (${method || 'QR Scan'})`
                : 'Not taken';
              return (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-3.5 rounded-xl bg-admin-bg border border-admin-border space-y-2">
                    <p className="text-xs font-bold uppercase tracking-wider text-admin-text">Check-In Selfie</p>
                    {resolveSelfieUrl(selfieModal.checkin_selfie_url) ? (
                      <a
                        href={resolveSelfieUrl(selfieModal.checkin_selfie_url)}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Open full-resolution check-in selfie"
                        className="block"
                      >
                        <img
                          src={resolveSelfieUrl(selfieModal.checkin_selfie_url, { w: 560 })}
                          alt="Check-In Selfie"
                          className="w-full h-64 object-cover rounded-xl border border-admin-border"
                        />
                      </a>
                    ) : (
                      <div className="h-64 px-4 text-center rounded-xl border border-dashed border-admin-border flex items-center justify-center text-xs text-admin-secondary">
                        {emptyText}
                      </div>
                    )}
                  </div>

                  <div className="p-3.5 rounded-xl bg-admin-bg border border-admin-border space-y-2">
                    <p className="text-xs font-bold uppercase tracking-wider text-admin-text">Check-Out Selfie</p>
                    {resolveSelfieUrl(selfieModal.checkout_selfie_url) ? (
                      <a
                        href={resolveSelfieUrl(selfieModal.checkout_selfie_url)}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Open full-resolution check-out selfie"
                        className="block"
                      >
                        <img
                          src={resolveSelfieUrl(selfieModal.checkout_selfie_url, { w: 560 })}
                          alt="Check-Out Selfie"
                          className="w-full h-64 object-cover rounded-xl border border-admin-border"
                        />
                      </a>
                    ) : (
                      <div className="h-64 px-4 text-center rounded-xl border border-dashed border-admin-border flex items-center justify-center text-xs text-admin-secondary">
                        {emptyText}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
};
export default AdminAttendance;
