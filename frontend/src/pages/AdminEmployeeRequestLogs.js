import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Sidebar from '../components/Sidebar';
import api from '../services/api';
import { FiArrowLeft, FiClock, FiRefreshCw, FiFileText } from 'react-icons/fi';

export default function AdminEmployeeRequestLogs() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const requestId = searchParams.get('request_id') || '';
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchLogs = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.get('/profile-update-requests/logs/all', {
        params: requestId ? { request_id: requestId } : {}
      });
      if (res.data?.success) {
        setLogs(res.data.logs || []);
      }
    } catch (err) {
      console.error('Failed to load request logs:', err);
    } finally {
      setLoading(false);
    }
  }, [requestId]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const renderDiffKeys = (oldObj, newObj) => {
    const keys = Array.from(
      new Set([...Object.keys(oldObj || {}), ...Object.keys(newObj || {})])
    );
    if (keys.length === 0) return null;
    return (
      <div className="mt-3 overflow-x-auto rounded-xl border border-admin-border">
        <table className="w-full text-xs">
          <thead className="bg-admin-bg text-admin-muted uppercase">
            <tr>
              <th className="text-left px-3 py-2">Field</th>
              <th className="text-left px-3 py-2">Old Value</th>
              <th className="text-left px-3 py-2">Current / New Value</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-admin-border">
            {keys.map((k) => (
              <tr key={k}>
                <td className="px-3 py-2 font-medium">{k.replace(/_/g, ' ')}</td>
                <td className="px-3 py-2 text-rose-400 break-all">
                  {oldObj?.[k] !== undefined && oldObj?.[k] !== null && oldObj?.[k] !== ''
                    ? String(oldObj[k])
                    : '—'}
                </td>
                <td className="px-3 py-2 text-emerald-400 break-all">
                  {newObj?.[k] !== undefined && newObj?.[k] !== null && newObj?.[k] !== ''
                    ? String(newObj[k])
                    : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div className="flex h-screen bg-admin-bg text-admin-text">
      <Sidebar />
      <div className="flex-1 overflow-y-auto p-4 lg:p-8 pt-16 lg:pt-8">
        <div className="max-w-6xl mx-auto space-y-6">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <button
                onClick={() => navigate('/admin/employee-requests')}
                className="p-2 rounded-xl bg-admin-surface border border-admin-border hover:bg-admin-elevated"
              >
                <FiArrowLeft size={18} />
              </button>
              <div>
                <h1 className="text-2xl font-bold flex items-center gap-2">
                  <FiFileText className="text-admin-accent" />
                  Employee Request Audit Logs
                </h1>
                <p className="text-sm text-admin-secondary">
                  Old vs current profile details and full action timeline.
                </p>
              </div>
            </div>
            <button
              onClick={fetchLogs}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-admin-accent text-white text-sm font-medium"
            >
              <FiRefreshCw size={15} className={loading ? 'animate-spin' : ''} />
              Refresh
            </button>
          </div>

          {loading ? (
            <div className="text-center py-12 text-admin-secondary">Loading audit logs...</div>
          ) : logs.length === 0 ? (
            <div className="text-center py-12 bg-admin-surface rounded-2xl border border-admin-border text-admin-secondary">
              No log entries recorded yet.
            </div>
          ) : (
            <div className="space-y-4">
              {logs.map((log) => (
                <div
                  key={log.id}
                  className="bg-admin-surface border border-admin-border rounded-2xl p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="font-mono text-xs px-2.5 py-1 rounded-lg bg-admin-bg border border-admin-border">
                        {log.request_number || `#${log.request_id}`}
                      </span>
                      <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-admin-accent/15 text-admin-accent2">
                        {log.action}
                      </span>
                      <span className="text-sm font-semibold">
                        {log.employee_name || log.employee_id}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-admin-muted">
                      <FiClock size={13} />
                      {new Date(log.created_at).toLocaleString()}
                    </div>
                  </div>
                  <p className="text-xs text-admin-secondary mt-2">
                    Actor: <strong>{log.actor_name || log.actor_id || log.actor_type}</strong> ({log.actor_type})
                    {log.notes ? ` — ${log.notes}` : ''}
                  </p>
                  {renderDiffKeys(log.old_data, log.new_data)}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
