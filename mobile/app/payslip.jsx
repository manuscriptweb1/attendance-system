import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  Platform,
  Share,
  ActivityIndicator,
} from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { openSavedPdfUri, savePdfToDownloads } from '../utils/filePermissions';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { API_URL, getMyPayslip, getMyPayslipDownloadToken } from '../services/api';
import { useTheme } from '../context/ThemeContext';
import { useDialog } from '../context/DialogContext';
import Card from '../components/ui/Card';
import Button from '../components/ui/Button';
import Skeleton from '../components/ui/Skeleton';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function formatINR(val) {
  const num = Number(val || 0);
  return `₹${num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default function PayslipScreen() {
  const params = useLocalSearchParams();
  const router = useRouter();
  const { colors } = useTheme();
  const { showAlert } = useDialog();

  const currentNow = useMemo(() => new Date(), []);
  const currentMonth = currentNow.getMonth() + 1;
  const currentYear = currentNow.getFullYear();

  const paramMonth = Number(params.month);
  const paramYear = Number(params.year);
  const hasValidParams =
    Number.isInteger(paramMonth) &&
    paramMonth >= 1 &&
    paramMonth <= 12 &&
    Number.isInteger(paramYear) &&
    paramYear >= 2000;

  // Default to passed month/year or last month
  const initialMY = useMemo(() => {
    if (hasValidParams) {
      return { month: paramMonth, year: paramYear };
    }
    let m = currentMonth - 1;
    let y = currentYear;
    if (m === 0) {
      m = 12;
      y -= 1;
    }
    return { month: m, year: y };
  }, [currentMonth, currentYear, hasValidParams, paramMonth, paramYear]);

  const [month, setMonth] = useState(initialMY.month);
  const [year, setYear] = useState(initialMY.year);

  useEffect(() => {
    if (hasValidParams) {
      setMonth(paramMonth);
      setYear(paramYear);
    }
  }, [hasValidParams, paramMonth, paramYear]);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [payslipRes, setPayslipRes] = useState(null);

  const loadPayslip = useCallback(async (m, y) => {
    try {
      setLoading(true);
      const res = await getMyPayslip(m, y);
      setPayslipRes(res.data || null);
    } catch (err) {
      setPayslipRes({
        success: false,
        available: false,
        message: err.response?.data?.message || 'Unable to load payslip right now.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPayslip(month, year);
  }, [month, year, loadPayslip]);

  const goPrevMonth = () => {
    if (month === 1) {
      setMonth(12);
      setYear((y) => y - 1);
    } else {
      setMonth((m) => m - 1);
    }
  };

  const isAtCurrentMonth = year === currentYear && month === currentMonth;

  const goNextMonth = () => {
    if (isAtCurrentMonth) return;
    if (month === 12) {
      setMonth(1);
      setYear((y) => y + 1);
    } else {
      setMonth((m) => m + 1);
    }
  };

  const handleDownload = async () => {
    try {
      setDownloading(true);
      const res = await getMyPayslipDownloadToken(month, year);
      const token = res.data?.token;
      if (!token) {
        showAlert({ type: 'error', title: 'Download Failed', message: 'Could not generate download link.' });
        return;
      }
      const empCode = emp?.employee_code || 'employee';
      const fileName = `payslip_${empCode}_${MONTH_NAMES[month - 1]}_${year}_signed.pdf`;
      const url = `${API_URL}/mobile/payslip/download?token=${encodeURIComponent(token)}`;
      const localUri = `${FileSystem.documentDirectory}${fileName}`;

      const downloadRes = await FileSystem.downloadAsync(url, localUri);
      if (downloadRes.status !== 200) {
        showAlert({ type: 'error', title: 'Download Failed', message: 'Server returned an error while downloading PDF.' });
        return;
      }

      if (Platform.OS === 'android') {
        const base64Data = await FileSystem.readAsStringAsync(downloadRes.uri, {
          encoding: FileSystem.EncodingType.Base64,
        });

        if (!base64Data || !base64Data.startsWith('JVBERi0')) {
          showAlert({
            type: 'error',
            title: 'Invalid PDF File',
            message: 'The server did not return a valid PDF document. Please try again.',
          });
          return;
        }

        const saveResult = await savePdfToDownloads(fileName, base64Data);
        if (saveResult.saved) {
          const opened = await openSavedPdfUri(saveResult.uri);
          if (!opened) {
            showAlert({
              type: 'success',
              title: 'Payslip Saved',
              message: `${fileName} saved to your Downloads folder.`,
            });
          }
          return;
        }
        if (saveResult.needsNativeUpdate) {
          showAlert({
            type: 'info',
            title: 'App Update Required',
            message: 'Please install the latest app APK from /mobile/app to save and open payslips directly in Downloads.',
          });
        }
        return;
      }

      // iOS: native in-app share/save sheet
      await Share.share({
        url: downloadRes.uri,
        title: fileName,
        message: `${MONTH_NAMES[month - 1]} ${year} Signed Payslip`,
      });
    } catch (err) {
      showAlert({
        type: 'error',
        title: 'Download Failed',
        message: err.response?.data?.message || err.message || 'Unable to download payslip PDF.',
      });
    } finally {
      setDownloading(false);
    }
  };

  const emp = payslipRes?.employee;
  const pay = payslipRes?.payroll;
  const company = payslipRes?.company;
  const sigUri = payslipRes?.signatureDataUri;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      {/* Top Header */}
      <View style={[styles.topBar, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={[styles.backBtn, { backgroundColor: colors.background, borderColor: colors.border }]}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Feather name="arrow-left" size={18} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.topTitle, { color: colors.text }]}>Monthly Payslip</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Month / Year Switcher */}
        <Card style={{ marginBottom: 14 }}>
          <View style={styles.monthSwitcher}>
            <TouchableOpacity
              onPress={goPrevMonth}
              style={[styles.monthArrow, { backgroundColor: '#F1F5F9', borderColor: '#CBD5E1' }]}
            >
              <Feather name="chevron-left" size={18} color="#0F172A" />
            </TouchableOpacity>
            <View style={{ alignItems: 'center' }}>
              <Text style={[styles.monthLabel, { color: colors.text }]}>
                {MONTH_NAMES[month - 1]} {year}
              </Text>
              <Text style={{ fontSize: 11, color: colors.textMuted, marginTop: 2 }}>
                Select month to view payslip
              </Text>
            </View>
            <TouchableOpacity
              onPress={goNextMonth}
              disabled={isAtCurrentMonth}
              style={[
                styles.monthArrow,
                {
                  backgroundColor: isAtCurrentMonth ? colors.background : '#F1F5F9',
                  borderColor: colors.border,
                  opacity: isAtCurrentMonth ? 0.4 : 1,
                },
              ]}
            >
              <Feather name="chevron-right" size={18} color="#0F172A" />
            </TouchableOpacity>
          </View>
        </Card>

        {loading ? (
          <View style={{ gap: 12 }}>
            <Skeleton height={120} borderRadius={14} />
            <Skeleton height={220} borderRadius={14} />
          </View>
        ) : !payslipRes?.available ? (
          <Card style={{ alignItems: 'center', paddingVertical: 36, paddingHorizontal: 20 }}>
            <View style={[styles.emptyIconWrap, { backgroundColor: '#F1F5F9' }]}>
              <Feather name="file-text" size={28} color="#64748B" />
            </View>
            <Text style={[styles.emptyTitle, { color: colors.text }]}>Payslip Not Available</Text>
            <Text style={[styles.emptyMsg, { color: colors.textSecondary }]}>
              {payslipRes?.message || `Your payslip for ${MONTH_NAMES[month - 1]} ${year} is not calculated and marked as Paid yet.`}
            </Text>
          </Card>
        ) : (
          <>
            {/* Payslip Preview Card (with Signature) */}
            <Card style={{ marginBottom: 14 }}>
              <View style={[styles.companyHeader, { borderBottomColor: colors.border }]}>
                <View style={styles.companyBrandRow}>
                  <Image
                    source={company?.logo_url ? { uri: company.logo_url } : require('../assets/brand-logo.png')}
                    style={styles.companyLogo}
                    resizeMode="contain"
                  />
                  <Text style={[styles.companyName, { color: colors.text }]}>
                    {company?.name || 'Manuscript Technomedia LLP'}
                  </Text>
                </View>
                <Text style={{ fontSize: 12, color: colors.textSecondary, marginTop: 2 }}>
                  Payslip for {MONTH_NAMES[month - 1]} {year}
                </Text>
                <View style={styles.paidBadge}>
                  <Text style={styles.paidBadgeText}>PAID</Text>
                </View>
              </View>

              {/* Employee Info */}
              <View style={styles.infoGrid}>
                <View style={styles.infoCol}>
                  <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Employee</Text>
                  <Text style={[styles.infoVal, { color: colors.text }]}>{emp?.name}</Text>
                  <Text style={{ fontSize: 11, color: colors.textSecondary }}>{emp?.employee_code}</Text>
                </View>
                <View style={styles.infoCol}>
                  <Text style={[styles.infoLabel, { color: colors.textMuted }]}>Department / Role</Text>
                  <Text style={[styles.infoVal, { color: colors.text }]}>{emp?.department}</Text>
                  <Text style={{ fontSize: 11, color: colors.textSecondary }}>{emp?.designation}</Text>
                </View>
              </View>

              {/* Attendance Summary */}
              <View style={[styles.daysRow, { backgroundColor: '#F8FAFC', borderColor: colors.border }]}>
                <View style={styles.dayBox}>
                  <Text style={styles.dayNum}>{pay?.total_days}</Text>
                  <Text style={styles.dayLbl}>Total</Text>
                </View>
                <View style={styles.dayBox}>
                  <Text style={styles.dayNum}>{pay?.work_days}</Text>
                  <Text style={styles.dayLbl}>Work</Text>
                </View>
                <View style={styles.dayBox}>
                  <Text style={styles.dayNum}>{pay?.paid_days}</Text>
                  <Text style={styles.dayLbl}>Paid</Text>
                </View>
                <View style={styles.dayBox}>
                  <Text style={styles.dayNum}>{pay?.absent_days}</Text>
                  <Text style={styles.dayLbl}>Absent</Text>
                </View>
              </View>

              {/* Earnings */}
              <Text style={[styles.sectionHead, { color: colors.text }]}>Earnings</Text>
              <View style={styles.lineRow}>
                <Text style={[styles.lineLabel, { color: colors.textSecondary }]}>Basic Salary</Text>
                <Text style={[styles.lineVal, { color: colors.text }]}>{formatINR(pay?.basic)}</Text>
              </View>
              <View style={styles.lineRow}>
                <Text style={[styles.lineLabel, { color: colors.textSecondary }]}>HRA</Text>
                <Text style={[styles.lineVal, { color: colors.text }]}>{formatINR(pay?.hra)}</Text>
              </View>
              <View style={styles.lineRow}>
                <Text style={[styles.lineLabel, { color: colors.textSecondary }]}>Special Allowance</Text>
                <Text style={[styles.lineVal, { color: colors.text }]}>{formatINR(pay?.special_allowance)}</Text>
              </View>
              <View style={[styles.lineRow, styles.totalRow, { borderTopColor: colors.border }]}>
                <Text style={[styles.totalLabel, { color: colors.text }]}>Gross Earnings</Text>
                <Text style={[styles.totalVal, { color: colors.text }]}>{formatINR(pay?.gross_earnings)}</Text>
              </View>

              {/* Deductions */}
              <Text style={[styles.sectionHead, { color: colors.text, marginTop: 14 }]}>Deductions</Text>
              <View style={styles.lineRow}>
                <Text style={[styles.lineLabel, { color: colors.textSecondary }]}>Loss of Pay (LOP)</Text>
                <Text style={[styles.lineVal, { color: colors.text }]}>{formatINR(pay?.lop_amount)}</Text>
              </View>
              <View style={styles.lineRow}>
                <Text style={[styles.lineLabel, { color: colors.textSecondary }]}>Professional Tax</Text>
                <Text style={[styles.lineVal, { color: colors.text }]}>{formatINR(pay?.pt)}</Text>
              </View>
              <View style={styles.lineRow}>
                <Text style={[styles.lineLabel, { color: colors.textSecondary }]}>TDS</Text>
                <Text style={[styles.lineVal, { color: colors.text }]}>{formatINR(pay?.tds)}</Text>
              </View>
              <View style={styles.lineRow}>
                <Text style={[styles.lineLabel, { color: colors.textSecondary }]}>Staff Advance</Text>
                <Text style={[styles.lineVal, { color: colors.text }]}>{formatINR(pay?.staff_advance)}</Text>
              </View>
              <View style={[styles.lineRow, styles.totalRow, { borderTopColor: colors.border }]}>
                <Text style={[styles.totalLabel, { color: colors.text }]}>Total Deductions</Text>
                <Text style={[styles.totalVal, { color: colors.text }]}>{formatINR(pay?.total_deductions)}</Text>
              </View>

              {/* Net Payable */}
              <View style={styles.netBox}>
                <Text style={styles.netLabel}>Net Payable</Text>
                <Text style={styles.netVal}>{formatINR(pay?.net_payable)}</Text>
              </View>

              {/* Authorized Seal & Signature */}
              <View style={[styles.sigWrap, { borderTopColor: colors.border }]}>
                <View style={{ alignItems: 'center' }}>
                  {sigUri ? (
                    <Image source={{ uri: sigUri }} style={styles.sigImg} resizeMode="contain" />
                  ) : null}
                  <Text style={{ fontSize: 11, fontWeight: '700', color: colors.text, marginTop: 4, textAlign: 'center' }}>
                    Authorized Signatory
                  </Text>
                  <Text style={{ fontSize: 10, color: colors.textMuted, textAlign: 'center' }}>
                    {company?.name || 'Manuscript Technomedia LLP'}
                  </Text>
                </View>
              </View>
            </Card>

            <Button
              title="Download Signed Payslip (PDF)"
              loadingText="Downloading..."
              onPress={handleDownload}
              loading={downloading}
              disabled={downloading}
              style={{ backgroundColor: '#16A34A', marginBottom: 20 }}
            />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topTitle: { fontSize: 17, fontWeight: '800' },
  companyBrandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    marginBottom: 4,
  },
  companyLogo: {
    width: 30,
    height: 30,
    borderRadius: 7,
  },
  scrollContent: { padding: 16, paddingBottom: 40 },
  monthSwitcher: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  monthArrow: {
    width: 38,
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthLabel: { fontSize: 16, fontWeight: '800' },
  emptyIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyTitle: { fontSize: 16, fontWeight: '800', marginBottom: 6 },
  emptyMsg: { fontSize: 13, textAlign: 'center', lineHeight: 20 },
  companyHeader: {
    alignItems: 'center',
    paddingBottom: 12,
    marginBottom: 12,
    borderBottomWidth: 1,
  },
  companyName: { fontSize: 16, fontWeight: '800', flexShrink: 1 },
  paidBadge: {
    marginTop: 6,
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 10,
  },
  paidBadgeText: { fontSize: 11, fontWeight: '800', color: '#15803D' },
  infoGrid: { flexDirection: 'row', gap: 12, marginBottom: 12 },
  infoCol: { flex: 1 },
  infoLabel: { fontSize: 11, fontWeight: '600' },
  infoVal: { fontSize: 13, fontWeight: '700', marginTop: 2 },
  daysRow: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 8,
    marginBottom: 14,
  },
  dayBox: { flex: 1, alignItems: 'center' },
  dayNum: { fontSize: 14, fontWeight: '800', color: '#0F172A' },
  dayLbl: { fontSize: 11, color: '#64748B', marginTop: 1 },
  sectionHead: { fontSize: 13, fontWeight: '800', marginBottom: 6 },
  lineRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
  },
  lineLabel: { fontSize: 12.5, flex: 1, flexShrink: 1 },
  lineVal: { fontSize: 12.5, fontWeight: '600', flexShrink: 0 },
  totalRow: { borderTopWidth: 1, marginTop: 4, paddingTop: 6 },
  totalLabel: { fontSize: 13, fontWeight: '700' },
  totalVal: { fontSize: 13, fontWeight: '800' },
  netBox: {
    marginTop: 14,
    backgroundColor: '#ECFDF5',
    borderRadius: 12,
    padding: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  netLabel: { fontSize: 14, fontWeight: '800', color: '#065F46' },
  netVal: { fontSize: 17, fontWeight: '900', color: '#059669' },
  sigWrap: {
    marginTop: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    alignItems: 'center',
  },
  sigImg: { width: 120, height: 70 },
});
