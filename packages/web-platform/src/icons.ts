/**
 * Sidebar icons by name, so product apps can pick an icon for a menu item without depending on the icon library.
 * Icons are decorative: the shell renders them aria-hidden next to the item's label.
 */
import {
  AlarmClock,
  BadgeCheck,
  BarChart3,
  BookOpen,
  Box,
  Building2,
  CalendarDays,
  Circle,
  FileText,
  History,
  Inbox,
  Landmark,
  LayoutDashboard,
  type LucideIcon,
  Megaphone,
  ReceiptText,
  Repeat,
  Settings,
  ShieldCheck,
  TrendingUp,
  Truck,
  Upload,
  Users,
  Wallet,
  Wrench,
} from 'lucide-react';

export const NAV_ICONS = {
  alarm: AlarmClock,
  approve: BadgeCheck,
  box: Box,
  building: Building2,
  calendar: CalendarDays,
  chart: BarChart3,
  dashboard: LayoutDashboard,
  history: History,
  inbox: Inbox,
  invoice: FileText,
  landmark: Landmark,
  ledger: BookOpen,
  megaphone: Megaphone,
  receipt: ReceiptText,
  repeat: Repeat,
  report: BarChart3,
  settings: Settings,
  shield: ShieldCheck,
  trend: TrendingUp,
  truck: Truck,
  upload: Upload,
  users: Users,
  wallet: Wallet,
  wrench: Wrench,
} satisfies Record<string, LucideIcon>;

export type NavIconName = keyof typeof NAV_ICONS;

export const navIcon = (name?: NavIconName): LucideIcon => (name ? NAV_ICONS[name] : Circle);
