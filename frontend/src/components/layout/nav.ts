import {
  Banknote,
  BarChart3,
  BookOpen,
  Building2,
  Calculator,
  CalendarCheck,
  ClipboardCheck,
  CircleUserRound,
  ClipboardList,
  Clock,
  FileSearch,
  FileSpreadsheet,
  HandCoins,
  Inbox,
  Landmark,
  LayoutDashboard,
  ListChecks,
  type LucideIcon,
  MessageSquare,
  Package,
  PhoneCall,
  Receipt,
  Scale,
  ScrollText,
  Settings,
  Shield,
  ShieldCheck,
  UserCog,
  Users,
  Wallet,
} from 'lucide-react';
import type { Permission } from '@/types/permissions';

export interface NavItem {
  label: string;
  to: string;
  icon: LucideIcon;
  /** Shown only if the user holds ALL of these. */
  permissions?: Permission[];
  comingSoon?: boolean;
  /** Extra words the command menu matches on. */
  keywords?: string;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const NAV: NavGroup[] = [
  {
    label: 'Overview',
    items: [{ label: 'Dashboard', to: '/', icon: LayoutDashboard, permissions: ['dashboard.view'] }],
  },
  {
    label: 'Front office & CRM',
    items: [
      { label: 'Inquiries', to: '/inquiries', icon: MessageSquare, permissions: ['inquiries.read'], keywords: 'leads walk-in follow-up' },
      { label: 'Customers', to: '/customers', icon: Users, permissions: ['customers.read'], keywords: 'clients borrowers nic' },
      { label: 'KYC verification', to: '/kyc', icon: ShieldCheck, permissions: ['kyc.verify'], keywords: 'verify documents' },
    ],
  },
  {
    label: 'Lending',
    items: [
      { label: 'Approval inbox', to: '/loans/inbox', icon: Inbox, permissions: ['loans.read'], keywords: 'approve review recommend' },
      { label: 'Applications', to: '/loans/applications', icon: ClipboardList, permissions: ['loans.read'] },
      { label: 'Loan accounts', to: '/loans', icon: Wallet, permissions: ['loans.read'], keywords: 'facilities portfolio' },
      { label: 'Disbursements', to: '/disbursements', icon: Banknote, permissions: ['loans.read'], keywords: 'payout release' },
      { label: 'Receipts', to: '/repayments', icon: Receipt, permissions: ['repayments.read'], keywords: 'repayments payments collections cash' },
      { label: 'Loan calculator', to: '/loans/calculator', icon: Calculator, permissions: ['loans.read'], keywords: 'emi installment schedule amortisation' },
      { label: 'Loan products', to: '/loan-products', icon: Package, permissions: ['loanProducts.read'] },
    ],
  },
  {
    label: 'Collections',
    items: [
      { label: 'Arrears worklist', to: '/collections', icon: PhoneCall, permissions: ['collections.read'], keywords: 'overdue dpd collections recovery' },
      { label: 'Promises to pay', to: '/collections/promises', icon: HandCoins, permissions: ['collections.read'], keywords: 'ptp' },
    ],
  },
  {
    label: 'Accounting',
    items: [
      { label: 'Chart of accounts', to: '/accounting/accounts', icon: BookOpen, permissions: ['accounting.read'] },
      { label: 'Journal vouchers', to: '/accounting/journals', icon: ScrollText, permissions: ['accounting.read'], keywords: 'jv journal entries' },
      { label: 'Financial reports', to: '/accounting/reports', icon: Scale, permissions: ['accounting.read'], keywords: 'trial balance profit loss balance sheet general ledger daybook' },
      { label: 'Fiscal periods', to: '/accounting/periods', icon: CalendarCheck, permissions: ['accounting.read'], keywords: 'close month year end' },
    ],
  },
  {
    label: 'Reports',
    items: [{ label: 'Operational reports', to: '/reports', icon: BarChart3, permissions: ['reports.view'], keywords: 'portfolio register ageing csv export' }],
  },
  {
    label: 'HR & Payroll',
    items: [
      { label: 'My HR', to: '/me/hr', icon: CircleUserRound, keywords: 'my leave balance payslip salary self service' },
      { label: 'Employees', to: '/hr/employees', icon: UserCog, permissions: ['employees.read'], keywords: 'staff hr people epf' },
      { label: 'Attendance', to: '/hr/attendance', icon: Clock, permissions: ['attendance.read'], keywords: 'register present absent overtime' },
      { label: 'Leave', to: '/hr/leave', icon: ListChecks, permissions: ['leave.read'], keywords: 'annual casual medical holiday approve' },
      { label: 'Payroll', to: '/hr/payroll', icon: FileSpreadsheet, permissions: ['payroll.read'], keywords: 'salary payslip epf etf apit' },
    ],
  },
  {
    label: 'Treasury',
    items: [
      { label: 'Cash management', to: '/coming-soon/cash', icon: HandCoins, comingSoon: true },
      { label: 'Bank management', to: '/coming-soon/banks', icon: Landmark, comingSoon: true },
    ],
  },
  {
    label: 'Administration',
    items: [
      { label: 'Users', to: '/admin/users', icon: Users, permissions: ['users.read'] },
      { label: 'Roles & permissions', to: '/admin/roles', icon: Shield, permissions: ['roles.read'] },
      { label: 'Branches', to: '/admin/branches', icon: Building2, permissions: ['branches.read'] },
      { label: 'System settings', to: '/admin/settings', icon: Settings, permissions: ['settings.read'] },
      { label: 'Audit log', to: '/admin/audit', icon: FileSearch, permissions: ['audit.read'], keywords: 'history activity' },
      { label: 'Approval workflow', to: '/admin/workflow', icon: ClipboardCheck, permissions: ['loans.read'] },
    ],
  },
];

export function visibleNav(permissions: string[]): NavGroup[] {
  return NAV.map((g) => ({ ...g, items: g.items.filter((i) => i.comingSoon || !i.permissions || i.permissions.every((p) => permissions.includes(p))) })).filter((g) => g.items.length > 0);
}
