import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  FiCheck,
  FiCopy,
  FiDownload,
  FiShield,
  FiSmartphone,
} from 'react-icons/fi';

const APK_PATH = '/downloads/mtm-attendance.apk';
const INFO_PATH = '/downloads/app-info.json';

const MobileAppDownload = () => {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [appInfo, setAppInfo] = useState(null);
  const [copied, setCopied] = useState(false);

  const downloadUrl = useMemo(() => {
    const origin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://hr.mstm.app';
    return `${origin}${APK_PATH}`;
  }, []);

  useEffect(() => {
    let active = true;

    QRCode.toDataURL(downloadUrl, {
      width: 280,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });

    fetch(`${INFO_PATH}?t=${Date.now()}`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data) setAppInfo(data);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [downloadUrl]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(downloadUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-indigo-50 flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-xl border border-slate-200/80 overflow-hidden">
        <div className="bg-gradient-to-r from-indigo-600 to-blue-600 px-6 py-6 text-white text-center">
          <div className="w-12 h-12 rounded-2xl bg-white/15 backdrop-blur flex items-center justify-center mx-auto mb-3">
            <FiSmartphone className="w-6 h-6 text-white" />
          </div>
          <h1 className="text-xl font-bold tracking-tight">
            {appInfo?.appName || 'MTM Attendance'}
          </h1>
          <p className="text-indigo-100 text-xs mt-1">
            Official Android App • Scan QR to download directly
          </p>
        </div>

        <div className="p-6 flex flex-col items-center">
          <div className="bg-white p-4 rounded-2xl border-2 border-slate-100 shadow-sm">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt="Scan to download MTM Attendance APK"
                className="w-56 h-56 block"
              />
            ) : (
              <div className="w-56 h-56 flex items-center justify-center text-xs text-slate-400">
                Generating QR code...
              </div>
            )}
          </div>

          <p className="text-xs text-slate-500 text-center mt-3">
            Point your Android phone camera at this QR code to start downloading immediately.
          </p>

          {appInfo && (
            <div className="w-full mt-4 grid grid-cols-3 gap-2 bg-slate-50 border border-slate-200/70 rounded-xl p-3 text-center">
              <div>
                <div className="text-[11px] text-slate-400 uppercase font-semibold">Version</div>
                <div className="text-xs font-bold text-slate-800 mt-0.5">
                  v{appInfo.versionName || '1.0.0'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400 uppercase font-semibold">Size</div>
                <div className="text-xs font-bold text-slate-800 mt-0.5">
                  {appInfo.fileSizeMB ? `${appInfo.fileSizeMB} MB` : '—'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400 uppercase font-semibold">Updated</div>
                <div className="text-xs font-bold text-slate-800 mt-0.5">
                  {appInfo.builtAt ? String(appInfo.builtAt).split(' ')[0] : 'Latest'}
                </div>
              </div>
            </div>
          )}

          <div className="w-full mt-5 flex gap-2">
            <a
              href={APK_PATH}
              download="MTM-Attendance.apk"
              className="flex-1 inline-flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm py-3 px-4 rounded-xl transition shadow-sm"
            >
              <FiDownload className="w-4 h-4" />
              Download APK
            </a>
            <button
              type="button"
              onClick={handleCopy}
              title="Copy direct APK link"
              className="inline-flex items-center justify-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium text-xs px-3.5 rounded-xl transition"
            >
              {copied ? <FiCheck className="w-4 h-4 text-emerald-600" /> : <FiCopy className="w-4 h-4" />}
              {copied ? 'Copied' : 'Link'}
            </button>
          </div>

          <div className="w-full mt-5 bg-amber-50/70 border border-amber-200/70 rounded-xl p-3.5 text-left">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-900 mb-1.5">
              <FiShield className="w-3.5 h-3.5 text-amber-600" />
              Quick Install Steps
            </div>
            <ol className="text-xs text-amber-900/80 space-y-1 list-decimal list-inside">
              <li>Scan the QR code or tap <strong>Download APK</strong>.</li>
              <li>Open the downloaded <code>MTM-Attendance.apk</code> file.</li>
              <li>If prompted, allow <strong>Install unknown apps</strong> for your browser and tap <strong>Install</strong>.</li>
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
};

export default MobileAppDownload;
