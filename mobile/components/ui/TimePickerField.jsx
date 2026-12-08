import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  StyleSheet,
  TouchableWithoutFeedback,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { format24To12Hour } from '../../utils/formatTime';
import Button from './Button';

const HOURS_12 = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const QUICK_MINUTES = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];

function parse24ToParts(hhmm) {
  if (!hhmm || !String(hhmm).includes(':')) {
    return { hour12: 9, minute: 0, period: 'AM' };
  }
  const [hRaw, mRaw] = String(hhmm).split(':').map(Number);
  const h24 = Number.isFinite(hRaw) ? Math.min(23, Math.max(0, hRaw)) : 9;
  const minute = Number.isFinite(mRaw) ? Math.min(59, Math.max(0, mRaw)) : 0;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const hour12 = h24 % 12 || 12;
  return { hour12, minute, period };
}

function partsTo24(hour12, minute, period) {
  let h24 = hour12 % 12;
  if (period === 'PM') h24 += 12;
  return `${String(h24).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/**
 * 12-Hour Time Picker Field — Displays & lets employees select ONLY 12-hour AM/PM time,
 * while emitting clean 24-hour "HH:MM" values for backend validations.
 */
export default function TimePickerField({
  label,
  value,
  onChange,
  placeholder = 'Select time',
  style,
}) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);

  const initial = parse24ToParts(value);
  const [hour12, setHour12] = useState(initial.hour12);
  const [minute, setMinute] = useState(initial.minute);
  const [period, setPeriod] = useState(initial.period);

  useEffect(() => {
    if (open) {
      const p = parse24ToParts(value);
      setHour12(p.hour12);
      setMinute(p.minute);
      setPeriod(p.period);
    }
  }, [open, value]);

  const adjustMinute = (delta) => {
    setMinute((m) => (m + delta + 60) % 60);
  };

  const handleConfirm = () => {
    onChange(partsTo24(hour12, minute, period));
    setOpen(false);
  };

  const display12h = value ? format24To12Hour(value) : '';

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
            { color: display12h ? colors.textPrimary : colors.textMuted },
          ]}
          numberOfLines={1}
        >
          {display12h || placeholder}
        </Text>
        <View style={[styles.iconBadge, { backgroundColor: colors.primaryBlueLight }]}>
          <Feather name="clock" size={14} color={colors.primaryBlue} />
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
                {/* Live 12-Hour Preview & AM/PM Switch */}
                <View style={[styles.previewBar, { borderBottomColor: colors.borderSubtle }]}>
                  <View>
                    <Text style={[styles.previewTitle, { color: colors.textSecondary }]}>
                      Selected Time (12-Hour)
                    </Text>
                    <Text style={[styles.previewTime, { color: colors.textPrimary }]}>
                      {hour12}:{String(minute).padStart(2, '0')} {period}
                    </Text>
                  </View>

                  <View style={[styles.ampmWrap, { backgroundColor: colors.cardElevated, borderColor: colors.border }]}>
                    {['AM', 'PM'].map((p) => {
                      const active = period === p;
                      return (
                        <TouchableOpacity
                          key={p}
                          onPress={() => setPeriod(p)}
                          style={[
                            styles.ampmBtn,
                            active && { backgroundColor: colors.primary },
                          ]}
                        >
                          <Text
                            style={[
                              styles.ampmText,
                              { color: active ? '#FFFFFF' : colors.textSecondary },
                            ]}
                          >
                            {p}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                <View style={styles.pickerBody}>
                  {/* Hour 1-12 */}
                  <Text style={[styles.sectionSub, { color: colors.textSecondary }]}>
                    Hour
                  </Text>
                  <View style={styles.grid}>
                    {HOURS_12.map((h) => {
                      const active = hour12 === h;
                      return (
                        <TouchableOpacity
                          key={h}
                          onPress={() => setHour12(h)}
                          style={[
                            styles.cell,
                            {
                              backgroundColor: active ? colors.primary : colors.cardElevated,
                              borderColor: active ? colors.primary : colors.border,
                            },
                          ]}
                        >
                          <Text
                            style={{
                              fontSize: 13,
                              fontWeight: '700',
                              color: active ? '#FFFFFF' : colors.textPrimary,
                            }}
                          >
                            {h}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  {/* Minute 00-59 */}
                  <View style={styles.minHeaderRow}>
                    <Text style={[styles.sectionSub, { color: colors.textSecondary, marginBottom: 0 }]}>
                      Minute
                    </Text>
                    <View style={styles.fineStepRow}>
                      <TouchableOpacity
                        onPress={() => adjustMinute(-1)}
                        style={[styles.stepBtn, { backgroundColor: colors.cardElevated, borderColor: colors.border }]}
                      >
                        <Feather name="minus" size={13} color={colors.textPrimary} />
                      </TouchableOpacity>
                      <Text style={[styles.minReadout, { color: colors.textPrimary }]}>
                        :{String(minute).padStart(2, '0')}
                      </Text>
                      <TouchableOpacity
                        onPress={() => adjustMinute(1)}
                        style={[styles.stepBtn, { backgroundColor: colors.cardElevated, borderColor: colors.border }]}
                      >
                        <Feather name="plus" size={13} color={colors.textPrimary} />
                      </TouchableOpacity>
                    </View>
                  </View>

                  <View style={styles.grid}>
                    {QUICK_MINUTES.map((m) => {
                      const active = minute === m;
                      return (
                        <TouchableOpacity
                          key={m}
                          onPress={() => setMinute(m)}
                          style={[
                            styles.cell,
                            {
                              backgroundColor: active ? colors.primary : colors.cardElevated,
                              borderColor: active ? colors.primary : colors.border,
                            },
                          ]}
                        >
                          <Text
                            style={{
                              fontSize: 12.5,
                              fontWeight: '600',
                              color: active ? '#FFFFFF' : colors.textPrimary,
                            }}
                          >
                            :{String(m).padStart(2, '0')}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                <View style={[styles.footer, { borderTopColor: colors.borderSubtle }]}>
                  <Button
                    title="Cancel"
                    variant="outline"
                    size="sm"
                    onPress={() => setOpen(false)}
                    style={{ flex: 1, marginRight: 8 }}
                  />
                  <Button
                    title="Set Time"
                    size="sm"
                    onPress={handleConfirm}
                    style={{ flex: 1.2 }}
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
    fontSize: 13.5,
    fontWeight: '600',
    flex: 1,
  },
  iconBadge: {
    width: 28,
    height: 28,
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
  previewBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  previewTitle: { fontSize: 11, fontWeight: '600', marginBottom: 2 },
  previewTime: { fontSize: 22, fontWeight: '800', letterSpacing: -0.3 },
  ampmWrap: {
    flexDirection: 'row',
    borderRadius: 10,
    borderWidth: 1,
    padding: 3,
    gap: 4,
  },
  ampmBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 7,
  },
  ampmText: { fontSize: 12.5, fontWeight: '700' },
  pickerBody: { padding: 14 },
  sectionSub: {
    fontSize: 11.5,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginBottom: 8,
  },
  minHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    marginBottom: 8,
  },
  fineStepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  stepBtn: {
    width: 26,
    height: 26,
    borderRadius: 7,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  minReadout: { fontSize: 13, fontWeight: '700', minWidth: 26, textAlign: 'center' },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  cell: {
    width: '23.2%',
    height: 36,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: {
    flexDirection: 'row',
    padding: 12,
    borderTopWidth: 1,
  },
});
