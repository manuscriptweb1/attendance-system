import React, { useState, useEffect, useCallback } from 'react';
import Sidebar from '../components/Sidebar';
import api from '../services/api';
import {
  FiVolume2, FiPlus, FiTrash2, FiEdit2, FiCalendar,
  FiRefreshCw, FiCheckCircle, FiBell, FiX
} from 'react-icons/fi';

const CATEGORIES = ['General', 'Urgent', 'Event', 'Policy', 'Other'];

const CATEGORY_STYLE = {
  General: 'bg-slate-500/15 text-slate-400 border-slate-500/30',
  Urgent: 'bg-orange-500/15 text-orange-400 border-orange-500/30',
  Event: 'bg-purple-500/15 text-purple-400 border-purple-500/30',
  Policy: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
  Other: 'bg-teal-500/15 text-teal-400 border-teal-500/30',
};

const getTodayYMD = () => new Date().toISOString().slice(0, 10);

export default function AdminAnnouncements() {
  const [announcements, setAnnouncements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    title: '',
    message: '',
    category: 'General',
    customCategory: '',
    announcement_date: getTodayYMD(),
    expires_at: '',
    is_active: true,
    send_push: true,
  });

  const showToast = (type, message) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 4500);
  };

  const loadAnnouncements = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.get('/announcements');
      if (res.data?.success) {
        setAnnouncements(res.data.announcements || []);
      }
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Failed to load announcements.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAnnouncements();
  }, [loadAnnouncements]);

  const openCreateModal = () => {
    setEditing(null);
    setForm({
      title: '',
      message: '',
      category: 'General',
      customCategory: '',
      announcement_date: getTodayYMD(),
      expires_at: '',
      is_active: true,
      send_push: true,
    });
    setModalOpen(true);
  };

  const openEditModal = (item) => {
    setEditing(item);
    const isPreset = ['General', 'Urgent', 'Event', 'Policy'].includes(item.category);
    setForm({
      title: item.title || '',
      message: item.message || '',
      category: isPreset ? item.category : 'Other',
      customCategory: isPreset ? '' : (item.category || ''),
      announcement_date: item.announcement_date || getTodayYMD(),
      expires_at: item.expires_at || '',
      is_active: Boolean(item.is_active),
      send_push: false,
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.title.trim() || !form.message.trim()) {
      showToast('error', 'Title and message are required.');
      return;
    }
    const finalCategory = form.category === 'Other' ? (form.customCategory.trim() || 'Other') : form.category;
    try {
      setBusy(true);
      if (editing) {
        const res = await api.put(`/announcements/${editing.id}`, {
          title: form.title,
          message: form.message,
          category: finalCategory,
          announcement_date: form.announcement_date || getTodayYMD(),
          expires_at: form.expires_at || null,
          is_active: form.is_active,
        });
        if (res.data?.success) {
          showToast('success', 'Announcement updated.');
        }
      } else {
        const res = await api.post('/announcements', {
          title: form.title,
          message: form.message,
          category: finalCategory,
          announcement_date: form.announcement_date || getTodayYMD(),
          expires_at: form.expires_at || null,
          is_active: form.is_active,
          send_push: form.send_push,
        });
        if (res.data?.success) {
          showToast('success', res.data.message || 'Announcement published.');
        }
      }
      setModalOpen(false);
      loadAnnouncements();
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Failed to save announcement.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggle = async (item) => {
    try {
      await api.patch(`/announcements/${item.id}/toggle`);
      loadAnnouncements();
    } catch (err) {
      showToast('error', 'Failed to toggle status.');
    }
  };

  const handleDelete = async (item) => {
    try {
      await api.delete(`/announcements/${item.id}`);
      showToast('success', 'Announcement deleted.');
      loadAnnouncements();
    } catch (err) {
      showToast('error', 'Failed to delete announcement.');
    }
  };

  return (
    <div className="flex h-screen bg-admin-bg text-admin-text">
      <Sidebar />
      <div className="flex-1 overflow-y-auto p-4 lg:px-8 lg:py-6 pt-16 lg:pt-6">
        <div className="w-full max-w-[1600px] mx-auto space-y-6">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold flex items-center gap-2.5">
                <FiVolume2 className="text-admin-accent" />
                Company Announcements
              </h1>
              <p className="text-sm text-admin-secondary mt-1">
                Publish announcements for today or upcoming dates — shown on the mobile dashboard with push alerts.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={loadAnnouncements}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-admin-surface border border-admin-border hover:bg-admin-elevated text-sm font-medium"
              >
                <FiRefreshCw size={15} className={loading ? 'animate-spin' : ''} />
                Refresh
              </button>
              <button
                onClick={openCreateModal}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-admin-accent text-white hover:opacity-90 text-sm font-semibold"
              >
                <FiPlus size={16} />
                New Announcement
              </button>
            </div>
          </div>

          {toast && (
            <div className={`px-4 py-3 rounded-xl border text-sm font-medium ${
              toast.type === 'error'
                ? 'bg-rose-500/10 border-rose-500/30 text-rose-400'
                : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
            }`}>
              {toast.message}
            </div>
          )}

          {/* List */}
          {loading ? (
            <div className="text-center py-12 text-admin-secondary">Loading announcements...</div>
          ) : announcements.length === 0 ? (
            <div className="text-center py-14 bg-admin-surface border border-admin-border rounded-2xl text-admin-secondary">
              No announcements created yet. Click <strong>New Announcement</strong> to broadcast one to employees.
            </div>
          ) : (
            <div className="space-y-4">
              {announcements.map((item) => {
                const catCls = CATEGORY_STYLE[item.category] || CATEGORY_STYLE.Other;
                return (
                  <div
                    key={item.id}
                    className="bg-admin-surface border border-admin-border rounded-2xl p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                  >
                    <div className="space-y-2 flex-1">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${catCls}`}>
                          {item.category}
                        </span>
                        <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${
                          item.is_active
                            ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                            : 'bg-slate-500/15 text-slate-400 border-slate-500/30'
                        }`}>
                          {item.is_active ? 'Active' : 'Inactive'}
                        </span>
                        <span className="text-xs text-admin-muted flex items-center gap-1">
                          <FiCalendar size={12} /> {item.announcement_date}
                          {item.expires_at ? ` → Expires ${item.expires_at}` : ''}
                        </span>
                      </div>
                      <h3 className="text-base font-bold">{item.title}</h3>
                      <p className="text-sm text-admin-secondary whitespace-pre-line">{item.message}</p>
                      <p className="text-xs text-admin-muted">
                        Posted by {item.created_by_name || 'Admin'} ({item.created_by_role || 'admin'})
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => handleToggle(item)}
                        className="px-3 py-1.5 rounded-xl bg-admin-bg border border-admin-border hover:bg-admin-elevated text-xs font-semibold"
                      >
                        {item.is_active ? 'Disable' : 'Enable'}
                      </button>
                      <button
                        onClick={() => openEditModal(item)}
                        className="p-2 rounded-xl bg-admin-bg border border-admin-border hover:bg-admin-elevated text-admin-secondary"
                        title="Edit"
                      >
                        <FiEdit2 size={14} />
                      </button>
                      <button
                        onClick={() => handleDelete(item)}
                        className="p-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 hover:bg-rose-500/20"
                        title="Delete"
                      >
                        <FiTrash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-admin-surface border border-admin-border rounded-2xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold">
                {editing ? 'Edit Announcement' : 'New Announcement'}
              </h3>
              <button onClick={() => setModalOpen(false)} className="text-admin-muted hover:text-admin-text">
                <FiX size={18} />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-admin-secondary mb-1">Title</label>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder="e.g. Office Townhall / Holiday Notice"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-admin-bg border border-admin-border text-sm focus:outline-none focus:border-admin-accent"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-admin-secondary mb-1">Category</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                    className="w-full px-3 py-2.5 rounded-xl bg-admin-bg border border-admin-border text-sm focus:outline-none focus:border-admin-accent"
                  >
                    {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                  {form.category === 'Other' && (
                    <input
                      type="text"
                      required
                      value={form.customCategory}
                      onChange={(e) => setForm((p) => ({ ...p, customCategory: e.target.value }))}
                      placeholder="Enter custom category..."
                      className="mt-2 w-full px-3 py-2 rounded-xl bg-admin-bg border border-admin-border text-sm focus:outline-none focus:border-admin-accent"
                    />
                  )}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-admin-secondary mb-1">Date</label>
                  <input
                    type="date"
                    value={form.announcement_date}
                    onChange={(e) => setForm((p) => ({ ...p, announcement_date: e.target.value }))}
                    className="w-full px-3 py-2.5 rounded-xl bg-admin-bg border border-admin-border text-sm focus:outline-none focus:border-admin-accent"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-admin-secondary mb-1">Expires (Optional)</label>
                  <input
                    type="date"
                    value={form.expires_at}
                    onChange={(e) => setForm((p) => ({ ...p, expires_at: e.target.value }))}
                    className="w-full px-3 py-2.5 rounded-xl bg-admin-bg border border-admin-border text-sm focus:outline-none focus:border-admin-accent"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-admin-secondary mb-1">Message</label>
                <textarea
                  rows={4}
                  required
                  value={form.message}
                  onChange={(e) => setForm((p) => ({ ...p, message: e.target.value }))}
                  placeholder="Write announcement details for employees..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-admin-bg border border-admin-border text-sm focus:outline-none focus:border-admin-accent"
                />
              </div>

              {!editing && (
                <label className="flex items-center gap-2 text-xs text-admin-secondary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.send_push}
                    onChange={(e) => setForm((p) => ({ ...p, send_push: e.target.checked }))}
                    className="rounded"
                  />
                  <FiBell size={13} className="text-admin-accent" />
                  Send instant mobile push notification to all active employees
                </label>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-admin-bg border border-admin-border text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="flex items-center gap-1.5 px-5 py-2 rounded-xl bg-admin-accent text-white text-xs font-semibold disabled:opacity-50"
                >
                  <FiCheckCircle size={14} />
                  {editing ? 'Save Changes' : 'Publish Announcement'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
