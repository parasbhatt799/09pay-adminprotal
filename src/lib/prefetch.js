// Background workspace prefetcher so first click on any table/list opens instantaneously
import { makeCacheKey, prefetchCached } from './queryCache';
import {
  fetchQRCodes,
  fetchActiveQR,
  fetchQRActivationLogs,
  fetchUsersPaginated,
  fetchUsersSummaryStats,
  fetchAdminHierarchyAccounts,
  fetchKYCRequestsPaginated,
  fetchKYCSummaryStats,
  fetchPaymentRequestsPaginated,
  fetchQrSummaryStats,
  fetchOfflineBillsPaginated,
  fetchOfflineBillSummaryStats,
  fetchOfflineBillSettings,
  fetchLiveBillsPaginated,
  fetchLiveBillSummaryStats,
  fetchLiveBillSettings,
  fetchPayoutsPaginated,
  fetchPayoutSummaryStats,
  fetchPayoutSettings,
  fetchPayoutChargeSlabs,
  fetchVerificationsPaginated,
  fetchVerificationSummaryStats,
  fetchCCBillsPaginated,
  fetchCCBillSummaryStats,
  fetchCCBillSettings,
  fetchCCBillChargeSlabs,
  fetchWalletStatementPaginated,
  getWalletStatementSummary,
  fetchBankList,
  fetchChargeSlabs,
  fetchRejectionReasons,
  fetchCommissionLogs,
  fetchPaymentRequests,
  fetchUsersList
} from './supabase';

let adminPrefetchTimer1 = null;
let adminPrefetchTimer2 = null;
let userPrefetchTimer = null;

export function cancelWorkspacePrefetch() {
  if (adminPrefetchTimer1) {
    clearTimeout(adminPrefetchTimer1);
    adminPrefetchTimer1 = null;
  }
  if (adminPrefetchTimer2) {
    clearTimeout(adminPrefetchTimer2);
    adminPrefetchTimer2 = null;
  }
  if (userPrefetchTimer) {
    clearTimeout(userPrefetchTimer);
    userPrefetchTimer = null;
  }
}

export function prefetchAdminWorkspace() {
  cancelWorkspacePrefetch();

  // Batch 1 (most frequently opened admin tabs) — starts right after active screen paints
  adminPrefetchTimer1 = setTimeout(() => {
    const batch1 = [
      // QR List
      prefetchCached('qr_codes', () => fetchQRCodes()).catch(() => null),
      // Set Active QR (instant default)
      prefetchCached(
        makeCacheKey('admin_set_qr', { mode: 'instant' }),
        async () => {
          const [qrs, active, reqs, logs] = await Promise.all([
            fetchQRCodes(),
            fetchActiveQR('instant'),
            fetchPaymentRequests(),
            fetchQRActivationLogs().catch(() => [])
          ]);
          return { qrs: qrs || [], active: active || null, requests: reqs || [], dbLogs: logs || [] };
        }
      ).catch(() => null),
      // User Management (default view: direct_users, page 1)
      prefetchCached(
        makeCacheKey('admin_users', {
          page: 1,
          role: 'all',
          status: 'all',
          search: '',
          ownership: 'direct_users'
        }),
        async () => {
          const [pageRes, summaryRes, allAccs] = await Promise.all([
            fetchUsersPaginated({
              role: 'all',
              status: 'all',
              search: '',
              ownership: 'direct_users',
              page: 1,
              pageSize: 25
            }),
            fetchUsersSummaryStats(),
            fetchAdminHierarchyAccounts().catch(() => [])
          ]);
          return {
            rows: pageRes?.rows || [],
            totalCount: Number(pageRes?.totalCount || 0),
            summaryStats: summaryRes || null,
            hierarchyAccounts: allAccs || []
          };
        }
      ).catch(() => null),
      // KYC Requests (default: pending, page 1)
      prefetchCached(
        makeCacheKey('admin_kyc', { page: 1, status: 'pending', search: '' }),
        async () => {
          const [pageRes, summaryRes] = await Promise.all([
            fetchKYCRequestsPaginated({ status: 'pending', search: '', page: 1, pageSize: 25 }),
            fetchKYCSummaryStats()
          ]);
          return {
            rows: pageRes?.rows || [],
            totalCount: Number(pageRes?.totalCount || 0),
            summaryStats: summaryRes || null
          };
        }
      ).catch(() => null),
      // QR Requests (default: all, page 1)
      prefetchCached(
        makeCacheKey('admin_qr_requests', {
          page: 1,
          status: 'all',
          qrType: 'all',
          search: '',
          dateFilter: 'ALL_TIME',
          customStart: '',
          customEnd: ''
        }),
        async () => {
          const [pageRes, statsRes, usersRes, logsRes] = await Promise.all([
            fetchPaymentRequestsPaginated({
              userId: null,
              status: 'all',
              qrType: 'all',
              search: '',
              dateFilter: 'ALL_TIME',
              customStart: '',
              customEnd: '',
              page: 1,
              pageSize: 25
            }),
            fetchQrSummaryStats({ userId: null, dateFilter: 'ALL_TIME', customStart: '', customEnd: '' }),
            fetchUsersList().catch(() => ({ data: [] })),
            fetchCommissionLogs().catch(() => [])
          ]);
          return {
            rows: pageRes?.rows || [],
            totalCount: Number(pageRes?.totalCount || 0),
            summaryStats: statsRes || null,
            users: usersRes?.data || [],
            commissionLogs: logsRes || []
          };
        }
      ).catch(() => null)
    ];

    Promise.allSettled(batch1);
  }, 250);

  // Batch 2 (remaining history, statement, network & settings tabs)
  adminPrefetchTimer2 = setTimeout(() => {
    const batch2 = [
      // Offline Bill Requests
      prefetchCached(
        makeCacheKey('admin_offline_bills', {
          page: 1,
          status: 'ALL',
          search: '',
          dateFilter: 'ALL_TIME',
          customStart: '',
          customEnd: ''
        }),
        async () => {
          const [pageRes, statsRes, settingsRes] = await Promise.all([
            fetchOfflineBillsPaginated({
              userId: null,
              status: 'all',
              search: '',
              dateFilter: 'ALL_TIME',
              customStart: '',
              customEnd: '',
              page: 1,
              pageSize: 25
            }),
            fetchOfflineBillSummaryStats({ userId: null, dateFilter: 'ALL_TIME', customStart: '', customEnd: '' }),
            fetchOfflineBillSettings().catch(() => null)
          ]);
          return {
            rows: pageRes?.rows || [],
            totalCount: Number(pageRes?.totalCount || 0),
            summaryStats: statsRes || null,
            settings: settingsRes || null
          };
        }
      ).catch(() => null),
      // Live Bill History
      prefetchCached(
        makeCacheKey('admin_live_bills', {
          page: 1,
          status: 'all',
          search: '',
          dateFilter: 'ALL_TIME',
          customStart: '',
          customEnd: ''
        }),
        async () => {
          const [pageRes, statsRes, settingsRes] = await Promise.all([
            fetchLiveBillsPaginated({
              userId: null,
              status: 'all',
              search: '',
              dateFilter: 'ALL_TIME',
              customStart: '',
              customEnd: '',
              page: 1,
              pageSize: 25
            }),
            fetchLiveBillSummaryStats({ userId: null, dateFilter: 'ALL_TIME', customStart: '', customEnd: '' }),
            fetchLiveBillSettings().catch(() => null)
          ]);
          return {
            rows: pageRes?.rows || [],
            totalCount: Number(pageRes?.totalCount || 0),
            summaryStats: statsRes || null,
            settings: settingsRes || null
          };
        }
      ).catch(() => null),
      // Bank Payout History
      prefetchCached(
        makeCacheKey('admin_payouts', {
          page: 1,
          status: 'all',
          search: '',
          dateFilter: 'ALL_TIME',
          customStart: '',
          customEnd: ''
        }),
        async () => {
          const [pageRes, statsRes, settingsRes] = await Promise.all([
            fetchPayoutsPaginated({
              userId: null,
              status: 'all',
              search: '',
              dateFilter: 'ALL_TIME',
              customStart: '',
              customEnd: '',
              page: 1,
              pageSize: 25
            }),
            fetchPayoutSummaryStats({ userId: null, dateFilter: 'ALL_TIME', customStart: '', customEnd: '' }),
            fetchPayoutSettings().catch(() => null)
          ]);
          return {
            rows: pageRes?.rows || [],
            totalCount: Number(pageRes?.totalCount || 0),
            summaryStats: statsRes || null,
            settings: settingsRes || null
          };
        }
      ).catch(() => null),
      // Bank Verify History
      prefetchCached(
        makeCacheKey('admin_verifications', {
          page: 1,
          status: 'all',
          search: '',
          dateFilter: 'ALL_TIME',
          customStart: '',
          customEnd: ''
        }),
        async () => {
          const [pageRes, statsRes] = await Promise.all([
            fetchVerificationsPaginated({
              userId: null,
              status: 'all',
              search: '',
              dateFilter: 'ALL_TIME',
              customStart: '',
              customEnd: '',
              page: 1,
              pageSize: 25
            }),
            fetchVerificationSummaryStats({ userId: null, dateFilter: 'ALL_TIME', customStart: '', customEnd: '' })
          ]);
          return {
            rows: pageRes?.rows || [],
            totalCount: Number(pageRes?.totalCount || 0),
            summaryStats: statsRes || null
          };
        }
      ).catch(() => null),
      // CC Bill History
      prefetchCached(
        makeCacheKey('admin_cc_bills', {
          page: 1,
          status: 'all',
          search: '',
          dateFilter: 'ALL_TIME',
          customStart: '',
          customEnd: ''
        }),
        async () => {
          const [pageRes, statsRes, settingsRes] = await Promise.all([
            fetchCCBillsPaginated({
              userId: null,
              status: 'all',
              search: '',
              dateFilter: 'ALL_TIME',
              customStart: '',
              customEnd: '',
              page: 1,
              pageSize: 25
            }),
            fetchCCBillSummaryStats({ userId: null, dateFilter: 'ALL_TIME', customStart: '', customEnd: '' }),
            fetchCCBillSettings().catch(() => null)
          ]);
          return {
            rows: pageRes?.rows || [],
            totalCount: Number(pageRes?.totalCount || 0),
            summaryStats: statsRes || null,
            settings: settingsRes || null
          };
        }
      ).catch(() => null),
      // Wallet Statement (Admin)
      prefetchCached(
        makeCacheKey('wallet_statement', {
          isAdmin: true,
          userId: null,
          serviceType: 'ALL',
          entryType: 'ALL',
          status: 'ALL',
          search: '',
          dateFilter: 'ALL_TIME',
          customStart: '',
          customEnd: '',
          page: 1
        }),
        async () => {
          const params = {
            userId: null,
            serviceType: 'ALL',
            entryType: 'ALL',
            status: 'ALL',
            search: '',
            dateFilter: 'ALL_TIME',
            customStart: '',
            customEnd: ''
          };
          const [pageRes, sumRes] = await Promise.all([
            fetchWalletStatementPaginated({ ...params, page: 1, pageSize: 25 }),
            getWalletStatementSummary(params)
          ]);
          return {
            rows: pageRes?.rows || [],
            totalCount: Number(pageRes?.totalCount || 0),
            summary: sumRes || null
          };
        }
      ).catch(() => null),
      // MD & DS Network Cards
      prefetchCached('admin_network_cards', async () => {
        const [accounts, commissionLogs, paymentRequests] = await Promise.all([
          fetchAdminHierarchyAccounts(),
          fetchCommissionLogs(),
          fetchPaymentRequests()
        ]);
        return {
          accounts: accounts || [],
          commissionLogs: commissionLogs || [],
          paymentRequests: paymentRequests || []
        };
      }).catch(() => null),
      // Settings (Banks & Slabs)
      prefetchCached('admin_bank_slabs', async () => {
        const [banks, slabs, rejectionReasons, payoutSettings, payoutSlabs, ccSettings, ccSlabs] = await Promise.all([
          fetchBankList(),
          fetchChargeSlabs(),
          fetchRejectionReasons(),
          fetchPayoutSettings(),
          fetchPayoutChargeSlabs(),
          fetchCCBillSettings(),
          fetchCCBillChargeSlabs()
        ]);
        return {
          banks: banks || [],
          slabs: slabs || [],
          rejectionReasons: rejectionReasons || [],
          payoutSettings: payoutSettings || null,
          payoutSlabs: payoutSlabs || [],
          ccSettings: ccSettings || null,
          ccSlabs: ccSlabs || []
        };
      }).catch(() => null)
    ];

    Promise.allSettled(batch2);
  }, 750);
}

export function prefetchUserWorkspace(userId) {
  if (!userId) return;
  cancelWorkspacePrefetch();

  userPrefetchTimer = setTimeout(() => {
    const tasks = [
      // QR Payment History
      prefetchCached(
        makeCacheKey('user_qr_history', {
          userId,
          page: 1,
          status: 'all',
          qrType: 'all',
          search: '',
          dateFilter: 'ALL_TIME',
          customStart: '',
          customEnd: ''
        }),
        async () => {
          const [pageRes, statsRes] = await Promise.all([
            fetchPaymentRequestsPaginated({
              userId,
              status: 'all',
              qrType: 'all',
              search: '',
              dateFilter: 'ALL_TIME',
              customStart: '',
              customEnd: '',
              page: 1,
              pageSize: 20
            }),
            fetchQrSummaryStats({ userId, dateFilter: 'ALL_TIME', customStart: '', customEnd: '' })
          ]);
          return {
            rows: pageRes?.rows || [],
            totalCount: Number(pageRes?.totalCount || 0),
            summaryStats: statsRes || null
          };
        }
      ).catch(() => null),
      // Wallet Statement
      prefetchCached(
        makeCacheKey('wallet_statement', {
          isAdmin: false,
          userId,
          serviceType: 'ALL',
          entryType: 'ALL',
          status: 'ALL',
          search: '',
          dateFilter: 'ALL_TIME',
          customStart: '',
          customEnd: '',
          page: 1
        }),
        async () => {
          const params = {
            userId,
            serviceType: 'ALL',
            entryType: 'ALL',
            status: 'ALL',
            search: '',
            dateFilter: 'ALL_TIME',
            customStart: '',
            customEnd: ''
          };
          const [pageRes, sumRes] = await Promise.all([
            fetchWalletStatementPaginated({ ...params, page: 1, pageSize: 25 }),
            getWalletStatementSummary(params)
          ]);
          return {
            rows: pageRes?.rows || [],
            totalCount: Number(pageRes?.totalCount || 0),
            summary: sumRes || null
          };
        }
      ).catch(() => null),
      // Live Bill History
      prefetchCached(
        makeCacheKey('user_live_bills', {
          userId,
          page: 1,
          status: 'ALL',
          search: '',
          dateFilter: 'ALL_TIME',
          customStart: '',
          customEnd: ''
        }),
        async () => {
          const [pageRes, statsRes] = await Promise.all([
            fetchLiveBillsPaginated({
              userId,
              status: 'all',
              search: '',
              dateFilter: 'ALL_TIME',
              customStart: '',
              customEnd: '',
              page: 1,
              pageSize: 20
            }),
            fetchLiveBillSummaryStats({ userId, dateFilter: 'ALL_TIME', customStart: '', customEnd: '' })
          ]);
          return {
            rows: pageRes?.rows || [],
            totalCount: Number(pageRes?.totalCount || 0),
            summaryStats: statsRes || null
          };
        }
      ).catch(() => null),
      // Offline Bill History
      prefetchCached(
        makeCacheKey('user_offline_bills', {
          userId,
          page: 1,
          status: 'ALL',
          search: '',
          dateFilter: 'ALL_TIME',
          customStart: '',
          customEnd: ''
        }),
        async () => {
          const [pageRes, statsRes] = await Promise.all([
            fetchOfflineBillsPaginated({
              userId,
              status: 'all',
              search: '',
              dateFilter: 'ALL_TIME',
              customStart: '',
              customEnd: '',
              page: 1,
              pageSize: 20
            }),
            fetchOfflineBillSummaryStats({ userId, dateFilter: 'ALL_TIME', customStart: '', customEnd: '' })
          ]);
          return {
            rows: pageRes?.rows || [],
            totalCount: Number(pageRes?.totalCount || 0),
            summaryStats: statsRes || null
          };
        }
      ).catch(() => null),
      // Payout History
      prefetchCached(
        makeCacheKey('user_payouts', {
          userId,
          page: 1,
          status: 'all',
          search: '',
          dateFilter: 'ALL_TIME',
          customStart: '',
          customEnd: ''
        }),
        async () => {
          const [pageRes, statsRes] = await Promise.all([
            fetchPayoutsPaginated({
              userId,
              status: 'all',
              search: '',
              dateFilter: 'ALL_TIME',
              customStart: '',
              customEnd: '',
              page: 1,
              pageSize: 20
            }),
            fetchPayoutSummaryStats({ userId, dateFilter: 'ALL_TIME', customStart: '', customEnd: '' })
          ]);
          return {
            rows: pageRes?.rows || [],
            totalCount: Number(pageRes?.totalCount || 0),
            summaryStats: statsRes || null
          };
        }
      ).catch(() => null),
      // CC Bill History
      prefetchCached(
        makeCacheKey('user_cc_bills', {
          userId,
          page: 1,
          status: 'all',
          search: '',
          dateFilter: 'ALL_TIME',
          customStart: '',
          customEnd: ''
        }),
        async () => {
          const [pageRes, statsRes] = await Promise.all([
            fetchCCBillsPaginated({
              userId,
              status: 'all',
              search: '',
              dateFilter: 'ALL_TIME',
              customStart: '',
              customEnd: '',
              page: 1,
              pageSize: 20
            }),
            fetchCCBillSummaryStats({ userId, dateFilter: 'ALL_TIME', customStart: '', customEnd: '' })
          ]);
          return {
            rows: pageRes?.rows || [],
            totalCount: Number(pageRes?.totalCount || 0),
            summaryStats: statsRes || null
          };
        }
      ).catch(() => null),
      // Bank Verification History
      prefetchCached(
        makeCacheKey('user_verifications', {
          userId,
          page: 1,
          status: 'all',
          search: '',
          dateFilter: 'ALL_TIME',
          customStart: '',
          customEnd: ''
        }),
        async () => {
          const [pageRes, statsRes] = await Promise.all([
            fetchVerificationsPaginated({
              userId,
              status: 'all',
              search: '',
              dateFilter: 'ALL_TIME',
              customStart: '',
              customEnd: '',
              page: 1,
              pageSize: 20
            }),
            fetchVerificationSummaryStats({ userId, dateFilter: 'ALL_TIME', customStart: '', customEnd: '' })
          ]);
          return {
            rows: pageRes?.rows || [],
            totalCount: Number(pageRes?.totalCount || 0),
            summaryStats: statsRes || null
          };
        }
      ).catch(() => null)
    ];

    Promise.allSettled(tasks);
  }, 350);
}
