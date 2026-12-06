import { createBrowserRouter, type RouteObject } from 'react-router';
import { AppLayout } from '@/components/layout/app-layout';
import { RequireAuth, RequirePermission } from '@/features/auth/guards';
import { ComingSoonPage, NotFoundPage, RouteErrorPage } from '@/features/misc/pages';
import type { Permission } from '@/types/permissions';

type Loader = () => Promise<Record<string, unknown>>;

/** Lazy route that also enforces the page's permissions (UX; the API enforces too). */
function page(path: string | undefined, load: Loader, name: string, permissions: Permission[] = []): RouteObject {
  return {
    path,
    index: path === undefined ? true : undefined,
    lazy: async () => {
      const mod = await load();
      const Page = mod[name] as React.ComponentType;
      return {
        Component: permissions.length
          ? () => (
              <RequirePermission permissions={permissions}>
                <Page />
              </RequirePermission>
            )
          : Page,
      };
    },
  } as RouteObject;
}

const dashboard = () => import('@/features/dashboard/dashboard-page');
const inquiries = () => import('@/features/inquiries/pages');
const customers = () => import('@/features/customers/pages');
const loans = () => import('@/features/loans/pages');
const applications = () => import('@/features/loans/application-pages');
const repayments = () => import('@/features/repayments/pages');
const products = () => import('@/features/loan-products/pages');
const collections = () => import('@/features/collections/pages');
const accounting = () => import('@/features/accounting/pages');
const journals = () => import('@/features/accounting/journal-pages');
const reports = () => import('@/features/reports/pages');
const admin = () => import('@/features/admin/pages');
const settings = () => import('@/features/admin/settings-pages');
const notifications = () => import('@/features/notifications/pages');
const auth = () => import('@/features/auth/change-password-page');
const employees = () => import('@/features/hr/employee-pages');
const leave = () => import('@/features/hr/leave-pages');
const attendance = () => import('@/features/hr/attendance-pages');
const payroll = () => import('@/features/hr/payroll-pages');
const myHr = () => import('@/features/hr/my-hr-page');

export const router = createBrowserRouter([
  { ...page('/login', () => import('@/features/auth/login-page'), 'LoginPage'), errorElement: <RouteErrorPage /> },
  {
    path: '/',
    element: (
      <RequireAuth>
        <AppLayout />
      </RequireAuth>
    ),
    errorElement: <RouteErrorPage />,
    children: [
      {
        errorElement: <RouteErrorPage />,
        children: [
          page(undefined, dashboard, 'DashboardPage'),
          page('change-password', auth, 'ChangePasswordPage'),
          page('notifications', notifications, 'NotificationsPage'),

          page('inquiries', inquiries, 'InquiriesPage', ['inquiries.read']),
          page('inquiries/:id', inquiries, 'InquiryDetailPage', ['inquiries.read']),

          page('customers', customers, 'CustomersPage', ['customers.read']),
          page('customers/new', customers, 'CustomerCreatePage', ['customers.create']),
          page('customers/:id', customers, 'CustomerDetailPage', ['customers.read']),
          page('customers/:id/edit', customers, 'CustomerEditPage', ['customers.update']),
          page('kyc', customers, 'KycQueuePage', ['kyc.verify']),

          page('loans/inbox', applications, 'InboxPage', ['loans.read']),
          page('loans/applications', applications, 'ApplicationsPage', ['loans.read']),
          page('loans/applications/new', applications, 'ApplicationCreatePage', ['loans.create']),
          page('loans/applications/:id', applications, 'ApplicationDetailPage', ['loans.read']),
          page('loans/applications/:id/edit', applications, 'ApplicationEditPage', ['loans.create']),
          page('loans/calculator', loans, 'CalculatorPage', ['loans.read']),
          page('loans', loans, 'LoansPage', ['loans.read']),
          page('loans/:id', loans, 'LoanDetailPage', ['loans.read']),
          page('disbursements', loans, 'DisbursementsPage', ['loans.read']),
          page('loan-products', products, 'ProductsPage', ['loanProducts.read']),

          page('repayments', repayments, 'ReceiptsPage', ['repayments.read']),
          page('repayments/:id', repayments, 'ReceiptPage', ['repayments.read']),

          page('collections', collections, 'WorklistPage', ['collections.read']),
          page('collections/promises', collections, 'PromisesPage', ['collections.read']),

          page('accounting/accounts', accounting, 'AccountsPage', ['accounting.read']),
          page('accounting/reports', accounting, 'FinancialReportsPage', ['accounting.read']),
          page('accounting/periods', accounting, 'PeriodsPage', ['accounting.read']),
          page('accounting/journals', journals, 'JournalsPage', ['accounting.read']),
          page('accounting/journals/new', journals, 'JournalCreatePage', ['journals.create']),
          page('accounting/journals/:id', journals, 'JournalDetailPage', ['accounting.read']),
          page('accounting/journals/:id/edit', journals, 'JournalEditPage', ['journals.create']),

          page('reports', reports, 'ReportsPage', ['reports.view']),

          page('me/hr', myHr, 'MyHrPage'),
          page('me/payslips/:id', payroll, 'MyPayslipPage'),
          page('hr/employees', employees, 'EmployeesPage', ['employees.read']),
          page('hr/employees/new', employees, 'EmployeeCreatePage', ['employees.manage', 'employees.viewSensitive']),
          page('hr/employees/:id', employees, 'EmployeeDetailPage', ['employees.read']),
          page('hr/employees/:id/edit', employees, 'EmployeeEditPage', ['employees.manage']),
          page('hr/attendance', attendance, 'AttendancePage', ['attendance.read']),
          page('hr/leave', leave, 'LeavePage', ['leave.read']),
          page('hr/payroll', payroll, 'PayrollPage', ['payroll.read']),
          page('hr/payroll/:id', payroll, 'PayrollRunPage', ['payroll.read']),
          page('hr/payslips/:id', payroll, 'PayslipPage', ['payroll.read']),

          page('admin/users', admin, 'UsersPage', ['users.read']),
          page('admin/roles', admin, 'RolesPage', ['roles.read']),
          page('admin/branches', admin, 'BranchesPage', ['branches.read']),
          page('admin/audit', admin, 'AuditPage', ['audit.read']),
          page('admin/settings', settings, 'SettingsPage', ['settings.read']),
          page('admin/workflow', settings, 'WorkflowPage', ['loans.read']),

          { path: 'coming-soon/:module', element: <ComingSoonPage /> },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
]);
