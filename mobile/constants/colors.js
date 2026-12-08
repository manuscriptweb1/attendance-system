/**
 * Mobile Design System Colors (Light & Dark Themes)
 * Matches Web Admin & Employee Portal Aesthetic
 */
export const LightColors = {
  background: '#F8FAFC',       // slate-50
  surface: '#FFFFFF',          // pure white
  card: '#FFFFFF',
  cardElevated: '#F1F5F9',     // slate-100
  inputBg: '#F8FAFC',
  border: '#E2E8F0',           // slate-200
  borderSubtle: '#F1F5F9',     // slate-100
  borderDark: '#CBD5E1',       // slate-300

  textPrimary: '#0F172A',      // slate-900
  textSecondary: '#64748B',    // slate-500
  textMuted: '#94A3B8',        // slate-400
  textDisabled: '#CBD5E1',

  primary: '#2563EB',          // Admin Blue CTA (#2563EB)
  primaryActive: '#1D4ED8',    // Sidebar active sapphire blue (#1D4ED8)
  primaryBlue: '#2563EB',      // blue-600
  primaryBlueLight: '#EFF6FF', // blue-50
  primaryBlueBorder: '#BFDBFE',// blue-200

  // Semantic Status Colors
  success: '#16A34A',          // green-600
  successBg: '#F0FDF4',        // green-50
  successBorder: '#BBF7D0',    // green-200

  warning: '#D97706',          // amber-600
  warningBg: '#FFFBEB',        // amber-50
  warningBorder: '#FDE68A',    // amber-200

  orange: '#EA580C',           // orange-600 (Late)
  orangeBg: '#FFF7ED',         // orange-50
  orangeBorder: '#FED7AA',     // orange-200

  gold: '#CA8A04',             // yellow-600 (Half Day)
  goldBg: '#FEFCE8',           // yellow-50
  goldBorder: '#FDE047',       // yellow-300

  sunday: '#475569',           // slate-600 (Sunday)
  sundayBg: '#E2E8F0',         // slate-200
  sundayBorder: '#CBD5E1',     // slate-300

  danger: '#DC2626',           // rose-600
  dangerBg: '#FFF1F2',         // rose-50
  dangerBorder: '#FECDD3',     // rose-200

  purple: '#9333EA',           // purple-600
  purpleBg: '#FAF5FF',         // purple-50
  purpleBorder: '#E9D5FF',     // purple-200

  teal: '#0D9488',             // teal-600
  tealBg: '#F0FDFA',           // teal-50
  tealBorder: '#99F6E4',       // teal-200

  sky: '#0284C7',              // sky-600 (Half Day)
  skyBg: '#F0F9FF',            // sky-50
  skyBorder: '#BAE6FD',        // sky-200

  slate: '#475569',            // slate-600
  slateBg: '#F1F5F9',          // slate-100
  slateBorder: '#CBD5E1',      // slate-300

  cancelled: '#4338CA',        // indigo-700
  cancelledBg: '#EEF2FF',      // indigo-50
  cancelledBorder: '#C7D2FE',  // indigo-200

  overlay: 'rgba(15, 23, 42, 0.45)',
  ringTrack: '#F1F5F9',
  sidebarBg: '#09090B',        // Pure obsidian sidebar matching web Admin Sidebar
  sidebarBorder: '#18181B',
  sidebarText: '#E2E8F0',
  sidebarMuted: '#94A3B8',
};

export const DarkColors = {
  background: '#090D16',       // Deep obsidian slate
  surface: '#111827',          // slate-900
  card: '#131B2E',             // Elevated dark card
  cardElevated: '#1E293B',     // slate-800
  inputBg: '#0F172A',          // Deep input fill
  border: '#1E293B',           // slate-800
  borderSubtle: '#1A2438',
  borderDark: '#334155',       // slate-700

  textPrimary: '#F8FAFC',      // slate-50
  textSecondary: '#94A3B8',    // slate-400
  textMuted: '#64748B',        // slate-500
  textDisabled: '#475569',

  primary: '#2563EB',          // Consistent Admin Blue CTA
  primaryActive: '#1D4ED8',    // Active sapphire blue
  primaryBlue: '#3B82F6',      // Brighter blue-500 for dark contrast
  primaryBlueLight: 'rgba(37, 99, 235, 0.16)',
  primaryBlueBorder: 'rgba(59, 130, 246, 0.35)',

  // Semantic Status Colors (tuned for dark mode legibility)
  success: '#4ADE80',          // green-400
  successBg: 'rgba(22, 163, 74, 0.16)',
  successBorder: 'rgba(74, 222, 128, 0.32)',

  warning: '#FBBF24',          // amber-400
  warningBg: 'rgba(217, 119, 6, 0.16)',
  warningBorder: 'rgba(251, 191, 36, 0.32)',

  orange: '#FB923C',           // orange-400 (Late)
  orangeBg: 'rgba(234, 88, 12, 0.18)',
  orangeBorder: 'rgba(251, 146, 60, 0.35)',

  gold: '#FACC15',             // yellow-400 (Half Day)
  goldBg: 'rgba(202, 138, 4, 0.18)',
  goldBorder: 'rgba(250, 204, 21, 0.35)',

  sunday: '#CBD5E1',           // slate-300 (Sunday)
  sundayBg: 'rgba(100, 116, 139, 0.24)',
  sundayBorder: 'rgba(148, 163, 184, 0.38)',

  danger: '#F87171',           // red-400
  dangerBg: 'rgba(220, 38, 38, 0.16)',
  dangerBorder: 'rgba(248, 113, 113, 0.32)',

  purple: '#C084FC',           // purple-400
  purpleBg: 'rgba(147, 51, 234, 0.16)',
  purpleBorder: 'rgba(192, 132, 252, 0.32)',

  teal: '#2DD4BF',             // teal-400
  tealBg: 'rgba(13, 148, 136, 0.16)',
  tealBorder: 'rgba(45, 212, 191, 0.32)',

  sky: '#38BDF8',              // sky-400 (Half Day)
  skyBg: 'rgba(2, 132, 199, 0.16)',
  skyBorder: 'rgba(56, 189, 248, 0.32)',

  slate: '#CBD5E1',
  slateBg: '#1E293B',
  slateBorder: '#334155',

  cancelled: '#A5B4FC',
  cancelledBg: 'rgba(99, 102, 241, 0.16)',
  cancelledBorder: 'rgba(129, 140, 248, 0.35)',

  overlay: 'rgba(0, 0, 0, 0.72)',
  ringTrack: '#1E293B',
  sidebarBg: '#05070C',
  sidebarBorder: '#1E293B',
  sidebarText: '#F8FAFC',
  sidebarMuted: '#94A3B8',
};

export const Colors = LightColors;
export default Colors;
