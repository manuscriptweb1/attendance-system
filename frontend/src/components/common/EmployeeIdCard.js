import React, { useState, useRef } from 'react';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import {
  FiRotateCw,
  FiDownload,
  FiCreditCard,
  FiAlertCircle,
  FiClock,
  FiSmartphone,
  FiLoader
} from 'react-icons/fi';
import resolveStorageUrl from '../../utils/storageUrl';

function getDynamicFontSize(text, { maxPx = 15, minPx = 8, charsPerLine = 22, maxLines = 2 } = {}) {
  const s = String(text || '').trim();
  if (!s) return maxPx;
  const longestWord = Math.max(...s.split(/\s+/).map((w) => w.length), 1);
  let size = maxPx;
  while (size > minPx) {
    const scale = size / maxPx;
    const effectiveCharsPerLine = Math.floor(charsPerLine / scale);
    const neededLines = Math.ceil(s.length / Math.max(effectiveCharsPerLine, 1));
    if (neededLines <= maxLines && longestWord <= effectiveCharsPerLine) {
      break;
    }
    size -= 0.5;
  }
  return size;
}

/**
 * Corporate Vertical (Portrait) Employee ID Card
 * Unified minimal 2D layout identical across Mobile App, Web Views, and PDF Download:
 * - Company logo + name + small address in header tinted with the logo's major color
 * - Zero top lanyard slot, zero inner card boxes, zero Card Type footer, zero visible Card Number
 * - Passport photo on pure #FFFFFF background inside a thin light frame
 * - Job position styled cleanly as typography directly beneath employee name (no badge pill)
 * - Centered presentation with forward clockwise flip on click
 */
const EmployeeIdCard = ({ idCard, mode = 'admin', employeeDbId = null, onToast = null }) => {
  const [flipSteps, setFlipSteps] = useState(0); // increments +1 on each click for continuous clockwise rotation
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [downloadingPng, setDownloadingPng] = useState(false);
  const frontCardRef = useRef(null);

  if (!idCard) return null;

  const isFlipped = flipSteps % 2 === 1;
  const isIssued = idCard.eligible && idCard.status === 'issued';
  const company = idCard.company || {};
  const emp = idCard.employee || {};
  const brandColor = /^#[0-9A-F]{6}$/i.test(company.primary_color || '') ? company.primary_color : '#0F172A';

  const handleClockwiseFlip = () => {
    setFlipSteps((prev) => prev + 1);
  };

  const handleDownloadPdf = async () => {
    if (!frontCardRef.current) return;
    setDownloadingPdf(true);
    try {
      if (isFlipped) {
        setFlipSteps((prev) => prev + 1);
        await new Promise((r) => setTimeout(r, 520));
      }
      const canvas = await html2canvas(frontCardRef.current, {
        scale: 3,
        useCORS: true,
        backgroundColor: '#FFFFFF'
      });
      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [54, 85.6] });
      pdf.addImage(imgData, 'PNG', 0, 0, 54, 85.6);
      pdf.save(`ID_Card_${emp.employee_id || 'employee'}.pdf`);
      onToast?.('Employee ID Card PDF downloaded.', 'success');
    } catch (err) {
      onToast?.('Failed to generate ID Card PDF.', 'error');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleDownloadPng = async () => {
    if (!frontCardRef.current) return;
    setDownloadingPng(true);
    try {
      if (isFlipped) {
        setFlipSteps((prev) => prev + 1);
        await new Promise((r) => setTimeout(r, 520));
      }
      const canvas = await html2canvas(frontCardRef.current, {
        scale: 3,
        useCORS: true,
        backgroundColor: '#FFFFFF'
      });
      const url = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `ID_Card_Front_${emp.employee_id || 'employee'}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      onToast?.('Front ID Card PNG downloaded.', 'success');
    } catch (err) {
      onToast?.('Failed to export PNG image.', 'error');
    } finally {
      setDownloadingPng(false);
    }
  };

  // Incomplete / Unissued state
  if (!isIssued) {
    if (mode === 'employee') {
      return (
        <div className="bg-white border border-rose-200 rounded-xl p-8 sm:p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto">
            <FiAlertCircle size={24} />
          </div>
          <h3 className="text-base font-bold text-slate-900">Employee ID Card Unavailable</h3>
          <p className="text-sm text-rose-700 font-medium max-w-md mx-auto leading-relaxed">
            {idCard.error_message || 'You have not completed the profile details. Please contact the HR department.'}
          </p>
        </div>
      );
    }

    const isBothPending = idCard.is_profile_incomplete || idCard.pending_badge === 'Details & ID Card Pending';
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <FiCreditCard size={16} className="text-amber-600" />
            <h3 className="text-sm font-bold text-slate-900">Employee ID Card</h3>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11px] font-bold border ${
              isBothPending
                ? 'bg-amber-50 text-amber-800 border-amber-200'
                : 'bg-indigo-50 text-indigo-800 border-indigo-200'
            }`}
          >
            <FiClock size={12} />
            <span>{idCard.pending_badge || 'ID Card Pending'}</span>
          </span>
        </div>

        <div className="flex flex-col items-center text-center py-4 space-y-4">
          <div className="w-[230px] h-[340px] rounded-xl border border-dashed border-slate-300 bg-slate-50 flex flex-col items-center justify-center p-5 text-center">
            <div className="w-12 h-12 rounded-xl bg-amber-100 border border-amber-200 text-amber-700 flex items-center justify-center mb-3">
              <FiAlertCircle size={22} />
            </div>
            <p className="text-xs font-bold text-slate-900">
              {idCard.pending_badge || 'ID Card Pending'}
            </p>
            <p className="text-[11px] text-slate-600 mt-1.5 leading-relaxed">
              {isBothPending
                ? 'Employee onboarding details and ID card are pending profile completion and HR verification.'
                : 'Employee profile is complete, but required ID card items are still missing.'}
            </p>
          </div>

          {Array.isArray(idCard.missing_fields) && idCard.missing_fields.length > 0 && (
            <div className="max-w-md w-full p-3.5 rounded-lg bg-amber-50 border border-amber-200 space-y-2">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-amber-900">
                Missing Requirements
              </span>
              <div className="flex flex-wrap justify-center gap-1.5">
                {idCard.missing_fields.map((field) => (
                  <span
                    key={field}
                    className="px-2 py-0.5 rounded-md bg-white border border-amber-200 text-amber-900 text-[11px] font-semibold"
                  >
                    {field}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  const companyNameSize = getDynamicFontSize(company.name, { maxPx: 14, minPx: 9.5, charsPerLine: 22, maxLines: 2 });
  const companyAddrSize = getDynamicFontSize(company.address, { maxPx: 8.5, minPx: 6.5, charsPerLine: 36, maxLines: 2 });
  const empNameSize = getDynamicFontSize(emp.name, { maxPx: 15.5, minPx: 10.5, charsPerLine: 20, maxLines: 2 });
  const empRoleSize = getDynamicFontSize(emp.job_role, { maxPx: 12.5, minPx: 9, charsPerLine: 24, maxLines: 2 });
  const empDeptSize = getDynamicFontSize(emp.department_name, { maxPx: 11, minPx: 8.5, charsPerLine: 20, maxLines: 1 });

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
      {/* Flat 2D Toolbar Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-slate-200">
        <div className="flex items-center gap-2">
          <FiCreditCard size={16} className="text-slate-800" />
          <h3 className="text-sm font-bold text-slate-900">Employee ID Card</h3>
          <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
            Active
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleClockwiseFlip}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 text-xs font-semibold transition-colors cursor-pointer"
          >
            <FiRotateCw size={13} />
            <span>{isFlipped ? 'Show Front Side' : 'Flip Card'}</span>
          </button>

          {mode === 'admin' && (
            <>
              <button
                type="button"
                onClick={handleDownloadPdf}
                disabled={downloadingPdf}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                {downloadingPdf ? <FiLoader size={13} className="animate-spin" /> : <FiDownload size={13} />}
                <span>{downloadingPdf ? 'Generating PDF...' : 'Download ID Card (PDF)'}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadPng}
                disabled={downloadingPng}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 disabled:opacity-50 text-slate-800 text-xs font-semibold transition-colors cursor-pointer"
              >
                {downloadingPng ? <FiLoader size={13} className="animate-spin" /> : <FiDownload size={13} />}
                <span>Front PNG</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Centered Portrait ID Card Stage */}
      <div className="flex flex-col items-center justify-center py-2 space-y-5">
        <div
          className="relative shrink-0 select-none"
          style={{ width: 276, height: 412, perspective: '1200px' }}
          onContextMenu={(e) => { if (mode === 'employee') e.preventDefault(); }}
        >
          <div
            onClick={handleClockwiseFlip}
            title="Click card to rotate clockwise"
            className="relative w-full h-full cursor-pointer transition-transform duration-500"
            style={{
              transformStyle: 'preserve-3d',
              transform: `rotateY(${flipSteps * 180}deg)`
            }}
          >
            {/* FRONT SIDE — Unified with Mobile & PDF (Zero slot, Logo major color, Black photo border, Plain job text, Flat rows) */}
            <div
              ref={frontCardRef}
              className="absolute inset-0 rounded-[14px] bg-white border border-slate-300 overflow-hidden flex flex-col justify-between"
              style={{ backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden' }}
            >
              {/* Company Brand Header */}
              <div
                className="px-3.5 pt-3.5 pb-3 text-center"
                style={{ backgroundColor: brandColor }}
              >
                {company.logo_url && (
                  <div className="w-8 h-8 rounded-lg bg-white p-1 mx-auto mb-1.5 flex items-center justify-center">
                    <img
                      src={resolveStorageUrl(company.logo_url)}
                      alt={company.name}
                      crossOrigin="anonymous"
                      className="w-full h-full object-contain"
                    />
                  </div>
                )}

                <h4
                  className="font-extrabold text-white leading-tight tracking-tight mx-auto"
                  style={{
                    fontSize: `${companyNameSize}px`,
                    wordBreak: 'normal',
                    overflowWrap: 'break-word'
                  }}
                >
                  {company.name}
                </h4>
                {company.address && (
                  <p
                    className="text-white/90 mt-1 leading-snug mx-auto"
                    style={{
                      fontSize: `${companyAddrSize}px`,
                      wordBreak: 'normal',
                      overflowWrap: 'break-word'
                    }}
                  >
                    {company.address}
                  </p>
                )}
              </div>

              {/* Clean Pure White Body */}
              <div className="flex-1 px-4 pt-4 pb-3 flex flex-col items-center justify-between bg-white">
                {/* Passport Photo Frame (Pure White Background + Normal Light Frame) */}
                <div className="w-[96px] h-[114px] rounded-lg bg-white border border-slate-300 overflow-hidden flex items-center justify-center">
                  {emp.profile_photo_url ? (
                    <img
                      src={resolveStorageUrl(emp.profile_photo_url)}
                      alt={emp.name}
                      crossOrigin="anonymous"
                      draggable={false}
                      className="w-full h-full object-cover bg-white"
                    />
                  ) : (
                    <div className="w-full h-full bg-white flex items-center justify-center text-slate-900 font-bold text-2xl">
                      {String(emp.name || 'E').charAt(0).toUpperCase()}
                    </div>
                  )}
                </div>

                {/* Employee Name & Job Role (Plain matching typography — no badge pill) */}
                <div className="text-center w-full mt-2 space-y-0.5">
                  <p
                    className="font-extrabold text-slate-900 leading-tight"
                    style={{ fontSize: `${empNameSize}px`, wordBreak: 'normal' }}
                  >
                    {emp.name}
                  </p>
                  <p
                    className="font-semibold text-slate-700 leading-snug"
                    style={{ fontSize: `${empRoleSize}px`, wordBreak: 'normal' }}
                  >
                    {emp.job_role}
                  </p>
                </div>

                {/* Borderless Hairline Key-Value Details (No inner gray box, no card type text, no card number) */}
                <div className="w-full pt-2.5 mt-2 border-t border-slate-200 space-y-1.5 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[9.5px] font-bold uppercase tracking-wider text-slate-500 shrink-0">
                      Employee ID
                    </span>
                    <span className="font-mono font-extrabold text-slate-900 text-right">
                      {emp.employee_id}
                    </span>
                  </div>
                  <div className="h-px bg-slate-100" />
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[9.5px] font-bold uppercase tracking-wider text-slate-500 shrink-0">
                      Department
                    </span>
                    <span
                      className="font-bold text-slate-900 text-right leading-tight"
                      style={{ fontSize: `${empDeptSize}px`, wordBreak: 'normal' }}
                    >
                      {emp.department_name || '—'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Clean Thin Bottom Accent Edge */}
              <div className="h-2 w-full" style={{ backgroundColor: brandColor }} />
            </div>

            {/* BACK SIDE (WEB: SAME LOGO HEADER + QR SECURITY NOTICE + ADDRESS & OFFICE PHONE) */}
            <div
              className="absolute inset-0 rounded-[14px] bg-white border border-slate-300 overflow-hidden flex flex-col justify-between"
              style={{
                backfaceVisibility: 'hidden',
                WebkitBackfaceVisibility: 'hidden',
                transform: 'rotateY(180deg)'
              }}
            >
              <div className="px-4 pt-3 pb-2.5 text-center text-white" style={{ backgroundColor: brandColor }}>
                {company.logo_url && (
                  <div className="w-7 h-7 rounded-md bg-white p-1 mx-auto mb-1 flex items-center justify-center">
                    <img
                      src={resolveStorageUrl(company.logo_url)}
                      alt={company.name}
                      crossOrigin="anonymous"
                      className="w-full h-full object-contain"
                    />
                  </div>
                )}
                <p className="text-xs font-extrabold leading-tight truncate">
                  {company.name}
                </p>
              </div>

              <div className="flex-1 px-5 py-4 flex flex-col items-center justify-between text-center bg-white">
                <div className="flex flex-col items-center space-y-2.5 my-auto">
                  <div className="w-12 h-12 rounded-xl bg-slate-100 border border-slate-200 text-slate-800 flex items-center justify-center">
                    <FiSmartphone size={22} />
                  </div>
                  <div className="space-y-1">
                    <span className="inline-block px-2.5 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-800 text-[10px] font-bold">
                      Attendance QR Protected
                    </span>
                    <p className="text-[11px] text-slate-600 leading-relaxed pt-1">
                      {mode === 'admin'
                        ? 'QR codes are hidden in browser previews. Click "Download ID Card (PDF)" to export both Front & Back sides with the Attendance QR.'
                        : 'For security, your Attendance QR code is available exclusively in the MTM Mobile App.'}
                    </p>
                  </div>
                  <p className="text-[11px] font-semibold text-slate-800 pt-1">
                    Emp ID: <span className="font-mono font-bold">{emp.employee_id}</span> &bull; Issued:{' '}
                    {idCard.issued_at ? new Date(idCard.issued_at).toLocaleDateString('en-IN') : 'Active'}
                  </p>
                </div>

                {/* Return Block with Address & Office Phone (No Card Number displayed) */}
                <div className="w-full pt-2.5 border-t border-slate-200 text-[10px] text-slate-600 space-y-0.5">
                  <p className="font-bold text-slate-900">
                    If found, please return to {company.name}
                  </p>
                  {company.address && (
                    <p className="leading-snug text-slate-600">{company.address}</p>
                  )}
                  {company.phone && (
                    <p className="font-bold text-slate-900 pt-0.5">
                      Office Phone: {company.phone}
                    </p>
                  )}
                </div>
              </div>

              <div className="h-2 w-full" style={{ backgroundColor: brandColor }} />
            </div>
          </div>
        </div>

        {/* Compact Centered Verification Footer (2D flat box, no Card Number displayed) */}
        <div className="w-full max-w-lg border border-slate-200 rounded-xl bg-slate-50 px-5 py-3 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div>
            <span className="text-[10px] font-bold uppercase text-slate-400 block">Employee ID</span>
            <span className="font-mono font-bold text-slate-900">{emp.employee_id}</span>
          </div>
          <div>
            <span className="text-[10px] font-bold uppercase text-slate-400 block">Company</span>
            <span className="font-semibold text-slate-900">{company.name}</span>
          </div>
          <div>
            <span className="text-[10px] font-bold uppercase text-slate-400 block">Issued Date</span>
            <span className="font-semibold text-slate-900">
              {idCard.issued_at ? new Date(idCard.issued_at).toLocaleDateString('en-IN') : 'Active'}
            </span>
          </div>
          <div>
            <span className="text-[10px] font-bold uppercase text-slate-400 block">Attendance QR</span>
            <span className="font-semibold text-emerald-700">Active</span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default EmployeeIdCard;
