import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  StyleSheet,
  TouchableWithoutFeedback,
  ScrollView,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { formatDateDMY, toYMD } from '../../utils/dateUtils';
import Button from './Button';

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const MONTHS_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];
const MONTHS_FULL = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function parseYMDParts(str) {
  if (!str || typeof str !== 'string') return null;
  const m = str.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  return { year: Number(m[1]), month: Number(m[2]) - 1, day: Number(m[3]) };
}

export default function DatePickerField({
  label,
  value,
  onChange,
  minDate,
  maxDate,
  placeholder = 'DD-MM-YYYY',
  stepByStep = false,
  style,
}) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const [pickerMode, setPickerMode] = useState('date'); // 'date' | 'year' | 'month' | 'ym'

  const todayYmd = toYMD(new Date());
  const parsedVal = parseYMDParts(value) || parseYMDParts(todayYmd);

  const [viewYear, setViewYear] = useState(parsedVal.year);
  const [viewMonth, setViewMonth] = useState(parsedVal.month);

  useEffect(() => {
    if (open) {
      const p = parseYMDParts(value) || parseYMDParts(todayYmd);
      setViewYear(p.year);
      setViewMonth(p.month);
      setPickerMode(stepByStep ? 'year' : 'date');
    }
  }, [open, value, todayYmd, stepByStep]);

  const cells = useMemo(() => {
    const firstDayOfWeek = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const items = [];
    for (let i = 0; i < firstDayOfWeek; i++) {
      items.push({ empty: true, key: `e-${i}` });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const ymd = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const isDisabled =
        (minDate && ymd < minDate) || (maxDate && ymd > maxDate);
      items.push({
        empty: false,
        day: d,
        ymd,
        isSelected: value === ymd,
        isToday: todayYmd === ymd,
        isDisabled,
        key: ymd,
      });
    }
    return items;
  }, [viewYear, viewMonth, value, todayYmd, minDate, maxDate]);

  const yearsList = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const minY = minDate ? parseYMDParts(minDate)?.year || currentYear - 5 : 1950;
    const maxY = maxDate ? parseYMDParts(maxDate)?.year || currentYear : currentYear + 5;
    const arr = [];
    for (let y = minY; y <= maxY; y++) {
      arr.push(y);
    }
    return arr;
  }, [minDate, maxDate]);

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const displayStr = value ? formatDateDMY(value) : '';

  return (
    <View style={[styles.wrap, style]}>
      {!!label && (
        <Text style={[styles.label, { color: colors.textSecondary }]}>{label}</Text>
      )}
      <TouchableOpacity
        activeOpacity={0.75}
        onPress={() => setOpen(true)}
        style={[
          styles.fieldBtn,
          {
            backgroundColor: colors.inputBg,
            borderColor: colors.borderDark,
          },
        ]}
      >
        <Text
          style={[
            styles.fieldText,
            { color: displayStr ? colors.textPrimary : colors.textMuted },
          ]}
        >
          {displayStr || placeholder}
        </Text>
        <View style={[styles.iconBadge, { backgroundColor: colors.primaryBlueLight }]}>
          <Feather name="calendar" size={15} color={colors.primaryBlue} />
        </View>
      </TouchableOpacity>

      <Modal
        visible={open}
        transparent
        statusBarTranslucent
        animationType="fade"
        onRequestClose={() => setOpen(false)}
      >
        <TouchableWithoutFeedback onPress={() => setOpen(false)}>
          <View style={[styles.overlay, { backgroundColor: colors.overlay }]}>
            <TouchableWithoutFeedback onPress={() => {}}>
              <View
                style={[
                  styles.dialogCard,
                  { backgroundColor: colors.card, borderColor: colors.border },
                ]}
              >
                {/* Header */}
                <View style={[styles.calHeader, { borderBottomColor: colors.borderSubtle }]}>
                  <TouchableOpacity
                    onPress={goPrevMonth}
                    style={[styles.arrowBtn, { backgroundColor: colors.cardElevated, borderColor: colors.border }]}
                  >
                    <Feather name="chevron-left" size={16} color={colors.textPrimary} />
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => setPickerMode((m) => (m === 'date' ? (stepByStep ? 'year' : 'ym') : 'date'))}
                    style={[styles.monthYearBtn, { backgroundColor: colors.primaryBlueLight, borderColor: colors.primaryBlueBorder }]}
                  >
                    <Text style={[styles.monthYearText, { color: colors.primaryBlue }]}>
                      {pickerMode === 'year'
                        ? 'Select Year'
                        : pickerMode === 'month'
                        ? `Select Month (${viewYear})`
                        : `${MONTHS_FULL[viewMonth]} ${viewYear}`}
                    </Text>
                    <Feather
                      name={pickerMode !== 'date' ? 'chevron-up' : 'chevron-down'}
                      size={14}
                      color={colors.primaryBlue}
                    />
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={goNextMonth}
                    style={[styles.arrowBtn, { backgroundColor: colors.cardElevated, borderColor: colors.border }]}
                  >
                    <Feather name="chevron-right" size={16} color={colors.textPrimary} />
                  </TouchableOpacity>
                </View>

                {pickerMode === 'year' ? (
                  <View style={styles.ymPickerWrap}>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: colors.textSecondary, marginBottom: 8, textAlign: 'center' }}>
                      Step 1: Choose Year
                    </Text>
                    <ScrollView style={{ maxHeight: 220 }} showsVerticalScrollIndicator={false}>
                      <View style={styles.monthGrid}>
                        {[...yearsList].reverse().map((yr) => {
                          const active = yr === viewYear;
                          return (
                            <TouchableOpacity
                              key={yr}
                              onPress={() => {
                                setViewYear(yr);
                                setPickerMode('month');
                              }}
                              style={[
                                styles.ymCell,
                                {
                                  backgroundColor: active ? '#E0F2FE' : colors.cardElevated,
                                  borderColor: active ? '#7DD3FC' : colors.border,
                                },
                              ]}
                            >
                              <Text style={{ fontSize: 12.5, fontWeight: active ? '700' : '600', color: active ? '#0369A1' : colors.textPrimary }}>
                                {yr}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    </ScrollView>
                  </View>
                ) : pickerMode === 'month' ? (
                  <View style={styles.ymPickerWrap}>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: colors.textSecondary, marginBottom: 8, textAlign: 'center' }}>
                      Step 2: Choose Month ({viewYear})
                    </Text>
                    <View style={styles.monthGrid}>
                      {MONTHS_SHORT.map((mName, idx) => {
                        const active = idx === viewMonth;
                        return (
                          <TouchableOpacity
                            key={mName}
                            onPress={() => {
                              setViewMonth(idx);
                              setPickerMode('date');
                            }}
                            style={[
                              styles.ymCell,
                              {
                                backgroundColor: active ? '#E0F2FE' : colors.cardElevated,
                                borderColor: active ? '#7DD3FC' : colors.border,
                              },
                            ]}
                          >
                            <Text style={{ fontSize: 12.5, fontWeight: active ? '700' : '600', color: active ? '#0369A1' : colors.textPrimary }}>
                              {mName}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                ) : pickerMode === 'ym' ? (
                  <View style={styles.ymPickerWrap}>
                    <View style={styles.monthGrid}>
                      {MONTHS_SHORT.map((mName, idx) => {
                        const active = idx === viewMonth;
                        return (
                          <TouchableOpacity
                            key={mName}
                            onPress={() => {
                              setViewMonth(idx);
                              setPickerMode('date');
                            }}
                            style={[
                              styles.ymCell,
                              {
                                backgroundColor: active ? '#E2E8F0' : colors.cardElevated,
                                borderColor: active ? '#94A3B8' : colors.border,
                              },
                            ]}
                          >
                            <Text style={{ fontSize: 12, fontWeight: active ? '700' : '600', color: active ? '#0F172A' : colors.textPrimary }}>
                              {mName}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                    <ScrollView style={{ maxHeight: 150, marginTop: 10 }} showsVerticalScrollIndicator={false}>
                      <View style={styles.monthGrid}>
                        {yearsList.map((yr) => {
                          const active = yr === viewYear;
                          return (
                            <TouchableOpacity
                              key={yr}
                              onPress={() => {
                                setViewYear(yr);
                                setPickerMode('date');
                              }}
                              style={[
                                styles.ymCell,
                                {
                                  backgroundColor: active ? '#E2E8F0' : colors.cardElevated,
                                  borderColor: active ? '#94A3B8' : colors.border,
                                },
                              ]}
                            >
                              <Text style={{ fontSize: 12, fontWeight: active ? '700' : '600', color: active ? '#0F172A' : colors.textPrimary }}>
                                {yr}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    </ScrollView>
                  </View>
                ) : (
                  <View style={styles.gridSection}>
                    <View style={styles.weekRow}>
                      {WEEKDAYS.map((w, idx) => (
                        <Text
                          key={w}
                          style={[
                            styles.weekText,
                            { color: idx === 0 ? colors.warning : colors.textSecondary },
                          ]}
                        >
                          {w}
                        </Text>
                      ))}
                    </View>

                    <View style={styles.daysGrid}>
                      {cells.map((c) => {
                        if (c.empty) {
                          return <View key={c.key} style={styles.dayCell} />;
                        }
                        return (
                          <TouchableOpacity
                            key={c.key}
                            disabled={c.isDisabled}
                            onPress={() => {
                              onChange(c.ymd);
                              setOpen(false);
                            }}
                            style={[
                              styles.dayCell,
                              {
                                backgroundColor: c.isSelected
                                  ? colors.primary
                                  : c.isToday
                                  ? colors.primaryBlueLight
                                  : 'transparent',
                                borderColor: c.isToday && !c.isSelected ? colors.primaryBlueBorder : 'transparent',
                                borderWidth: c.isToday && !c.isSelected ? 1 : 0,
                                opacity: c.isDisabled ? 0.32 : 1,
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.dayNum,
                                {
                                  color: c.isSelected
                                    ? '#FFFFFF'
                                    : c.isToday
                                    ? colors.primaryBlue
                                    : colors.textPrimary,
                                  fontWeight: c.isSelected || c.isToday ? '700' : '500',
                                },
                              ]}
                            >
                              {c.day}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                )}

                <View style={[styles.footer, { borderTopColor: colors.borderSubtle }]}>
                  <Button
                    title="Cancel"
                    variant="outline"
                    size="sm"
                    onPress={() => setOpen(false)}
                    style={{ width: '100%' }}
                  />
                </View>
              </View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 11 },
  label: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 5,
  },
  fieldBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    paddingLeft: 12,
    paddingRight: 8,
  },
  fieldText: {
    fontSize: 14,
    fontWeight: '500',
  },
  iconBadge: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  dialogCard: {
    width: '100%',
    maxWidth: 350,
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
    elevation: 0,
  },
  calHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    borderBottomWidth: 1,
  },
  arrowBtn: {
    width: 34,
    height: 34,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthYearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9,
    borderWidth: 1,
  },
  monthYearText: { fontSize: 13.5, fontWeight: '700' },
  ymPickerWrap: { padding: 14 },
  monthGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
  },
  ymCell: {
    width: '22.5%',
    paddingVertical: 9,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
  },
  gridSection: { padding: 14 },
  weekRow: {
    flexDirection: 'row',
    marginBottom: 8,
  },
  weekText: {
    width: '14.2857%',
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '700',
  },
  daysGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dayCell: {
    width: '14.2857%',
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 2,
  },
  dayNum: { fontSize: 13 },
  footer: {
    padding: 12,
    borderTopWidth: 1,
  },
});
