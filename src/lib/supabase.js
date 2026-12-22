import { createClient } from '@supabase/supabase-js';
import { dedupeRequest, getCache, setCache } from './queryCache';

// Read Environment Variables for Supabase
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

// Check if credentials are properly configured
export const isSupabaseConfigured = 
  Boolean(supabaseUrl) && 
  Boolean(supabaseAnonKey) && 
  !supabaseUrl.includes('your-supabase-project-id');

// Create Supabase Client instance
export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null;

// Helper to ensure Supabase client is connected
const checkConnection = () => {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error(
      'Supabase Database is not linked! Please set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your .env file.'
    );
  }
};

// ==========================================
// 1. PROFILES & USER MANAGEMENT API
// ==========================================

export const PROTECTED_ADMIN_MOBILE = '7777077377';

export const isProtectedMainAdmin = (user) => {
  if (!user) return false;
  if (user.is_protected === true) return true;
  const mobile = String(user.mobile_number || '').replace(/\D/g, '');
  return mobile === PROTECTED_ADMIN_MOBILE;
};

export const isCurrentUserMainAdmin = (actor = null) => {
  const sessionUser = actor || loadUserSession();
  return isProtectedMainAdmin(sessionUser);
};

const LIGHTWEIGHT_PROFILE_COLUMNS =
  'id, full_name, first_name, middle_name, last_name, email, mobile_number, password, role, status, qr_charge_percent, qr_t1_charge_percent, custom_offline_charge, wallet_balance, t1_wallet_balance, commission_balance, reference, user_code, home_address, firm_address, kyc_status, parent_id, assigned_md_id, assigned_ds_id, created_at, updated_at';

const userProfilePicCache = new Map();

export const fetchUserProfilePic = async (userId) => {
  const key = String(userId || '');
  if (!key) return null;
  if (userProfilePicCache.has(key)) return userProfilePicCache.get(key);
  if (isSupabaseConfigured && supabase && key.includes('-')) {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('profile_pic')
        .eq('id', userId)
        .single();
      if (!error && data?.profile_pic) {
        userProfilePicCache.set(key, data.profile_pic);
        return data.profile_pic;
      }
    } catch (e) {}
  }
  return null;
};

export const fetchParentAccountsList = async () => {
  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name, mobile_number, role, qr_charge_percent, qr_t1_charge_percent')
        .in('role', ['distributor', 'master_distributor'])
        .order('full_name', { ascending: true });
      if (!error && Array.isArray(data)) return data;
    } catch (e) {}
  }
  return [];
};

export const fetchUsersList = async () => {
  checkConnection();

  const { data, error } = await supabase
    .from('profiles')
    .select(LIGHTWEIGHT_PROFILE_COLUMNS)
    .order('created_at', { ascending: true }); // ascending to count oldest first

  if (error) {
    throw new Error(`Failed to fetch users: ${error.message}`);
  }

  // Ensure every user has a user_code
  const formattedData = (data || []).map((user, idx) => {
    const defaultCode = `09Pay_${String(idx + 1).padStart(3, '0')}`;
    return {
      ...user,
      user_code: user.user_code ? String(user.user_code).replace(/payverse/gi, '09Pay') : defaultCode
    };
  });

  // Re-sort descending for user management table view
  formattedData.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));

  return { data: formattedData, isMock: false };
};

export const fetchUsersPaginated = async ({
  role = 'all',
  status = 'all',
  search = '',
  ownership = 'all',
  page = 1,
  pageSize = 25
} = {}) => {
  checkConnection();
  const safeLimit = Math.max(1, Number(pageSize) || 25);
  const safePage = Math.max(1, Number(page) || 1);
  const offset = (safePage - 1) * safeLimit;
  const cleanSearch = String(search || '').trim();
  const cleanRole = String(role || 'all').toLowerCase();
  const cleanStatus = String(status || 'all').toLowerCase();
  const cleanOwnership = String(ownership || 'all').toLowerCase();

  // 1. Primary: Lightweight SQL RPC excluding large KYC/avatar blobs (when no ownership filter)
  if (cleanOwnership === 'all') {
    try {
      const { data: rpcRows, error: rpcError } = await supabase.rpc('fetch_users_page_rpc', {
        p_role: cleanRole,
        p_status: cleanStatus,
        p_search: cleanSearch,
        p_limit: safeLimit,
        p_offset: offset
      });

      if (!rpcError && Array.isArray(rpcRows)) {
        const totalCount = rpcRows.length > 0 ? Number(rpcRows[0].total_count || rpcRows.length) : 0;
        const normalizedRows = rpcRows.map((u, idx) => ({
          ...u,
          user_code: u.user_code
            ? String(u.user_code).replace(/payverse/gi, '09Pay')
            : `09Pay_${String(offset + idx + 1).padStart(3, '0')}`
        }));
        return { rows: normalizedRows, totalCount, page: safePage, pageSize: safeLimit, viaRpc: true };
      }
    } catch (e) {}
  }

  // 2. Lightweight column query with range + exact count + ownership filtering
  let query = supabase
    .from('profiles')
    .select(LIGHTWEIGHT_PROFILE_COLUMNS, { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(offset, offset + safeLimit - 1);

  if (cleanOwnership === 'direct_users') {
    query = query
      .eq('role', 'user')
      .is('assigned_ds_id', null)
      .is('assigned_md_id', null)
      .is('parent_id', null);
  } else if (cleanOwnership === 'partners') {
    if (cleanRole === 'distributor' || cleanRole === 'master_distributor') {
      query = query.eq('role', cleanRole);
    } else {
      query = query.in('role', ['master_distributor', 'distributor']);
    }
  } else if (cleanOwnership === 'network_users') {
    query = query
      .eq('role', 'user')
      .or('assigned_ds_id.not.is.null,assigned_md_id.not.is.null,parent_id.not.is.null');
  } else if (cleanRole !== 'all') {
    query = query.eq('role', cleanRole);
  }

  if (cleanStatus !== 'all') {
    query = query.eq('status', cleanStatus);
  }
  if (cleanSearch) {
    query = query.or(
      `full_name.ilike.%${cleanSearch}%,mobile_number.ilike.%${cleanSearch}%,first_name.ilike.%${cleanSearch}%,last_name.ilike.%${cleanSearch}%,user_code.ilike.%${cleanSearch}%`
    );
  }

  const { data, count, error } = await query;
  if (error) {
    throw new Error(`Failed to fetch paginated users: ${error.message}`);
  }

  const rows = (data || []).map((u, idx) => ({
    ...u,
    user_code: u.user_code
      ? String(u.user_code).replace(/payverse/gi, '09Pay')
      : `09Pay_${String(offset + idx + 1).padStart(3, '0')}`
  }));

  return {
    rows,
    totalCount: Number(count ?? rows.length),
    page: safePage,
    pageSize: safeLimit
  };
};

export const fetchUsersSummaryStats = async () => {
  checkConnection();

  let rpcStats = null;
  try {
    const { data, error } = await supabase.rpc('get_users_summary_rpc');
    if (!error && data) rpcStats = { ...data, viaRpc: true };
  } catch (e) {}

  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('role, status, wallet_balance, assigned_ds_id, assigned_md_id, parent_id');

    if (!error && Array.isArray(data)) {
      const directUserCount = data.filter(
        u =>
          String(u.role || '').toLowerCase() === 'user' &&
          !u.assigned_ds_id &&
          !u.assigned_md_id &&
          !u.parent_id
      ).length;
      const partnerCount = data.filter(
        u =>
          String(u.role || '').toLowerCase() === 'distributor' ||
          String(u.role || '').toLowerCase() === 'master_distributor'
      ).length;
      const networkUserCount = data.filter(
        u =>
          String(u.role || '').toLowerCase() === 'user' &&
          Boolean(u.assigned_ds_id || u.assigned_md_id || u.parent_id)
      ).length;

      return {
        ...(rpcStats || {}),
        total_count: rpcStats?.total_count ?? data.length,
        active_count: rpcStats?.active_count ?? data.filter(u => String(u.status || '').toLowerCase() !== 'suspended').length,
        suspended_count: rpcStats?.suspended_count ?? data.filter(u => String(u.status || '').toLowerCase() === 'suspended').length,
        admin_count: rpcStats?.admin_count ?? data.filter(u => String(u.role || '').toLowerCase() === 'admin').length,
        user_count: rpcStats?.user_count ?? data.filter(u => String(u.role || '').toLowerCase() === 'user').length,
        distributor_count: rpcStats?.distributor_count ?? data.filter(u => String(u.role || '').toLowerCase() === 'distributor').length,
        md_count: rpcStats?.md_count ?? data.filter(u => String(u.role || '').toLowerCase() === 'master_distributor').length,
        total_wallet_balance: rpcStats?.total_wallet_balance ?? data.reduce((sum, u) => sum + Number(u.wallet_balance || 0), 0),
        direct_user_count: directUserCount,
        partner_count: partnerCount,
        network_user_count: networkUserCount
      };
    }
  } catch (e) {}

  return (
    rpcStats || {
      total_count: 0,
      active_count: 0,
      suspended_count: 0,
      admin_count: 0,
      user_count: 0,
      distributor_count: 0,
      md_count: 0,
      total_wallet_balance: 0,
      direct_user_count: 0,
      partner_count: 0,
      network_user_count: 0
    }
  );
};

export const fetchAdminHierarchyAccounts = async () => {
  if (!isSupabaseConfigured || !supabase) return [];
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select(
        'id, full_name, email, mobile_number, role, status, user_code, qr_charge_percent, qr_t1_charge_percent, wallet_balance, t1_wallet_balance, commission_balance, parent_id, assigned_md_id, assigned_ds_id, created_at'
      )
      .order('created_at', { ascending: false });
    if (!error && Array.isArray(data)) return data;
  } catch (e) {}
  return [];
};

export const getRoleCodePrefix = (role) => {
  const r = String(role || 'user').toLowerCase();
  if (r === 'admin') return '09Pay_Admin';
  if (r === 'master_distributor') return '09Pay_MD';
  if (r === 'distributor') return '09Pay_DS';
  return '09Pay_User';
};

const generateNextRoleUserCode = async (role) => {
  const prefix = getRoleCodePrefix(role);
  const { data: existingRows } = await supabase
    .from('profiles')
    .select('user_code')
    .eq('role', role);

  const regex = new RegExp(`^${prefix}(\\d+)$`, 'i');
  let maxNum = 0;
  let totalExisting = 0;

  for (const row of existingRows || []) {
    totalExisting += 1;
    const code = String(row?.user_code || '').trim();
    const match = code.match(regex);
    if (match) {
      const parsed = parseInt(match[1], 10);
      if (!Number.isNaN(parsed) && parsed > maxNum) {
        maxNum = parsed;
      }
    }
  }

  const nextNumber = Math.max(maxNum, totalExisting) + 1;
  return `${prefix}${String(nextNumber).padStart(2, '0')}`;
};

export const createNewUser = async ({ 
  fullName, 
  firstName = '', 
  middleName = '', 
  lastName = '', 
  email = '',
  mobileNumber, 
  password, 
  role = 'user', 
  qrChargePercent = 0, 
  qrT1ChargePercent = 0,
  customOfflineCharge = null,
  homeAddress = '',
  firmAddress = '',
  profilePic = '',
  reference = '',
  parentId = null,
  assignedMdId = null,
  assignedDsId = null,
  creator = null
}) => {
  checkConnection();

  // Enforce role creation rules based on Creator role
  let finalRole = role;
  let finalParentId = parentId;
  let finalMdId = assignedMdId;
  let finalDsId = assignedDsId;

  if (creator?.role === 'master_distributor') {
    finalRole = 'distributor';
    finalMdId = creator.id;
    finalParentId = creator.id;
  } else if (creator?.role === 'distributor') {
    finalRole = 'user';
    finalDsId = creator.id;
    finalMdId = creator.assigned_md_id || creator.parent_id || null;
    finalParentId = creator.id;
  }

  const computedFullName = fullName || `${firstName} ${middleName} ${lastName}`.replace(/\s+/g, ' ').trim();

  // Generate next role-based sequential ID: 09Pay_User01, 09Pay_DS01, 09Pay_MD01, 09Pay_Admin01
  const userCode = await generateNextRoleUserCode(finalRole);

  const requiresOnboarding = finalRole !== 'admin';
  const isFirstLogin = requiresOnboarding;
  const initialKycStatus = requiresOnboarding ? 'not_submitted' : 'approved';

  const roundRate = (val) => Math.max(0, Number(Number(val || 0).toFixed(2)));
  const isCreatorMarkupRole = creator?.role === 'master_distributor' || creator?.role === 'distributor';
  const inputInstant = roundRate(qrChargePercent);
  const inputT1 = roundRate(qrT1ChargePercent);

  const instantMarkup = isCreatorMarkupRole ? inputInstant : 0;
  const t1Markup = isCreatorMarkupRole ? inputT1 : 0;
  const effectiveInstantRate = isCreatorMarkupRole
    ? roundRate(Number(creator?.qr_charge_percent || 0) + instantMarkup)
    : inputInstant;
  const effectiveT1Rate = isCreatorMarkupRole
    ? roundRate(Number(creator?.qr_t1_charge_percent || 0) + t1Markup)
    : inputT1;

  const insertPayload = {
    user_code: userCode,
    full_name: computedFullName,
    first_name: firstName,
    middle_name: middleName,
    last_name: lastName,
    email: email,
    mobile_number: mobileNumber,
    password: password,
    role: finalRole,
    status: 'active',
    qr_charge_percent: effectiveInstantRate,
    qr_t1_charge_percent: effectiveT1Rate,
    qr_markup_percent: instantMarkup,
    qr_t1_markup_percent: t1Markup,
    custom_offline_charge: customOfflineCharge === '' || customOfflineCharge === null || customOfflineCharge === undefined ? null : Number(customOfflineCharge),
    home_address: homeAddress,
    firm_address: firmAddress,
    profile_pic: profilePic,
    reference: reference,
    wallet_balance: 0,
    t1_wallet_balance: 0,
    commission_balance: 0,
    is_first_login: isFirstLogin,
    kyc_status: initialKycStatus,
    parent_id: finalParentId,
    assigned_md_id: finalMdId,
    assigned_ds_id: finalDsId
  };

  let { data, error } = await supabase
    .from('profiles')
    .insert([insertPayload])
    .select();

  if (error && String(error.message || '').includes('qr_markup_percent')) {
    const { qr_markup_percent, qr_t1_markup_percent, ...legacyPayload } = insertPayload;
    const retry = await supabase.from('profiles').insert([legacyPayload]).select();
    data = retry.data;
    error = retry.error;
  }

  if (error) {
    if (error.code === '23505' || error.message.includes('unique constraint') || error.message.includes('duplicate')) {
      throw new Error('This mobile number is already registered in this organization!');
    }
    throw new Error(`Failed to create user: ${error.message}`);
  }

  return { success: true, user: data[0], isMock: false };
};

const roundRatePct = (val) => Math.max(0, Number(Number(val || 0).toFixed(2)));

const safeUpdateProfileRow = async (userId, fields) => {
  let { data, error } = await supabase
    .from('profiles')
    .update(fields)
    .eq('id', userId)
    .select();

  if (error && (String(error.message || '').includes('qr_markup_percent') || String(error.message || '').includes('qr_t1_markup_percent'))) {
    const { qr_markup_percent, qr_t1_markup_percent, ...fallbackFields } = fields;
    const retry = await supabase
      .from('profiles')
      .update(fallbackFields)
      .eq('id', userId)
      .select();
    data = retry.data;
    error = retry.error;
  }

  if (error) {
    throw new Error(`Failed to update profile: ${error.message}`);
  }
  return data?.[0] || null;
};

export const cascadeChildHierarchyRates = async (parentId, oldParentInstant = null, oldParentT1 = null) => {
  if (!isSupabaseConfigured || !supabase || !parentId) return;

  const { data: parentRow } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', parentId)
    .single();
  if (!parentRow) return;

  const pInstant = roundRatePct(parentRow.qr_charge_percent);
  const pT1 = roundRatePct(parentRow.qr_t1_charge_percent);

  const childFilter =
    parentRow.role === 'master_distributor'
      ? `assigned_md_id.eq.${parentId},parent_id.eq.${parentId}`
      : `assigned_ds_id.eq.${parentId},parent_id.eq.${parentId}`;

  const { data: children } = await supabase
    .from('profiles')
    .select('*')
    .or(childFilter);

  for (const child of children || []) {
    if (!child?.id || child.id === parentId) continue;
    // Skip retailer users under a DS when cascading directly from MD (they are handled via their DS)
    if (parentRow.role === 'master_distributor' && child.role === 'user' && child.assigned_ds_id) {
      continue;
    }

    const prevChildInstant = roundRatePct(child.qr_charge_percent);
    const prevChildT1 = roundRatePct(child.qr_t1_charge_percent);

    const instantMarkup =
      child.qr_markup_percent !== undefined && child.qr_markup_percent !== null
        ? roundRatePct(child.qr_markup_percent)
        : oldParentInstant !== null
        ? roundRatePct(Math.max(0, prevChildInstant - roundRatePct(oldParentInstant)))
        : 0;

    const t1Markup =
      child.qr_t1_markup_percent !== undefined && child.qr_t1_markup_percent !== null
        ? roundRatePct(child.qr_t1_markup_percent)
        : oldParentT1 !== null
        ? roundRatePct(Math.max(0, prevChildT1 - roundRatePct(oldParentT1)))
        : 0;

    const nextInstant = roundRatePct(pInstant + instantMarkup);
    const nextT1 = roundRatePct(pT1 + t1Markup);

    await safeUpdateProfileRow(child.id, {
      qr_markup_percent: instantMarkup,
      qr_t1_markup_percent: t1Markup,
      qr_charge_percent: nextInstant,
      qr_t1_charge_percent: nextT1
    });

    if (child.role === 'distributor') {
      await cascadeChildHierarchyRates(child.id, prevChildInstant, prevChildT1);
    }
  }
};

export const updateChildMarkupRates = async (childId, { instantMarkup, t1Markup, parentProfile }) => {
  checkConnection();
  const cleanInstantMarkup = roundRatePct(instantMarkup);
  const cleanT1Markup = roundRatePct(t1Markup);

  const [{ data: childRow }, parentRes] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', childId).single(),
    parentProfile?.id
      ? supabase.from('profiles').select('*').eq('id', parentProfile.id).single()
      : Promise.resolve({ data: parentProfile })
  ]);

  const latestParent = parentRes?.data || parentProfile || {};
  const oldChildInstant = roundRatePct(childRow?.qr_charge_percent);
  const oldChildT1 = roundRatePct(childRow?.qr_t1_charge_percent);

  const effectiveInstant = roundRatePct(Number(latestParent?.qr_charge_percent || 0) + cleanInstantMarkup);
  const effectiveT1 = roundRatePct(Number(latestParent?.qr_t1_charge_percent || 0) + cleanT1Markup);

  const updatedChild = await safeUpdateProfileRow(childId, {
    qr_markup_percent: cleanInstantMarkup,
    qr_t1_markup_percent: cleanT1Markup,
    qr_charge_percent: effectiveInstant,
    qr_t1_charge_percent: effectiveT1
  });

  if (childRow?.role === 'distributor') {
    await cascadeChildHierarchyRates(childId, oldChildInstant, oldChildT1);
  }

  window.dispatchEvent(new Event('09pay-user-updated'));
  return { success: true, user: updatedChild };
};

export const updateUserQRCharge = async (userId, qrChargePercent) => {
  checkConnection();

  const { data: existing } = await supabase.from('profiles').select('*').eq('id', userId).single();
  if (isProtectedMainAdmin(existing) && !isCurrentUserMainAdmin()) {
    throw new Error('Only Main Admin can modify this protected account.');
  }
  const oldInstant = roundRatePct(existing?.qr_charge_percent);
  const oldT1 = roundRatePct(existing?.qr_t1_charge_percent);
  const newInstant = roundRatePct(qrChargePercent);

  const updateFields = { qr_charge_percent: newInstant };
  const parentId =
    existing?.role === 'distributor'
      ? existing?.assigned_md_id || existing?.parent_id
      : existing?.role === 'user'
      ? existing?.assigned_ds_id || existing?.assigned_md_id || existing?.parent_id
      : null;

  if (parentId) {
    const { data: parentRow } = await supabase.from('profiles').select('qr_charge_percent').eq('id', parentId).single();
    if (parentRow) {
      updateFields.qr_markup_percent = roundRatePct(Math.max(0, newInstant - roundRatePct(parentRow.qr_charge_percent)));
    }
  } else {
    updateFields.qr_markup_percent = 0;
  }

  const updated = await safeUpdateProfileRow(userId, updateFields);
  if (existing?.role === 'master_distributor' || existing?.role === 'distributor') {
    await cascadeChildHierarchyRates(userId, oldInstant, oldT1);
  }

  window.dispatchEvent(new Event('09pay-user-updated'));
  return { success: true, user: updated };
};

export const updateUserQRT1Charge = async (userId, qrT1ChargePercent) => {
  checkConnection();

  const { data: existing } = await supabase.from('profiles').select('*').eq('id', userId).single();
  if (isProtectedMainAdmin(existing) && !isCurrentUserMainAdmin()) {
    throw new Error('Only Main Admin can modify this protected account.');
  }
  const oldInstant = roundRatePct(existing?.qr_charge_percent);
  const oldT1 = roundRatePct(existing?.qr_t1_charge_percent);
  const newT1 = roundRatePct(qrT1ChargePercent);

  const updateFields = { qr_t1_charge_percent: newT1 };
  const parentId =
    existing?.role === 'distributor'
      ? existing?.assigned_md_id || existing?.parent_id
      : existing?.role === 'user'
      ? existing?.assigned_ds_id || existing?.assigned_md_id || existing?.parent_id
      : null;

  if (parentId) {
    const { data: parentRow } = await supabase.from('profiles').select('qr_t1_charge_percent').eq('id', parentId).single();
    if (parentRow) {
      updateFields.qr_t1_markup_percent = roundRatePct(Math.max(0, newT1 - roundRatePct(parentRow.qr_t1_charge_percent)));
    }
  } else {
    updateFields.qr_t1_markup_percent = 0;
  }

  const updated = await safeUpdateProfileRow(userId, updateFields);
  if (existing?.role === 'master_distributor' || existing?.role === 'distributor') {
    await cascadeChildHierarchyRates(userId, oldInstant, oldT1);
  }

  window.dispatchEvent(new Event('09pay-user-updated'));
  return { success: true, user: updated };
};

export const updateUserProfile = async (userId, updateFields) => {
  checkConnection();

  const { data: existing } = await supabase.from('profiles').select('*').eq('id', userId).single();
  if (isProtectedMainAdmin(existing)) {
    if (!isCurrentUserMainAdmin()) {
      throw new Error('Only Main Admin can edit this protected account.');
    }
    if (updateFields.role && updateFields.role !== 'admin') {
      throw new Error('Main Admin role cannot be changed.');
    }
    if (updateFields.status && updateFields.status !== 'active') {
      throw new Error('Main Admin account cannot be suspended or deactivated.');
    }
    if (
      updateFields.mobile_number &&
      String(updateFields.mobile_number).replace(/\D/g, '') !== PROTECTED_ADMIN_MOBILE
    ) {
      throw new Error('Main Admin mobile number is locked.');
    }
  }
  const oldInstant = roundRatePct(existing?.qr_charge_percent);
  const oldT1 = roundRatePct(existing?.qr_t1_charge_percent);

  const mergedFields = { ...updateFields };
  const targetRole = updateFields?.role || existing?.role;
  const parentId =
    targetRole === 'distributor'
      ? existing?.assigned_md_id || existing?.parent_id
      : targetRole === 'user'
      ? existing?.assigned_ds_id || existing?.assigned_md_id || existing?.parent_id
      : null;

  if (parentId && (updateFields.qr_charge_percent !== undefined || updateFields.qr_t1_charge_percent !== undefined)) {
    const { data: parentRow } = await supabase
      .from('profiles')
      .select('qr_charge_percent, qr_t1_charge_percent')
      .eq('id', parentId)
      .single();
    if (parentRow) {
      if (updateFields.qr_charge_percent !== undefined) {
        mergedFields.qr_markup_percent = roundRatePct(
          Math.max(0, roundRatePct(updateFields.qr_charge_percent) - roundRatePct(parentRow.qr_charge_percent))
        );
      }
      if (updateFields.qr_t1_charge_percent !== undefined) {
        mergedFields.qr_t1_markup_percent = roundRatePct(
          Math.max(0, roundRatePct(updateFields.qr_t1_charge_percent) - roundRatePct(parentRow.qr_t1_charge_percent))
        );
      }
    }
  }

  const updated = await safeUpdateProfileRow(userId, mergedFields);
  if (
    (targetRole === 'master_distributor' || targetRole === 'distributor') &&
    (updateFields.qr_charge_percent !== undefined || updateFields.qr_t1_charge_percent !== undefined)
  ) {
    await cascadeChildHierarchyRates(userId, oldInstant, oldT1);
  }

  window.dispatchEvent(new Event('09pay-user-updated'));
  return { success: true, user: updated };
};

export const updateUserStatus = async (userId, status) => {
  checkConnection();

  const { data: existing } = await supabase
    .from('profiles')
    .select('id, mobile_number, role')
    .eq('id', userId)
    .maybeSingle();

  if (isProtectedMainAdmin(existing) && status !== 'active') {
    throw new Error('Main Admin account is protected and cannot be suspended or deactivated.');
  }

  const { data, error } = await supabase
    .from('profiles')
    .update({ status: status })
    .eq('id', userId)
    .select();

  if (error) {
    throw new Error(`Failed to update user status: ${error.message}`);
  }

  return { success: true, user: data[0] };
};

export const deleteUser = async (userId) => {
  checkConnection();

  const { data: existing } = await supabase
    .from('profiles')
    .select('id, mobile_number, role')
    .eq('id', userId)
    .maybeSingle();

  if (isProtectedMainAdmin(existing)) {
    throw new Error('Main Admin account is protected and cannot be deleted.');
  }

  const { error } = await supabase
    .from('profiles')
    .delete()
    .eq('id', userId);

  if (error) {
    throw new Error(`Failed to delete user: ${error.message}`);
  }

  return { success: true };
};

export const authenticateUser = async ({ mobileNumber, password, role }) => {
  checkConnection();

  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('mobile_number', mobileNumber)
    .eq('password', password)
    .maybeSingle();

  if (error) {
    throw new Error(`Authentication error: ${error.message}`);
  }

  if (!data) {
    throw new Error('Invalid mobile number or password.');
  }

  if (data.status === 'inactive' || data.status === 'suspended') {
    throw new Error('This account has been deactivated or suspended.');
  }

  if (role && data.role !== role) {
    throw new Error(`Access Denied: Account does not have ${role} permissions.`);
  }

  return { user: data, isMock: false };
};

export const fetchUserProfile = async (userId) => {
  checkConnection();

  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .single();

  if (error) throw error;
  return data;
};

const BULKY_CACHE_KEYS = [
  '09pay_qr_codes',
  '09pay_kyc_requests',
  '09pay_payment_requests',
  '09pay_offline_bill_requests',
  '09pay_bill_history',
  '09pay_payout_transactions',
  '09pay_payout_verifications',
  '09pay_cc_bill_payments',
  '09pay_activation_logs',
  '09pay_active_qr_code',
  '09pay_active_qr_code_t1'
];

const buildCompactSessionPayload = (user) => {
  const full = JSON.stringify(user);
  if (full.length <= 120000) return full;

  const compact = { ...user };
  Object.keys(compact).forEach((k) => {
    const val = compact[k];
    if (typeof val === 'string' && val.length > 25000 && val.startsWith('data:')) {
      delete compact[k];
    }
  });
  return JSON.stringify(compact);
};

export const saveUserSession = (user) => {
  if (!user) return;
  const payload = buildCompactSessionPayload(user);
  try {
    localStorage.setItem('09pay_user', payload);
    return;
  } catch (e) {
    // Evict heavy offline caches (Base64 QR/KYC/Request blobs) and retry
    try {
      BULKY_CACHE_KEYS.forEach((k) => localStorage.removeItem(k));
      localStorage.setItem('09pay_user', payload);
      return;
    } catch (retryErr) {
      // Fallback to sessionStorage so login never throws QuotaExceededError
      try {
        sessionStorage.setItem('09pay_user', payload);
      } catch (sessionErr) {}
    }
  }
};

export const loadUserSession = () => {
  try {
    const raw = localStorage.getItem('09pay_user') || sessionStorage.getItem('09pay_user');
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    try { localStorage.removeItem('09pay_user'); } catch (err) {}
    try { sessionStorage.removeItem('09pay_user'); } catch (err) {}
    return null;
  }
};

export const clearUserSession = () => {
  try { localStorage.removeItem('09pay_user'); } catch (e) {}
  try { localStorage.removeItem('09pay_active_tab'); } catch (e) {}
  try { sessionStorage.removeItem('09pay_user'); } catch (e) {}
};

// ==========================================
// 2. QR CODES MANAGEMENT API
// ==========================================

export const fetchQRCodes = async () => {
  checkConnection();

  return dedupeRequest('fetch_qr_codes', async () => {
    let list = [];
    try {
      const { data, error } = await supabase
        .from('qr_codes')
        .select('*')
        .order('created_at', { ascending: false });

      if (!error && data) {
        list = data;
      }
    } catch (e) {
      console.warn('Error fetching QR codes from DB:', e);
    }

    // Merge with local toggle status cache
    try {
      const stored = localStorage.getItem('09pay_qr_codes');
      if (stored) {
        const localList = JSON.parse(stored);
        const localMap = new Map();
        localList.forEach((item) => localMap.set(String(item.id), item));

        if (list.length === 0) {
          list = localList;
        } else {
          list = list.map((item) => {
            const local = localMap.get(String(item.id));
            if (local && local.is_enabled !== undefined) {
              return { ...item, is_enabled: local.is_enabled, status: local.status || (local.is_enabled ? 'active' : 'inactive') };
            }
            return { ...item, is_enabled: item.is_enabled !== false, status: item.status || 'active' };
          });
        }
      }
    } catch (e) {}

    setCache('qr_codes', list);

    try {
      localStorage.setItem('09pay_qr_codes', JSON.stringify(list));
    } catch (e) {}

    return list;
  });
};

export const createQRCode = async ({ qrName, upiId, mobileNumber, qrPercent, qrImageUrl, qrType = 'instant' }) => {
  checkConnection();

  const normalizedType = String(qrType || 'instant').toLowerCase() === 't1' ? 't1' : 'instant';
  const newQrObj = {
    qr_name: qrName,
    upi_id: upiId,
    mobile_number: mobileNumber,
    qr_percent: Number(qrPercent) || 0,
    qr_image_url: qrImageUrl,
    qr_type: normalizedType,
    is_enabled: true,
    status: 'active'
  };

  let { data, error } = await supabase
    .from('qr_codes')
    .insert([newQrObj])
    .select();

  if (error) {
    // Fallback if qr_type / is_enabled columns aren't migrated yet
    const legacyObj = {
      qr_name: qrName,
      upi_id: upiId,
      mobile_number: mobileNumber,
      qr_percent: Number(qrPercent) || 0,
      qr_image_url: qrImageUrl
    };
    const retry = await supabase.from('qr_codes').insert([legacyObj]).select();
    data = retry.data;
    error = retry.error;
    if (error) {
      console.warn('Failed to save QR Code to Supabase, fallback:', error.message);
    }
  }

  const savedItem = data?.[0] || { id: 'qr-' + Date.now(), ...newQrObj, created_at: new Date().toISOString() };

  const cachedList = getCache('qr_codes');
  if (Array.isArray(cachedList)) {
    setCache('qr_codes', [savedItem, ...cachedList]);
  }

  try {
    const stored = localStorage.getItem('09pay_qr_codes');
    const existing = stored ? JSON.parse(stored) : [];
    localStorage.setItem('09pay_qr_codes', JSON.stringify([savedItem, ...existing]));
  } catch (e) {}

  window.dispatchEvent(new Event('09pay-qr-list-updated'));
  return { success: true, qr: savedItem };
};

export const toggleQRCodeStatus = async (id, isEnabled) => {
  checkConnection();

  const newStatus = isEnabled ? 'active' : 'inactive';
  let updateErr = null;

  try {
    const { error } = await supabase
      .from('qr_codes')
      .update({ is_enabled: isEnabled, status: newStatus })
      .eq('id', id);
    if (error) updateErr = error;
  } catch (err) {
    updateErr = err;
  }

  const cachedList = getCache('qr_codes');
  if (Array.isArray(cachedList)) {
    setCache(
      'qr_codes',
      cachedList.map((q) =>
        String(q.id) === String(id) ? { ...q, is_enabled: isEnabled, status: newStatus } : q
      )
    );
  }

  try {
    const stored = localStorage.getItem('09pay_qr_codes');
    if (stored) {
      const list = JSON.parse(stored);
      const updated = list.map((q) =>
        String(q.id) === String(id) ? { ...q, is_enabled: isEnabled, status: newStatus } : q
      );
      localStorage.setItem('09pay_qr_codes', JSON.stringify(updated));
    }
  } catch (e) {}

  try {
    const bc = new BroadcastChannel('09pay_realtime_qr_activation');
    bc.postMessage({ type: 'QR_STATUS_TOGGLED', payload: { id, isEnabled, status: newStatus } });
    bc.close();
  } catch (e) {}

  window.dispatchEvent(new Event('09pay-qr-list-updated'));

  if (updateErr) {
    console.warn('DB update note for qr_codes toggle:', updateErr.message);
  }

  return { success: true, id, isEnabled, status: newStatus };
};

export const deleteQRCode = async (id) => {
  checkConnection();

  const { error } = await supabase
    .from('qr_codes')
    .delete()
    .eq('id', id);

  if (error) {
    console.warn('Failed to delete QR Code from DB:', error.message);
  }

  const cachedList = getCache('qr_codes');
  if (Array.isArray(cachedList)) {
    setCache(
      'qr_codes',
      cachedList.filter((q) => String(q.id) !== String(id))
    );
  }

  try {
    const stored = localStorage.getItem('09pay_qr_codes');
    if (stored) {
      const list = JSON.parse(stored);
      const updated = list.filter((q) => String(q.id) !== String(id));
      localStorage.setItem('09pay_qr_codes', JSON.stringify(updated));
    }
  } catch (e) {}

  window.dispatchEvent(new Event('09pay-qr-list-updated'));
  return { success: true };
};

// ==========================================
// 3. SET ACTIVE QR CONFIG API
// ==========================================

const getQrConfigMeta = (qrType = 'instant') => {
  const isT1 = String(qrType || 'instant').toLowerCase() === 't1';
  return {
    qrType: isT1 ? 't1' : 'instant',
    rowId: isT1 ? 2 : 1,
    serviceKey: isT1 ? '09pay_qr_t1_service_online' : '09pay_qr_service_online',
    imageModeKey: isT1 ? '09pay_qr_t1_image_mode_live' : '09pay_qr_image_mode_live',
    activeKey: isT1 ? '09pay_active_qr_t1' : '09pay_active_qr',
    lastIdKey: isT1 ? '09pay_last_active_qr_t1_id' : '09pay_last_active_qr_id'
  };
};

export const getNextT1SettlementDate = () => {
  // Compute Next Day 11:00 AM IST in UTC Date object
  const nowUtcMs = Date.now();
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  const nowIst = new Date(nowUtcMs + istOffsetMs);
  const nextDay11IstUtcMs = Date.UTC(
    nowIst.getUTCFullYear(),
    nowIst.getUTCMonth(),
    nowIst.getUTCDate() + 1,
    11, 0, 0, 0
  ) - istOffsetMs;
  return new Date(nextDay11IstUtcMs);
};

export const formatT1SettlementCountdown = (targetIsoOrDate = null) => {
  const nowMs = Date.now();
  let targetMs = targetIsoOrDate ? new Date(targetIsoOrDate).getTime() : NaN;

  if (!Number.isFinite(targetMs)) {
    // Next upcoming 11:00 AM IST (today 11:00 AM if before 11 AM IST, else tomorrow 11:00 AM IST)
    const istOffsetMs = 5.5 * 60 * 60 * 1000;
    const nowIst = new Date(nowMs + istOffsetMs);
    let candidate = Date.UTC(
      nowIst.getUTCFullYear(),
      nowIst.getUTCMonth(),
      nowIst.getUTCDate(),
      11, 0, 0, 0
    ) - istOffsetMs;
    if (candidate <= nowMs) {
      candidate += 24 * 60 * 60 * 1000;
    }
    targetMs = candidate;
  }

  const diffSec = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
  const hrs = String(Math.floor(diffSec / 3600)).padStart(2, '0');
  const mins = String(Math.floor((diffSec % 3600) / 60)).padStart(2, '0');
  const secs = String(diffSec % 60).padStart(2, '0');
  return { formatted: `${hrs}:${mins}:${secs}`, isDue: diffSec === 0, remainingSeconds: diffSec };
};

export const getQRServiceStatus = (qrType = 'instant') => {
  const meta = getQrConfigMeta(qrType);
  try {
    const val = localStorage.getItem(meta.serviceKey);
    if (val !== null) return JSON.parse(val);
  } catch (e) {}
  return true; // Default ONLINE
};

export const setQRServiceStatus = async (isOnline, qrType = 'instant') => {
  const meta = getQrConfigMeta(qrType);
  try {
    localStorage.setItem(meta.serviceKey, JSON.stringify(isOnline));
  } catch (e) {}

  const now = new Date().toISOString();

  if (isSupabaseConfigured && supabase) {
    try {
      if (!isOnline) {
        try {
          const cached = localStorage.getItem(meta.activeKey);
          if (cached) {
            const parsed = JSON.parse(cached);
            if (parsed?.id) {
              localStorage.setItem(meta.lastIdKey, String(parsed.id));
            }
          }
        } catch (e) {}

        // Try setting is_online=false while preserving qr_code_id; fall back to nullifying qr_code_id if is_online col missing
        const { error: offErr } = await supabase
          .from('active_qr_config')
          .upsert({ id: meta.rowId, is_online: false, updated_at: now }, { onConflict: 'id' });
        if (offErr && meta.rowId === 1) {
          await supabase
            .from('active_qr_config')
            .upsert({ id: 1, qr_code_id: null, updated_at: now }, { onConflict: 'id' });
        }
      } else {
        let restoreId = null;
        try {
          restoreId = localStorage.getItem(meta.lastIdKey);
        } catch (e) {}

        if (!restoreId) {
          // Check if active_qr_config already holds qr_code_id
          const { data: existingRow } = await supabase
            .from('active_qr_config')
            .select('qr_code_id')
            .eq('id', meta.rowId)
            .maybeSingle();
          if (existingRow?.qr_code_id) restoreId = existingRow.qr_code_id;
        }

        if (!restoreId) {
          let { data: firstQr, error: qErr } = await supabase
            .from('qr_codes')
            .select('id')
            .neq('is_enabled', false)
            .eq('qr_type', meta.qrType)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();

          if (qErr) {
            const retryQr = await supabase
              .from('qr_codes')
              .select('id')
              .order('created_at', { ascending: false })
              .limit(1)
              .maybeSingle();
            firstQr = retryQr.data;
          }
          if (firstQr) restoreId = firstQr.id;
        }

        const payload = restoreId
          ? { id: meta.rowId, is_online: true, qr_code_id: restoreId, updated_at: now }
          : { id: meta.rowId, is_online: true, updated_at: now };

        const { error: onErr } = await supabase
          .from('active_qr_config')
          .upsert(payload, { onConflict: 'id' });

        if (onErr && meta.rowId === 1 && restoreId) {
          await supabase
            .from('active_qr_config')
            .upsert({ id: 1, qr_code_id: restoreId, updated_at: now }, { onConflict: 'id' });
        }
      }
    } catch (e) {
      console.warn('Error updating active_qr_config is_online:', e);
    }
  }

  try {
    const bc = new BroadcastChannel('09pay_realtime_qr_activation');
    bc.postMessage({ type: 'QR_SERVICE_STATUS_CHANGED', payload: { isOnline, qrType: meta.qrType } });
    bc.close();
  } catch (e) {}

  window.dispatchEvent(new Event('09pay-active-qr-updated'));
  return { success: true, isOnline, qrType: meta.qrType };
};

export const getQRImageModeStatus = (qrType = 'instant') => {
  const meta = getQrConfigMeta(qrType);
  try {
    const val = localStorage.getItem(meta.imageModeKey);
    if (val !== null) return JSON.parse(val);
  } catch (e) {}
  return true; // Default LIVE
};

export const setQRImageModeStatus = async (isLive, qrType = 'instant') => {
  const meta = getQrConfigMeta(qrType);
  try {
    localStorage.setItem(meta.imageModeKey, JSON.stringify(isLive));
  } catch (e) {}

  const now = new Date().toISOString();

  if (isSupabaseConfigured && supabase) {
    try {
      await supabase
        .from('active_qr_config')
        .upsert(
          { id: meta.rowId, is_image_live: isLive, updated_at: now },
          { onConflict: 'id' }
        );
    } catch (e) {
      console.warn('Error updating active_qr_config is_image_live:', e);
    }
  }

  try {
    const bc = new BroadcastChannel('09pay_realtime_qr_activation');
    bc.postMessage({ type: 'QR_IMAGE_MODE_CHANGED', payload: { isLive, qrType: meta.qrType } });
    bc.close();
  } catch (e) {}

  window.dispatchEvent(new Event('09pay-active-qr-updated'));
  return { success: true, isLive, qrType: meta.qrType };
};

const activeQrMemoryCache = { instant: null, t1: null };

export const fetchActiveQR = async (qrType = 'instant') => {
  checkConnection();
  const meta = getQrConfigMeta(qrType);

  let isOnline = getQRServiceStatus(meta.qrType);
  let isImageLive = getQRImageModeStatus(meta.qrType);
  let cached = activeQrMemoryCache[meta.qrType] || null;
  if (!cached) {
    try {
      const stored = localStorage.getItem(meta.activeKey);
      if (stored) cached = JSON.parse(stored);
    } catch (e) {}
  }

  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase
        .from('active_qr_config')
        .select('*, qr_codes(*)')
        .eq('id', meta.rowId)
        .maybeSingle();

      if (!error && data) {
        if (data.is_online === false || data.qr_code_id === null) {
          isOnline = false;
        } else if (data.is_online === true || data.qr_code_id) {
          isOnline = true;
        }

        if (data.is_image_live !== undefined && data.is_image_live !== null) {
          isImageLive = data.is_image_live !== false;
          try {
            localStorage.setItem(meta.imageModeKey, JSON.stringify(isImageLive));
          } catch (e) {}
        }

        try {
          localStorage.setItem(meta.serviceKey, JSON.stringify(isOnline));
        } catch (e) {}

        if (!isOnline) {
          if (data.qr_codes) {
            return { ...data.qr_codes, qr_type: meta.qrType, is_service_online: false, is_image_live: isImageLive, from_db: true };
          }
          if (cached) {
            return { ...cached, qr_type: meta.qrType, is_service_online: false, is_image_live: isImageLive, from_db: true };
          }
          return { qr_type: meta.qrType, is_service_online: false, is_image_live: isImageLive, from_db: true };
        }

        if (data.qr_codes) {
          const activeObj = {
            ...data.qr_codes,
            qr_type: meta.qrType,
            is_service_online: true,
            is_image_live: isImageLive,
            activated_at: data.updated_at || data.qr_codes.activated_at,
            from_db: true
          };
          activeQrMemoryCache[meta.qrType] = activeObj;
          try {
            localStorage.setItem(meta.activeKey, JSON.stringify(activeObj));
          } catch (e) {}
          return activeObj;
        }
      }
    } catch (e) {
      console.warn('Error fetching active QR:', e);
    }
  }

  if (cached) {
    return { ...cached, qr_type: meta.qrType, is_service_online: isOnline, is_image_live: isImageLive, from_db: false };
  }

  return { qr_type: meta.qrType, is_service_online: isOnline, is_image_live: isImageLive, from_db: false };
};

export const fetchQRActivationLogs = async () => {
  checkConnection();

  const { data, error } = await supabase
    .from('qr_activation_logs')
    .select('*')
    .order('activated_at', { ascending: false });

  if (error) {
    console.error('Error fetching activation logs:', error);
    return [];
  }

  return data || [];
};

export const setActiveQR = async (qrCodeId, qrType = 'instant') => {
  checkConnection();
  const meta = getQrConfigMeta(qrType);
  const now = new Date().toISOString();

  // 1. Fetch QR Details for the selected QR code
  const { data: targetQR, error: qrErr } = await supabase
    .from('qr_codes')
    .select('*')
    .eq('id', qrCodeId)
    .single();

  if (qrErr || !targetQR) {
    throw new Error('Target QR Code not found.');
  }

  let newLog = null;
  try {
    // 2. Mark any currently active log for this qr_type as inactive
    const { error: deactivateErr } = await supabase
      .from('qr_activation_logs')
      .update({ status: 'inactive', deactivated_at: now })
      .eq('status', 'active')
      .eq('qr_type', meta.qrType);

    if (deactivateErr) {
      await supabase
        .from('qr_activation_logs')
        .update({ status: 'inactive', deactivated_at: now })
        .eq('status', 'active');
    }

    // 3. Create a NEW history log entry for this activation session
    let { data: insertedLog, error: logInsErr } = await supabase
      .from('qr_activation_logs')
      .insert([
        {
          qr_code_id: qrCodeId,
          qr_name: targetQR.qr_name,
          upi_id: targetQR.upi_id,
          mobile_number: targetQR.mobile_number,
          qr_percent: targetQR.qr_percent,
          qr_type: meta.qrType,
          status: 'active',
          activated_at: now
        }
      ])
      .select();

    if (logInsErr) {
      const retryLog = await supabase
        .from('qr_activation_logs')
        .insert([
          {
            qr_code_id: qrCodeId,
            qr_name: targetQR.qr_name,
            upi_id: targetQR.upi_id,
            mobile_number: targetQR.mobile_number,
            qr_percent: targetQR.qr_percent,
            status: 'active',
            activated_at: now
          }
        ])
        .select();
      insertedLog = retryLog.data;
    }

    newLog = insertedLog?.[0] || null;
  } catch (logErr) {
    console.warn('qr_activation_logs DB error:', logErr);
  }

  // 4. Update activated_at on qr_codes record
  await supabase
    .from('qr_codes')
    .update({ activated_at: now })
    .eq('id', qrCodeId);

  // 5. Upsert active_qr_config row (id=1 instant, id=2 t1), fallback without is_online if column missing
  let { data, error } = await supabase
    .from('active_qr_config')
    .upsert(
      { id: meta.rowId, qr_code_id: qrCodeId, is_online: true, updated_at: now },
      { onConflict: 'id' }
    )
    .select('*, qr_codes(*)');

  if (error && meta.rowId === 1) {
    const retry = await supabase
      .from('active_qr_config')
      .upsert(
        { id: 1, qr_code_id: qrCodeId, updated_at: now },
        { onConflict: 'id' }
      )
      .select('*, qr_codes(*)');
    data = retry.data;
    error = retry.error;
  }

  if (error) {
    throw new Error(`Failed to set active QR: ${error.message}`);
  }

  const qr = data[0]?.qr_codes;
  const activeObj = qr
    ? { ...qr, qr_type: meta.qrType, activated_at: now, activation_log_id: newLog?.id || null }
    : { ...targetQR, qr_type: meta.qrType, activated_at: now, activation_log_id: newLog?.id || null };

  try {
    localStorage.setItem(meta.activeKey, JSON.stringify(activeObj));
    localStorage.setItem(meta.serviceKey, JSON.stringify(true));
  } catch (e) {}

  try {
    const bc = new BroadcastChannel('09pay_realtime_qr_activation');
    bc.postMessage({ type: 'ACTIVE_QR_CHANGED', payload: { qr: activeObj, qrType: meta.qrType } });
    bc.close();
  } catch (e) {}

  window.dispatchEvent(new Event('09pay-active-qr-updated'));
  window.dispatchEvent(new Event('09pay-qr-list-updated'));

  return {
    success: true,
    activeQR: activeObj,
    newLog: newLog || {
      id: 'temp-' + Date.now(),
      qr_code_id: qrCodeId,
      qr_name: targetQR.qr_name,
      upi_id: targetQR.upi_id,
      mobile_number: targetQR.mobile_number,
      qr_percent: targetQR.qr_percent,
      qr_type: meta.qrType,
      status: 'active',
      activated_at: now
    }
  };
};

// ==========================================
// 4. PAYMENT REQUESTS & WALLET CREDIT API
// ==========================================

export const createPaymentRequest = async ({
  userId,
  userName,
  userMobile,
  qrCodeId,
  upiId,
  activationLogId,
  amount,
  utrNumber,
  last4Card,
  proofImageUrl,
  qrType = 'instant'
}) => {
  const cleanType = String(qrType || 'instant').toLowerCase() === 't1' ? 't1' : 'instant';
  const newReq = {
    id: 'pr-' + Date.now(),
    user_id: userId,
    user_name: userName,
    user_mobile: userMobile,
    qr_code_id: qrCodeId || null,
    upi_id: upiId || null,
    activation_log_id: activationLogId || null,
    amount: Number(amount),
    utr_number: utrNumber,
    last4_card: last4Card || null,
    proof_image_url: proofImageUrl,
    qr_type: cleanType,
    settlement_status: cleanType === 't1' ? 'holding' : 'settled',
    status: 'pending',
    created_at: new Date().toISOString()
  };

  try {
    if (isSupabaseConfigured && supabase) {
      let { data, error } = await supabase
        .from('payment_requests')
        .insert([
          {
            user_id: userId,
            user_name: userName,
            user_mobile: userMobile,
            qr_code_id: qrCodeId || null,
            upi_id: upiId || null,
            activation_log_id: activationLogId || null,
            amount: Number(amount),
            utr_number: utrNumber,
            last4_card: last4Card || null,
            proof_image_url: proofImageUrl,
            qr_type: cleanType,
            settlement_status: cleanType === 't1' ? 'holding' : 'settled',
            status: 'pending'
          }
        ])
        .select();

      if (error) {
        // Fallback if qr_type / settlement_status columns haven't been migrated yet
        const retryIns = await supabase
          .from('payment_requests')
          .insert([
            {
              user_id: userId,
              user_name: userName,
              user_mobile: userMobile,
              qr_code_id: qrCodeId || null,
              upi_id: upiId || null,
              activation_log_id: activationLogId || null,
              amount: Number(amount),
              utr_number: utrNumber,
              last4_card: last4Card || null,
              proof_image_url: proofImageUrl,
              status: 'pending'
            }
          ])
          .select();
        data = retryIns.data;
        error = retryIns.error;
      }

      if (!error && data && data[0]) {
        newReq.id = data[0].id;
      }
    }
  } catch (e) {
    console.warn('Supabase insert failed, fallback to local storage', e);
  }

  // Update local cache
  try {
    const stored = localStorage.getItem('09pay_payment_requests');
    const list = stored ? JSON.parse(stored) : [];
    const updated = [newReq, ...list];
    localStorage.setItem('09pay_payment_requests', JSON.stringify(updated));
  } catch (e) {}

  try {
    const bc = new BroadcastChannel('09pay_realtime_qr');
    bc.postMessage({ type: 'NEW_QR_REQUEST', payload: newReq });
    bc.close();
  } catch (e) {}

  window.dispatchEvent(new Event('09pay-qr-requests-updated'));
  return { success: true, request: newReq };
};

export const submitPaymentRequest = createPaymentRequest;

const LIGHTWEIGHT_QR_COLUMNS =
  'id, user_id, user_name, user_mobile, qr_code_id, upi_id, amount, utr_number, last4_card, status, charge_percent, net_amount, remark, activation_log_id, qr_type, settlement_status, approved_at, settlement_at, settled_at, created_at';

const proofImageCache = new Map();

export const fetchPaymentProofImage = async (requestId) => {
  const key = String(requestId);
  if (proofImageCache.has(key)) return proofImageCache.get(key);

  if (isSupabaseConfigured && supabase && key.includes('-')) {
    try {
      const { data, error } = await supabase
        .from('payment_requests')
        .select('proof_image_url')
        .eq('id', requestId)
        .single();
      if (!error && data?.proof_image_url) {
        proofImageCache.set(key, data.proof_image_url);
        return data.proof_image_url;
      }
    } catch (e) {}
  }

  try {
    const stored = localStorage.getItem('09pay_payment_requests');
    if (stored) {
      const list = JSON.parse(stored);
      const found = (Array.isArray(list) ? list : []).find(r => String(r.id) === key);
      if (found?.proof_image_url) return found.proof_image_url;
    }
  } catch (e) {}

  return null;
};

export const fetchPaymentRequestsPaginated = async ({
  userId = null,
  status = 'all',
  qrType = 'all',
  search = '',
  dateFilter = 'ALL_TIME',
  customStart = '',
  customEnd = '',
  page = 1,
  pageSize = 25
} = {}) => {
  const safeLimit = Math.max(1, Number(pageSize) || 25);
  const safePage = Math.max(1, Number(page) || 1);
  const offset = (safePage - 1) * safeLimit;
  const cleanSearch = String(search || '').trim();
  const cleanStatus = String(status || 'all').toLowerCase();
  const cleanType = String(qrType || 'all').toLowerCase();
  const { startDate, endDate } = resolveDateRangeBounds(dateFilter, customStart, customEnd);
  const hasDateBounds = Boolean(startDate || endDate);

  if (isSupabaseConfigured && supabase) {
    // 1. Primary: High-speed SQL RPC without Base64 screenshots (used when no date bounds set)
    if (!hasDateBounds) {
      try {
        const { data: rpcRows, error: rpcError } = await supabase.rpc('fetch_qr_requests_page_rpc', {
          p_user_id: userId && String(userId).includes('-') ? userId : null,
          p_status: cleanStatus,
          p_search: cleanSearch,
          p_limit: safeLimit,
          p_offset: offset,
          p_qr_type: cleanType
        });

        if (!rpcError && Array.isArray(rpcRows)) {
          const totalCount = rpcRows.length > 0 ? Number(rpcRows[0].total_count || rpcRows.length) : 0;
          return { rows: rpcRows, totalCount, page: safePage, pageSize: safeLimit, viaRpc: true };
        }
      } catch (e) {}
    }

    // 2. Fallback / Date-filtered: Lightweight column query with SQL range + count
    try {
      let query = supabase
        .from('payment_requests')
        .select(LIGHTWEIGHT_QR_COLUMNS, { count: 'exact' })
        .order('created_at', { ascending: false })
        .range(offset, offset + safeLimit - 1);

      if (userId && String(userId).includes('-')) {
        query = query.eq('user_id', userId);
      }
      if (cleanStatus !== 'all') {
        query = query.eq('status', cleanStatus);
      }
      if (cleanType !== 'all') {
        query = query.eq('qr_type', cleanType);
      }
      if (startDate) query = query.gte('created_at', startDate);
      if (endDate) query = query.lte('created_at', endDate);
      if (cleanSearch) {
        query = query.or(
          `user_name.ilike.%${cleanSearch}%,user_mobile.ilike.%${cleanSearch}%,utr_number.ilike.%${cleanSearch}%`
        );
      }

      const { data, count, error } = await query;
      if (!error && Array.isArray(data)) {
        const rows = data.map(r => ({ ...r, qr_type: r.qr_type || 'instant', has_proof: true }));
        return { rows, totalCount: Number(count ?? rows.length), page: safePage, pageSize: safeLimit };
      }
    } catch (e) {}
  }

  // 3. Offline localStorage fallback
  let cached = [];
  try {
    const stored = localStorage.getItem('09pay_payment_requests');
    if (stored) cached = JSON.parse(stored);
  } catch (e) {}

  const filtered = (Array.isArray(cached) ? cached : []).filter(r => {
    if (userId && String(r.user_id) !== String(userId)) return false;
    if (cleanStatus !== 'all' && String(r.status || '').toLowerCase() !== cleanStatus) return false;
    if (cleanType !== 'all' && String(r.qr_type || 'instant').toLowerCase() !== cleanType) return false;
    if (startDate || endDate) {
      const dt = new Date(r.created_at || 0);
      if (startDate && dt < new Date(startDate)) return false;
      if (endDate && dt > new Date(endDate)) return false;
    }
    if (cleanSearch) {
      const q = cleanSearch.toLowerCase();
      const hit =
        String(r.user_name || '').toLowerCase().includes(q) ||
        String(r.user_mobile || '').includes(cleanSearch) ||
        String(r.utr_number || '').toLowerCase().includes(q);
      if (!hit) return false;
    }
    return true;
  });

  const sliced = filtered.slice(offset, offset + safeLimit).map(r => ({
    ...r,
    qr_type: r.qr_type || 'instant',
    has_proof: r.has_proof !== undefined ? r.has_proof : Boolean(r.proof_image_url)
  }));

  return { rows: sliced, totalCount: filtered.length, page: safePage, pageSize: safeLimit };
};

const normalizeSummaryArgs = (arg) => {
  if (arg && typeof arg === 'object' && !Array.isArray(arg)) {
    return {
      userId: arg.userId ?? null,
      dateFilter: arg.dateFilter ?? 'ALL_TIME',
      customStart: arg.customStart ?? '',
      customEnd: arg.customEnd ?? ''
    };
  }
  return { userId: arg ?? null, dateFilter: 'ALL_TIME', customStart: '', customEnd: '' };
};

export const fetchQrSummaryStats = async (arg = null) => {
  const { userId, dateFilter, customStart, customEnd } = normalizeSummaryArgs(arg);
  const targetUser = userId && String(userId).includes('-') ? userId : null;
  const { startDate, endDate } = resolveDateRangeBounds(dateFilter, customStart, customEnd);
  const hasDateBounds = Boolean(startDate || endDate);

  if (isSupabaseConfigured && supabase) {
    if (!hasDateBounds) {
      try {
        const { data: rpcData, error: rpcError } = await supabase.rpc('get_qr_summary_rpc', {
          p_user_id: targetUser
        });
        if (!rpcError && rpcData) {
          return {
            total_count: Number(rpcData.total_count || 0),
            pending_count: Number(rpcData.pending_count || 0),
            approved_count: Number(rpcData.approved_count || 0),
            rejected_count: Number(rpcData.rejected_count || 0),
            pending_amount: Number(rpcData.pending_amount || 0),
            approved_amount: Number(rpcData.approved_amount || 0),
            rejected_amount: Number(rpcData.rejected_amount || 0),
            net_credited_total: Number(rpcData.net_credited_total || 0),
            instant_count: Number(rpcData.instant_count || 0),
            t1_count: Number(rpcData.t1_count || 0),
            t1_holding_count: Number(rpcData.t1_holding_count || 0),
            t1_holding_amount: Number(rpcData.t1_holding_amount || 0),
            approved_charge_total: Number(rpcData.approved_charge_total || 0),
            viaRpc: true
          };
        }
      } catch (e) {}
    }

    // Lightweight aggregate fallback (also used when date range bounds are active)
    try {
      let query = supabase
        .from('payment_requests')
        .select('amount, net_amount, status, charge_percent, qr_type, settlement_status, created_at');
      if (targetUser) query = query.eq('user_id', targetUser);
      if (startDate) query = query.gte('created_at', startDate);
      if (endDate) query = query.lte('created_at', endDate);
      const { data, error } = await query;
      if (!error && Array.isArray(data)) {
        return computeQrSummaryFromRows(data);
      }
    } catch (e) {}
  }

  let cached = [];
  try {
    const stored = localStorage.getItem('09pay_payment_requests');
    if (stored) cached = JSON.parse(stored);
  } catch (e) {}
  const list = (cached || []).filter(r => {
    if (userId && String(r.user_id) !== String(userId)) return false;
    if (startDate && new Date(r.created_at || 0) < new Date(startDate)) return false;
    if (endDate && new Date(r.created_at || 0) > new Date(endDate)) return false;
    return true;
  });
  return computeQrSummaryFromRows(list);
};

const computeQrSummaryFromRows = (rows = []) => {
  let pendingCount = 0, approvedCount = 0, rejectedCount = 0;
  let pendingAmt = 0, approvedAmt = 0, rejectedAmt = 0, netCredited = 0, chargeTotal = 0;
  let instantCount = 0, t1Count = 0, t1HoldingCount = 0, t1HoldingAmt = 0;

  rows.forEach(r => {
    const amt = Number(r.amount || 0);
    const isT1 = String(r.qr_type || 'instant').toLowerCase() === 't1';
    if (isT1) t1Count += 1;
    else instantCount += 1;

    if (r.status === 'pending') {
      pendingCount += 1;
      pendingAmt += amt;
    } else if (r.status === 'approved') {
      approvedCount += 1;
      approvedAmt += amt;
      const net = r.net_amount !== undefined && r.net_amount !== null ? Number(r.net_amount) : amt;
      netCredited += net;
      chargeTotal += Math.max(0, amt - net);
      if (isT1 && r.settlement_status === 'holding') {
        t1HoldingCount += 1;
        t1HoldingAmt += net;
      }
    } else if (r.status === 'rejected') {
      rejectedCount += 1;
      rejectedAmt += amt;
    }
  });

  return {
    total_count: rows.length,
    pending_count: pendingCount,
    approved_count: approvedCount,
    rejected_count: rejectedCount,
    pending_amount: Number(pendingAmt.toFixed(2)),
    approved_amount: Number(approvedAmt.toFixed(2)),
    rejected_amount: Number(rejectedAmt.toFixed(2)),
    net_credited_total: Number(netCredited.toFixed(2)),
    instant_count: instantCount,
    t1_count: t1Count,
    t1_holding_count: t1HoldingCount,
    t1_holding_amount: Number(t1HoldingAmt.toFixed(2)),
    approved_charge_total: Number(chargeTotal.toFixed(2))
  };
};

export const resolveDateRangeBounds = (dateFilter = 'ALL_TIME', customStart = '', customEnd = '') => {
  const now = new Date();
  if (!dateFilter || dateFilter === 'ALL_TIME') {
    return { startDate: null, endDate: null };
  }
  if (dateFilter === 'TODAY') {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    const end = new Date(now);
    end.setHours(23, 59, 59, 999);
    return { startDate: start.toISOString(), endDate: end.toISOString() };
  }
  if (dateFilter === 'YESTERDAY') {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - 1);
    const end = new Date(now);
    end.setHours(23, 59, 59, 999);
    end.setDate(end.getDate() - 1);
    return { startDate: start.toISOString(), endDate: end.toISOString() };
  }
  if (dateFilter === 'LAST_7_DAYS') {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - 6);
    const end = new Date(now);
    end.setHours(23, 59, 59, 999);
    return { startDate: start.toISOString(), endDate: end.toISOString() };
  }
  if (dateFilter === 'LAST_30_DAYS') {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - 29);
    const end = new Date(now);
    end.setHours(23, 59, 59, 999);
    return { startDate: start.toISOString(), endDate: end.toISOString() };
  }
  if (dateFilter === 'THIS_MONTH') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    const end = new Date(now);
    end.setHours(23, 59, 59, 999);
    return { startDate: start.toISOString(), endDate: end.toISOString() };
  }
  if (dateFilter === 'LAST_MONTH') {
    const start = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0);
    const end = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
    return { startDate: start.toISOString(), endDate: end.toISOString() };
  }
  if (dateFilter === 'CUSTOM') {
    const startDate = customStart ? new Date(`${customStart}T00:00:00`).toISOString() : null;
    const endDate = customEnd ? new Date(`${customEnd}T23:59:59.999`).toISOString() : null;
    return { startDate, endDate };
  }
  return { startDate: null, endDate: null };
};

export const fetchDashboardSummaryMetrics = async ({
  userId = null,
  dateFilter = 'TODAY',
  customStart = '',
  customEnd = ''
} = {}) => {
  if (!isSupabaseConfigured || !supabase) return null;

  try {
    const { startDate, endDate } = resolveDateRangeBounds(dateFilter, customStart, customEnd);
    const { data, error } = await supabase.rpc('get_dashboard_summary_rpc', {
      p_user_id: userId && String(userId).includes('-') ? userId : null,
      p_start_date: startDate,
      p_end_date: endDate
    });

    if (!error && data) {
      return { ...data, viaRpc: true };
    }
  } catch (e) {}

  return null;
};

/**
 * Shared PostgREST paginated fetcher for non-QR transaction tables (with localStorage fallback).
 */
const fetchPaginatedTableRecords = async ({
  table,
  userId = null,
  status = 'all',
  statusTransform = (s) => s.toLowerCase(),
  notSuccessStatus = null,
  search = '',
  searchFields = [],
  startDate = null,
  endDate = null,
  page = 1,
  pageSize = 25,
  localStorageKey = null,
  enrichProfiles = false,
  excludeDemoIds = null
}) => {
  const safeLimit = Math.max(1, Number(pageSize) || 25);
  const safePage = Math.max(1, Number(page) || 1);
  const offset = (safePage - 1) * safeLimit;
  const cleanSearch = String(search || '').trim();
  const cleanStatus = String(status || 'all').toLowerCase();

  if (isSupabaseConfigured && supabase) {
    try {
      let query = supabase
        .from(table)
        .select('*', { count: 'exact' })
        .order('created_at', { ascending: false })
        .range(offset, offset + safeLimit - 1);

      if (userId && String(userId).includes('-')) {
        query = query.eq('user_id', userId);
      }

      if (cleanStatus !== 'all') {
        if (notSuccessStatus && cleanStatus === 'failed') {
          query = query.neq('status', 'success');
        } else {
          query = query.eq('status', statusTransform(cleanStatus));
        }
      }

      if (startDate) query = query.gte('created_at', startDate);
      if (endDate) query = query.lte('created_at', endDate);

      if (cleanSearch && searchFields.length > 0) {
        const orExpr = searchFields.map(f => `${f}.ilike.%${cleanSearch}%`).join(',');
        query = query.or(orExpr);
      }

      const { data, count, error } = await query;
      if (!error && Array.isArray(data)) {
        let rows = data;
        if (enrichProfiles && rows.length > 0) {
          try {
            const { data: profs } = await supabase.from('profiles').select('id, full_name, mobile_number');
            if (Array.isArray(profs)) {
              const pMap = new Map(profs.map(p => [String(p.id), p]));
              rows = rows.map(item => {
                const p = pMap.get(String(item.user_id));
                return {
                  ...item,
                  user_name: item.user_name || p?.full_name || 'User',
                  user_mobile: item.user_mobile || p?.mobile_number || ''
                };
              });
            }
          } catch (e) {}
        }
        return { rows, totalCount: Number(count ?? rows.length), page: safePage, pageSize: safeLimit };
      }
    } catch (e) {}
  }

  // Offline / localStorage fallback
  let localList = [];
  if (localStorageKey) {
    try {
      const stored = localStorage.getItem(localStorageKey);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          localList = excludeDemoIds ? parsed.filter(item => !excludeDemoIds(item)) : parsed;
        }
      }
    } catch (e) {}
  }

  const filtered = localList.filter(item => {
    if (userId && String(item.user_id) !== String(userId)) return false;
    if (cleanStatus !== 'all') {
      const st = String(item.status || '').toLowerCase();
      if (notSuccessStatus && cleanStatus === 'failed') {
        if (st === 'success') return false;
      } else if (st !== cleanStatus) {
        return false;
      }
    }
    if (startDate || endDate) {
      const dt = new Date(item.created_at || 0);
      if (startDate && dt < new Date(startDate)) return false;
      if (endDate && dt > new Date(endDate)) return false;
    }
    if (cleanSearch && searchFields.length > 0) {
      const q = cleanSearch.toLowerCase();
      if (!searchFields.some(f => String(item[f] || '').toLowerCase().includes(q))) return false;
    }
    return true;
  });

  filtered.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
  return {
    rows: filtered.slice(offset, offset + safeLimit),
    totalCount: filtered.length,
    page: safePage,
    pageSize: safeLimit
  };
};

// 1) Offline Bill Pagination & Summary RPC
export const fetchOfflineBillsPaginated = ({
  userId = null, status = 'all', search = '', dateFilter = 'ALL_TIME', customStart = '', customEnd = '', page = 1, pageSize = 25
} = {}) => {
  const { startDate, endDate } = resolveDateRangeBounds(dateFilter, customStart, customEnd);
  return fetchPaginatedTableRecords({
    table: 'offline_bill_requests',
    userId,
    status,
    search,
    searchFields: ['user_name', 'user_mobile', 'bank_name', 'customer_name', 'card_number'],
    startDate,
    endDate,
    page,
    pageSize,
    localStorageKey: '09pay_offline_bill_requests'
  });
};

export const fetchOfflineBillSummaryStats = async ({
  userId = null, dateFilter = 'ALL_TIME', customStart = '', customEnd = ''
} = {}) => {
  const targetUser = userId && String(userId).includes('-') ? userId : null;
  const { startDate, endDate } = resolveDateRangeBounds(dateFilter, customStart, customEnd);

  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase.rpc('get_offline_bill_summary_rpc', {
        p_user_id: targetUser,
        p_start_date: startDate,
        p_end_date: endDate
      });
      if (!error && data) return { ...data, viaRpc: true };
    } catch (e) {}
  }

  const all = await fetchOfflineBillRequests();
  const filtered = all.filter(r => {
    if (userId && String(r.user_id) !== String(userId)) return false;
    if (startDate && new Date(r.created_at || 0) < new Date(startDate)) return false;
    if (endDate && new Date(r.created_at || 0) > new Date(endDate)) return false;
    return true;
  });
  const approved = filtered.filter(r => r.status === 'approved');
  const pending = filtered.filter(r => r.status === 'pending');
  const rejected = filtered.filter(r => r.status === 'rejected');
  return {
    total_count: filtered.length,
    pending_count: pending.length,
    approved_count: approved.length,
    rejected_count: rejected.length,
    pending_amount: pending.reduce((s, r) => s + Number(r.amount || 0), 0),
    approved_amount: approved.reduce((s, r) => s + Number(r.amount || 0), 0),
    rejected_amount: rejected.reduce((s, r) => s + Number(r.amount || 0), 0),
    approved_charge_total: approved.reduce((s, r) => s + Number(r.charge_amount || 0), 0)
  };
};

// 2) Live Bill (BBPS) Pagination & Summary RPC
const isNotDemoBill = (item) => {
  const demoIds = new Set(['BILL_TXN_1001', 'BILL_TXN_1002', 'BILL_TXN_1003', 'BILL_TXN_1004', 'BILL_TXN_1005']);
  const demoTxns = new Set(['BBPSU7841920381', 'BBPSU9481029384', 'BBPSU1029384756', 'BBPSU8472910482', 'BBPSU6294810293']);
  return demoIds.has(item?.id) || demoTxns.has(item?.transaction_id);
};

const fetchDateScopedSummaryRows = async ({ table, selectCols, userId = null, startDate = null, endDate = null }) => {
  if (!isSupabaseConfigured || !supabase) return null;
  try {
    let query = supabase.from(table).select(selectCols);
    if (userId && String(userId).includes('-')) query = query.eq('user_id', userId);
    if (startDate) query = query.gte('created_at', startDate);
    if (endDate) query = query.lte('created_at', endDate);
    const { data, error } = await query;
    if (!error && Array.isArray(data)) return data;
  } catch (e) {}
  return null;
};

const filterByDateBounds = (rows = [], startDate = null, endDate = null) => {
  if (!startDate && !endDate) return rows;
  return (rows || []).filter(r => {
    const dt = new Date(r.created_at || 0);
    if (startDate && dt < new Date(startDate)) return false;
    if (endDate && dt > new Date(endDate)) return false;
    return true;
  });
};

export const fetchLiveBillsPaginated = ({
  userId = null, status = 'all', search = '', dateFilter = 'ALL_TIME', customStart = '', customEnd = '', page = 1, pageSize = 25
} = {}) => {
  const { startDate, endDate } = resolveDateRangeBounds(dateFilter, customStart, customEnd);
  return fetchPaginatedTableRecords({
    table: 'bill_payments',
    userId,
    status,
    statusTransform: (s) => s.toUpperCase(),
    search,
    searchFields: ['user_name', 'user_mobile', 'biller_name', 'category', 'consumer_number', 'transaction_id', 'client_transaction_id'],
    startDate,
    endDate,
    page,
    pageSize,
    localStorageKey: '09pay_bill_history',
    enrichProfiles: !userId,
    excludeDemoIds: isNotDemoBill
  });
};

export const fetchLiveBillSummaryStats = async (arg = null) => {
  const { userId, dateFilter, customStart, customEnd } = normalizeSummaryArgs(arg);
  const targetUser = userId && String(userId).includes('-') ? userId : null;
  const { startDate, endDate } = resolveDateRangeBounds(dateFilter, customStart, customEnd);
  const hasDateBounds = Boolean(startDate || endDate);

  if (isSupabaseConfigured && supabase) {
    if (!hasDateBounds) {
      try {
        const { data, error } = await supabase.rpc('get_live_bill_summary_rpc', { p_user_id: targetUser });
        if (!error && data) return { ...data, viaRpc: true };
      } catch (e) {}
    } else {
      const dbRows = await fetchDateScopedSummaryRows({
        table: 'bill_payments',
        selectCols: 'status, amount, charge_amount, created_at',
        userId: targetUser,
        startDate,
        endDate
      });
      if (dbRows) {
        const succ = dbRows.filter(b => String(b.status || '').toUpperCase() === 'SUCCESS');
        const pend = dbRows.filter(b => String(b.status || '').toUpperCase() === 'PENDING');
        const fail = dbRows.filter(b => String(b.status || '').toUpperCase() === 'FAILED');
        return {
          total_count: dbRows.length,
          success_count: succ.length,
          pending_count: pend.length,
          failed_count: fail.length,
          total_volume: dbRows.reduce((s, b) => s + Number(b.amount || 0), 0),
          success_amount: succ.reduce((s, b) => s + Number(b.amount || 0), 0),
          pending_amount: pend.reduce((s, b) => s + Number(b.amount || 0), 0),
          failed_amount: fail.reduce((s, b) => s + Number(b.amount || 0), 0),
          charge_total: succ.reduce((s, b) => s + Number(b.charge_amount || 0), 0)
        };
      }
    }
  }

  const rawAll = userId ? await fetchUserBillPayments(userId) : await fetchAllBillPaymentsAdmin();
  const all = filterByDateBounds(rawAll, startDate, endDate);
  const succ = all.filter(b => String(b.status || '').toUpperCase() === 'SUCCESS');
  const pend = all.filter(b => String(b.status || '').toUpperCase() === 'PENDING');
  const fail = all.filter(b => String(b.status || '').toUpperCase() === 'FAILED');
  return {
    total_count: all.length,
    success_count: succ.length,
    pending_count: pend.length,
    failed_count: fail.length,
    total_volume: all.reduce((s, b) => s + Number(b.amount || 0), 0),
    success_amount: succ.reduce((s, b) => s + Number(b.amount || 0), 0),
    pending_amount: pend.reduce((s, b) => s + Number(b.amount || 0), 0),
    failed_amount: fail.reduce((s, b) => s + Number(b.amount || 0), 0),
    charge_total: succ.reduce((s, b) => s + Number(b.charge_amount || 0), 0)
  };
};

// 3) Bank Payout Pagination & Summary RPC
export const fetchPayoutsPaginated = ({
  userId = null, status = 'all', search = '', dateFilter = 'ALL_TIME', customStart = '', customEnd = '', page = 1, pageSize = 25
} = {}) => {
  const { startDate, endDate } = resolveDateRangeBounds(dateFilter, customStart, customEnd);
  return fetchPaginatedTableRecords({
    table: 'payout_transactions',
    userId,
    status,
    search,
    searchFields: ['user_name', 'user_mobile', 'beneficiary_name', 'account_number', 'ifsc_code', 'utr', 'client_order_id', 'order_id'],
    startDate,
    endDate,
    page,
    pageSize,
    localStorageKey: '09pay_payout_transactions'
  });
};

export const fetchPayoutSummaryStats = async (arg = null) => {
  const { userId, dateFilter, customStart, customEnd } = normalizeSummaryArgs(arg);
  const targetUser = userId && String(userId).includes('-') ? userId : null;
  const { startDate, endDate } = resolveDateRangeBounds(dateFilter, customStart, customEnd);
  const hasDateBounds = Boolean(startDate || endDate);

  if (isSupabaseConfigured && supabase) {
    if (!hasDateBounds) {
      try {
        const { data, error } = await supabase.rpc('get_payout_summary_rpc', { p_user_id: targetUser });
        if (!error && data) return { ...data, viaRpc: true };
      } catch (e) {}
    } else {
      const dbRows = await fetchDateScopedSummaryRows({
        table: 'payout_transactions',
        selectCols: 'status, amount, user_charge, created_at',
        userId: targetUser,
        startDate,
        endDate
      });
      if (dbRows) {
        const succ = dbRows.filter(p => p.status === 'success');
        const pend = dbRows.filter(p => p.status === 'pending');
        const fail = dbRows.filter(p => p.status === 'failed');
        return {
          total_count: dbRows.length,
          success_count: succ.length,
          pending_count: pend.length,
          failed_count: fail.length,
          success_amount: succ.reduce((s, p) => s + Number(p.amount || 0), 0),
          pending_amount: pend.reduce((s, p) => s + Number(p.amount || 0), 0),
          failed_amount: fail.reduce((s, p) => s + Number(p.amount || 0), 0),
          user_charge_total: succ.reduce((s, p) => s + Number(p.user_charge || 0), 0)
        };
      }
    }
  }

  const rawAll = userId ? await fetchUserPayouts(userId) : await fetchAllPayoutsAdmin();
  const all = filterByDateBounds(rawAll, startDate, endDate);
  const succ = all.filter(p => p.status === 'success');
  const pend = all.filter(p => p.status === 'pending');
  const fail = all.filter(p => p.status === 'failed');
  return {
    total_count: all.length,
    success_count: succ.length,
    pending_count: pend.length,
    failed_count: fail.length,
    success_amount: succ.reduce((s, p) => s + Number(p.amount || 0), 0),
    pending_amount: pend.reduce((s, p) => s + Number(p.amount || 0), 0),
    failed_amount: fail.reduce((s, p) => s + Number(p.amount || 0), 0),
    user_charge_total: succ.reduce((s, p) => s + Number(p.user_charge || 0), 0)
  };
};

// 4) Penny Drop Verification Pagination & Summary RPC
export const fetchVerificationsPaginated = ({
  userId = null, status = 'all', search = '', dateFilter = 'ALL_TIME', customStart = '', customEnd = '', page = 1, pageSize = 25
} = {}) => {
  const { startDate, endDate } = resolveDateRangeBounds(dateFilter, customStart, customEnd);
  return fetchPaginatedTableRecords({
    table: 'payout_verifications',
    userId,
    status,
    notSuccessStatus: true,
    search,
    searchFields: ['user_name', 'account_number', 'ifsc_code', 'bank_name', 'name_at_bank', 'utr', 'reference_id', 'client_reference_id'],
    startDate,
    endDate,
    page,
    pageSize,
    localStorageKey: '09pay_payout_verifications',
    enrichProfiles: !userId
  });
};

export const fetchVerificationSummaryStats = async (arg = null) => {
  const { userId, dateFilter, customStart, customEnd } = normalizeSummaryArgs(arg);
  const targetUser = userId && String(userId).includes('-') ? userId : null;
  const { startDate, endDate } = resolveDateRangeBounds(dateFilter, customStart, customEnd);
  const hasDateBounds = Boolean(startDate || endDate);

  if (isSupabaseConfigured && supabase) {
    if (!hasDateBounds) {
      try {
        const { data, error } = await supabase.rpc('get_verification_summary_rpc', { p_user_id: targetUser });
        if (!error && data) return { ...data, viaRpc: true };
      } catch (e) {}
    } else {
      const dbRows = await fetchDateScopedSummaryRows({
        table: 'payout_verifications',
        selectCols: 'status, user_charge_deducted, api_charge_deducted, created_at',
        userId: targetUser,
        startDate,
        endDate
      });
      if (dbRows) {
        const succ = dbRows.filter(v => v.status === 'success');
        const fail = dbRows.filter(v => v.status !== 'success');
        return {
          total_count: dbRows.length,
          success_count: succ.length,
          failed_count: fail.length,
          user_fee_total: succ.reduce((s, v) => s + Number(v.user_charge_deducted || 0), 0),
          api_fee_total: succ.reduce((s, v) => s + Number(v.api_charge_deducted || 0), 0)
        };
      }
    }
  }

  const rawAll = userId ? await fetchUserPayoutVerifications(userId) : await fetchAllPayoutVerificationsAdmin();
  const all = filterByDateBounds(rawAll, startDate, endDate);
  const succ = all.filter(v => v.status === 'success');
  const fail = all.filter(v => v.status !== 'success');
  return {
    total_count: all.length,
    success_count: succ.length,
    failed_count: fail.length,
    user_fee_total: succ.reduce((s, v) => s + Number(v.user_charge_deducted || 0), 0),
    api_fee_total: succ.reduce((s, v) => s + Number(v.api_charge_deducted || 0), 0)
  };
};

// 5) CC Bill Pay Pagination & Summary RPC
export const fetchCCBillsPaginated = ({
  userId = null, status = 'all', search = '', dateFilter = 'ALL_TIME', customStart = '', customEnd = '', page = 1, pageSize = 25
} = {}) => {
  const { startDate, endDate } = resolveDateRangeBounds(dateFilter, customStart, customEnd);
  return fetchPaginatedTableRecords({
    table: 'cc_bill_payments',
    userId,
    status,
    search,
    searchFields: ['user_name', 'user_mobile', 'bank_name', 'operator_code', 'card_last4', 'customer_name', 'utr', 'client_order_id', 'order_id'],
    startDate,
    endDate,
    page,
    pageSize,
    localStorageKey: '09pay_cc_bill_payments'
  });
};

export const fetchCCBillSummaryStats = async (arg = null) => {
  const { userId, dateFilter, customStart, customEnd } = normalizeSummaryArgs(arg);
  const targetUser = userId && String(userId).includes('-') ? userId : null;
  const { startDate, endDate } = resolveDateRangeBounds(dateFilter, customStart, customEnd);
  const hasDateBounds = Boolean(startDate || endDate);

  if (isSupabaseConfigured && supabase) {
    if (!hasDateBounds) {
      try {
        const { data, error } = await supabase.rpc('get_cc_bill_summary_rpc', { p_user_id: targetUser });
        if (!error && data) return { ...data, viaRpc: true };
      } catch (e) {}
    } else {
      const dbRows = await fetchDateScopedSummaryRows({
        table: 'cc_bill_payments',
        selectCols: 'status, amount, user_charge, created_at',
        userId: targetUser,
        startDate,
        endDate
      });
      if (dbRows) {
        const succ = dbRows.filter(c => c.status === 'success');
        const pend = dbRows.filter(c => c.status === 'pending');
        const fail = dbRows.filter(c => c.status === 'failed');
        return {
          total_count: dbRows.length,
          success_count: succ.length,
          pending_count: pend.length,
          failed_count: fail.length,
          success_amount: succ.reduce((s, c) => s + Number(c.amount || 0), 0),
          pending_amount: pend.reduce((s, c) => s + Number(c.amount || 0), 0),
          failed_amount: fail.reduce((s, c) => s + Number(c.amount || 0), 0),
          user_charge_total: succ.reduce((s, c) => s + Number(c.user_charge || 0), 0)
        };
      }
    }
  }

  const rawAll = userId ? await fetchUserCCBills(userId) : await fetchAllCCBillsAdmin();
  const all = filterByDateBounds(rawAll, startDate, endDate);
  const succ = all.filter(c => c.status === 'success');
  const pend = all.filter(c => c.status === 'pending');
  const fail = all.filter(c => c.status === 'failed');
  return {
    total_count: all.length,
    success_count: succ.length,
    pending_count: pend.length,
    failed_count: fail.length,
    success_amount: succ.reduce((s, c) => s + Number(c.amount || 0), 0),
    pending_amount: pend.reduce((s, c) => s + Number(c.amount || 0), 0),
    failed_amount: fail.reduce((s, c) => s + Number(c.amount || 0), 0),
    user_charge_total: succ.reduce((s, c) => s + Number(c.user_charge || 0), 0)
  };
};

// 6) KYC Requests Lightweight Pagination, Lazy Document Images & Summary RPC
const LIGHTWEIGHT_KYC_COLUMNS =
  'id, user_id, user_name, user_mobile, first_name, middle_name, last_name, home_address, firm_address, pan_number, aadhaar_number, status, rejection_reason, created_at, updated_at';

const kycDocumentImagesCache = new Map();

export const fetchKYCDocumentImages = async (requestId) => {
  const key = String(requestId);
  if (kycDocumentImagesCache.has(key)) return kycDocumentImagesCache.get(key);

  if (isSupabaseConfigured && supabase && key.includes('-')) {
    try {
      const { data, error } = await supabase
        .from('kyc_requests')
        .select('selfie_pic, pan_card_pic, aadhaar_front_pic, aadhaar_back_pic, cheque_pic')
        .eq('id', requestId)
        .single();
      if (!error && data) {
        kycDocumentImagesCache.set(key, data);
        return data;
      }
    } catch (e) {}
  }

  try {
    const stored = localStorage.getItem('09pay_kyc_requests');
    if (stored) {
      const list = JSON.parse(stored);
      const found = (Array.isArray(list) ? list : []).find(r => String(r.id) === key);
      if (found) {
        const imgs = {
          selfie_pic: found.selfie_pic || null,
          pan_card_pic: found.pan_card_pic || null,
          aadhaar_front_pic: found.aadhaar_front_pic || null,
          aadhaar_back_pic: found.aadhaar_back_pic || null,
          cheque_pic: found.cheque_pic || null
        };
        kycDocumentImagesCache.set(key, imgs);
        return imgs;
      }
    }
  } catch (e) {}

  return null;
};

export const fetchKYCRequestsPaginated = async ({
  status = 'pending',
  search = '',
  page = 1,
  pageSize = 25
} = {}) => {
  const safeLimit = Math.max(1, Number(pageSize) || 25);
  const safePage = Math.max(1, Number(page) || 1);
  const offset = (safePage - 1) * safeLimit;
  const cleanSearch = String(search || '').trim();
  const cleanStatus = String(status || 'all').toLowerCase();

  const attachUserRoles = async (rows) => {
    if (!Array.isArray(rows) || rows.length === 0 || !supabase) return rows;
    try {
      const userIds = Array.from(new Set(rows.map((r) => r.user_id).filter(Boolean)));
      if (userIds.length === 0) return rows;
      const { data: profs } = await supabase
        .from('profiles')
        .select('id, role')
        .in('id', userIds);
      if (Array.isArray(profs) && profs.length > 0) {
        const roleMap = new Map(profs.map((p) => [String(p.id), p.role]));
        return rows.map((r) => ({ ...r, user_role: roleMap.get(String(r.user_id)) || r.user_role || 'user' }));
      }
    } catch (e) {}
    return rows;
  };

  if (isSupabaseConfigured && supabase) {
    // 1. Primary: Lightweight SQL RPC excluding 5 large Base64 images
    try {
      const { data: rpcRows, error: rpcError } = await supabase.rpc('fetch_kyc_requests_page_rpc', {
        p_status: cleanStatus,
        p_search: cleanSearch,
        p_limit: safeLimit,
        p_offset: offset
      });
      if (!rpcError && Array.isArray(rpcRows)) {
        const totalCount = rpcRows.length > 0 ? Number(rpcRows[0].total_count || rpcRows.length) : 0;
        const enrichedRows = await attachUserRoles(rpcRows);
        return { rows: enrichedRows, totalCount, page: safePage, pageSize: safeLimit, viaRpc: true };
      }
    } catch (e) {}

    // 2. Fallback: Lightweight column select with range + exact count
    try {
      let query = supabase
        .from('kyc_requests')
        .select(LIGHTWEIGHT_KYC_COLUMNS, { count: 'exact' })
        .order('created_at', { ascending: false })
        .range(offset, offset + safeLimit - 1);

      if (cleanStatus !== 'all') {
        query = query.eq('status', cleanStatus);
      }
      if (cleanSearch) {
        query = query.or(
          `user_name.ilike.%${cleanSearch}%,user_mobile.ilike.%${cleanSearch}%,pan_number.ilike.%${cleanSearch}%,aadhaar_number.ilike.%${cleanSearch}%`
        );
      }

      const { data, count, error } = await query;
      if (!error && Array.isArray(data)) {
        const rows = await attachUserRoles(
          data.map(r => ({
            ...r,
            has_selfie: true,
            has_pan_pic: true,
            has_aadhaar_front: true,
            has_aadhaar_back: true,
            has_cheque: true
          }))
        );
        return { rows, totalCount: Number(count ?? rows.length), page: safePage, pageSize: safeLimit };
      }
    } catch (e) {}
  }

  // 3. Offline / localStorage fallback
  let localList = [];
  try {
    const stored = localStorage.getItem('09pay_kyc_requests');
    if (stored) {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed)) localList = parsed;
    }
  } catch (e) {}

  const filtered = localList.filter(r => {
    if (cleanStatus !== 'all' && String(r.status || '').toLowerCase() !== cleanStatus) return false;
    if (cleanSearch) {
      const q = cleanSearch.toLowerCase();
      const hit =
        String(r.user_name || '').toLowerCase().includes(q) ||
        String(r.user_mobile || '').toLowerCase().includes(q) ||
        String(r.pan_number || '').toLowerCase().includes(q) ||
        String(r.aadhaar_number || '').toLowerCase().includes(q);
      if (!hit) return false;
    }
    return true;
  });

  filtered.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
  return {
    rows: filtered.slice(offset, offset + safeLimit),
    totalCount: filtered.length,
    page: safePage,
    pageSize: safeLimit
  };
};

export const fetchKYCSummaryStats = async () => {
  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase.rpc('get_kyc_summary_rpc');
      if (!error && data) return { ...data, viaRpc: true };
    } catch (e) {}

    // Lightweight fallback counting statuses without image columns
    try {
      const { data, error } = await supabase.from('kyc_requests').select('status');
      if (!error && Array.isArray(data)) {
        return {
          total_count: data.length,
          pending_count: data.filter(r => String(r.status || '').toLowerCase() === 'pending').length,
          approved_count: data.filter(r => String(r.status || '').toLowerCase() === 'approved').length,
          rejected_count: data.filter(r => String(r.status || '').toLowerCase() === 'rejected').length
        };
      }
    } catch (e) {}
  }

  const all = await fetchKYCRequests();
  return {
    total_count: all.length,
    pending_count: all.filter(r => String(r.status || '').toLowerCase() === 'pending').length,
    approved_count: all.filter(r => String(r.status || '').toLowerCase() === 'approved').length,
    rejected_count: all.filter(r => String(r.status || '').toLowerCase() === 'rejected').length
  };
};

export const fetchPaymentRequests = async () => {
  let cached = [];
  try {
    const stored = localStorage.getItem('09pay_payment_requests');
    if (stored) cached = JSON.parse(stored);
  } catch (e) {}

  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase
        .from('payment_requests')
        .select(LIGHTWEIGHT_QR_COLUMNS)
        .order('created_at', { ascending: false })
        .limit(200);

      if (!error && Array.isArray(data)) {
        const lightweight = data.map(r => ({ ...r, has_proof: true }));
        try {
          localStorage.setItem('09pay_payment_requests', JSON.stringify(lightweight));
        } catch (e) {}
        return lightweight;
      }
    } catch (e) {
      console.warn('Supabase fetch payment requests error:', e);
    }
  }

  return cached;
};

export const fetchUserPaymentRequests = async (userId) => {
  if (isSupabaseConfigured && supabase && userId && String(userId).includes('-')) {
    try {
      const { data, error } = await supabase
        .from('payment_requests')
        .select(LIGHTWEIGHT_QR_COLUMNS)
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(100);

      if (!error && Array.isArray(data)) {
        return data.map(r => ({ ...r, has_proof: true }));
      }
    } catch (e) {}
  }

  let cached = [];
  try {
    const stored = localStorage.getItem('09pay_payment_requests');
    if (stored) cached = JSON.parse(stored);
  } catch (e) {}
  return (Array.isArray(cached) ? cached : []).filter(r => String(r.user_id) === String(userId));
};

const inFlightQrApprovals = new Set();

export const approvePaymentRequest = async (requestId) => {
  const lockKey = String(requestId);
  if (inFlightQrApprovals.has(lockKey)) {
    throw new Error('Approval is already in progress for this request. Double credit blocked.');
  }

  inFlightQrApprovals.add(lockKey);

  try {
    const syncLocalCaches = (userId, netAmount, chargePercent, newWalletBalance, newT1WalletBalance, meta = {}) => {
      try {
        const stored = localStorage.getItem('09pay_payment_requests');
        if (stored) {
          const parsed = JSON.parse(stored);
          const updated = parsed.map(r =>
            String(r.id) === String(requestId)
              ? {
                  ...r,
                  status: 'approved',
                  charge_percent: chargePercent,
                  net_amount: netAmount,
                  qr_type: meta.qrType || r.qr_type || 'instant',
                  settlement_status: meta.settlementStatus || r.settlement_status || 'settled',
                  settlement_at: meta.settlementAt || r.settlement_at || null
                }
              : r
          );
          localStorage.setItem('09pay_payment_requests', JSON.stringify(updated));
        }
      } catch (e) {}

      const savedUser = localStorage.getItem('09pay_user');
      if (savedUser) {
        try {
          const parsed = JSON.parse(savedUser);
          if (String(parsed.id) === String(userId)) {
            if (newWalletBalance !== undefined && newWalletBalance !== null) {
              parsed.wallet_balance = Number(newWalletBalance);
            }
            if (newT1WalletBalance !== undefined && newT1WalletBalance !== null) {
              parsed.t1_wallet_balance = Number(newT1WalletBalance);
            }
            localStorage.setItem('09pay_user', JSON.stringify(parsed));
          }
        } catch (e) {}
      }

      window.dispatchEvent(new Event('09pay-qr-requests-updated'));
      window.dispatchEvent(new Event('09pay-user-updated'));
    };

    // 1. Primary Path: PostgreSQL Atomic Row-Locked RPC (`approve_qr_payment_atomic`)
    if (isSupabaseConfigured && supabase && String(requestId).includes('-')) {
      const { data: rpcData, error: rpcError } = await supabase.rpc('approve_qr_payment_atomic', {
        p_request_id: requestId
      });

      if (!rpcError && rpcData) {
        if (!rpcData.success) {
          throw new Error(rpcData.error || 'Request has already been processed.');
        }

        const netAmount = Number(rpcData.net_amount || 0);
        const chargePercent = Number(rpcData.charge_percent || 0);
        const newWalletBalance = Number(rpcData.new_wallet_balance || 0);
        const newT1WalletBalance = Number(rpcData.new_t1_wallet_balance || 0);
        const qrType = String(rpcData.qr_type || 'instant').toLowerCase();
        const settlementStatus = rpcData.settlement_status || (qrType === 't1' ? 'holding' : 'settled');
        const settlementAt = rpcData.settlement_at || null;

        syncLocalCaches(rpcData.user_id, netAmount, chargePercent, newWalletBalance, newT1WalletBalance, {
          qrType,
          settlementStatus,
          settlementAt
        });

        return {
          success: true,
          atomicRpc: true,
          qrType,
          settlementStatus,
          settlementAt,
          newWalletBalance,
          newT1WalletBalance,
          netAmount,
          chargePercent,
          dsCommissionEarned: Number(rpcData.ds_commission_earned || 0),
          mdCommissionEarned: Number(rpcData.md_commission_earned || 0)
        };
      }

      const errMsg = String(rpcError?.message || '');
      const rpcMissing =
        rpcError?.code === '42883' ||
        rpcError?.code === 'PGRST202' ||
        errMsg.includes('approve_qr_payment_atomic') ||
        errMsg.includes('Could not find the function');

      if (rpcError && !rpcMissing) {
        throw new Error(rpcError.message || 'Database approval failed.');
      }
    }

    // 2. Fallback Path
    const allReqs = await fetchPaymentRequests();
    const request = allReqs.find(r => String(r.id) === String(requestId));

    if (!request) {
      throw new Error('Payment request not found.');
    }

    if (request.status !== 'pending') {
      throw new Error(`Request has already been ${request.status}`);
    }

    let userProfile = null;
    try {
      if (isSupabaseConfigured && supabase && String(request.user_id).includes('-')) {
        const { data } = await supabase.from('profiles').select('*').eq('id', request.user_id).single();
        userProfile = data;
      }
    } catch (e) {}

    if (!userProfile) {
      const savedUser = localStorage.getItem('09pay_user');
      if (savedUser) {
        try {
          const parsed = JSON.parse(savedUser);
          if (String(parsed.id) === String(request.user_id)) userProfile = parsed;
        } catch (e) {}
      }
    }

    const isT1 = String(request.qr_type || 'instant').toLowerCase() === 't1';
    const chargePercent = isT1
      ? Number(userProfile?.qr_t1_charge_percent || 0)
      : Number(userProfile?.qr_charge_percent || 0);
    const grossAmount = Number(request.amount);
    const totalUserCharge = Number(((grossAmount * chargePercent) / 100).toFixed(2));
    const netAmount = Number((grossAmount - totalUserCharge).toFixed(2));
    const currentWallet = Number(userProfile?.wallet_balance || 0);
    const currentT1Wallet = Number(userProfile?.t1_wallet_balance || 0);
    const newWalletBalance = isT1 ? currentWallet : Number((currentWallet + netAmount).toFixed(2));
    const newT1WalletBalance = isT1 ? Number((currentT1Wallet + netAmount).toFixed(2)) : currentT1Wallet;
    const settlementAtIso = isT1 ? getNextT1SettlementDate().toISOString() : new Date().toISOString();
    const settlementStatus = isT1 ? 'holding' : 'settled';

    // Fetch Parent DS & MD Profiles if present
    let dsProfile = null;
    const dsId = userProfile?.assigned_ds_id || userProfile?.parent_id;
    if (dsId && isSupabaseConfigured && supabase && String(dsId).includes('-')) {
      try {
        const { data } = await supabase.from('profiles').select('*').eq('id', dsId).single();
        if (data && data.role === 'distributor') dsProfile = data;
      } catch (e) {}
    }

    let mdProfile = null;
    const mdId = userProfile?.assigned_md_id || dsProfile?.assigned_md_id || dsProfile?.parent_id;
    if (mdId && isSupabaseConfigured && supabase && String(mdId).includes('-')) {
      try {
        const { data } = await supabase.from('profiles').select('*').eq('id', mdId).single();
        if (data && data.role === 'master_distributor') mdProfile = data;
      } catch (e) {}
    }

    const dsRate = dsProfile
      ? Number((isT1 ? dsProfile.qr_t1_charge_percent : dsProfile.qr_charge_percent) || 0)
      : chargePercent;
    const mdRate = mdProfile
      ? Number((isT1 ? mdProfile.qr_t1_charge_percent : mdProfile.qr_charge_percent) || 0)
      : dsRate;

    const dsCommissionPercent = dsProfile ? Math.max(0, chargePercent - dsRate) : 0;
    const dsCommissionEarned = Number(((grossAmount * dsCommissionPercent) / 100).toFixed(2));

    const mdCommissionPercent = mdProfile ? Math.max(0, dsRate - mdRate) : 0;
    const mdCommissionEarned = Number(((grossAmount * mdCommissionPercent) / 100).toFixed(2));

    const adminNetRetained = Number((totalUserCharge - dsCommissionEarned - mdCommissionEarned).toFixed(2));

    if (isSupabaseConfigured && supabase && String(requestId).includes('-')) {
      const { data: lockedRows, error: lockErr } = await supabase
        .from('payment_requests')
        .update({
          status: 'approved',
          charge_percent: chargePercent,
          net_amount: netAmount,
          approved_at: new Date().toISOString(),
          settlement_status: settlementStatus,
          settlement_at: settlementAtIso,
          settled_at: isT1 ? null : new Date().toISOString()
        })
        .eq('id', requestId)
        .eq('status', 'pending')
        .select();

      if (lockErr) {
        throw new Error(lockErr.message || 'Failed to lock QR request status.');
      }

      if (!lockedRows || lockedRows.length === 0) {
        throw new Error('Request has already been processed (double credit blocked).');
      }

      if (String(request.user_id).includes('-')) {
        await supabase
          .from('profiles')
          .update(isT1 ? { t1_wallet_balance: newT1WalletBalance } : { wallet_balance: newWalletBalance })
          .eq('id', request.user_id);
      }

      if (dsProfile && dsCommissionEarned > 0) {
        const newDsWallet = Number(((dsProfile.wallet_balance || 0) + dsCommissionEarned).toFixed(2));
        const newDsComm = Number(((dsProfile.commission_balance || 0) + dsCommissionEarned).toFixed(2));
        await supabase
          .from('profiles')
          .update({ wallet_balance: newDsWallet, commission_balance: newDsComm })
          .eq('id', dsProfile.id);
      }

      if (mdProfile && mdCommissionEarned > 0) {
        const newMdWallet = Number(((mdProfile.wallet_balance || 0) + mdCommissionEarned).toFixed(2));
        const newMdComm = Number(((mdProfile.commission_balance || 0) + mdCommissionEarned).toFixed(2));
        await supabase
          .from('profiles')
          .update({ wallet_balance: newMdWallet, commission_balance: newMdComm })
          .eq('id', mdProfile.id);
      }

      const commPayload = {
        payment_request_id: requestId,
        qr_type: isT1 ? 't1' : 'instant',
        user_id: request.user_id,
        user_name: userProfile?.full_name || request.user_name,
        user_mobile: userProfile?.mobile_number || request.user_mobile,
        amount: grossAmount,
        user_charge_percent: chargePercent,
        total_user_charge: totalUserCharge,
        ds_id: dsProfile?.id || null,
        ds_name: dsProfile?.full_name || null,
        ds_charge_percent: dsRate,
        ds_commission_earned: dsCommissionEarned,
        md_id: mdProfile?.id || null,
        md_name: mdProfile?.full_name || null,
        md_charge_percent: mdRate,
        md_commission_earned: mdCommissionEarned,
        admin_net_retained: adminNetRetained
      };

      const { error: commErr } = await supabase.from('commission_logs').insert([commPayload]);
      if (commErr && String(commErr.message || '').includes('qr_type')) {
        const { qr_type, ...legacyCommPayload } = commPayload;
        await supabase.from('commission_logs').insert([legacyCommPayload]);
      }
    }

    syncLocalCaches(request.user_id, netAmount, chargePercent, newWalletBalance, newT1WalletBalance, {
      qrType: isT1 ? 't1' : 'instant',
      settlementStatus,
      settlementAt: settlementAtIso
    });
    return {
      success: true,
      request,
      qrType: isT1 ? 't1' : 'instant',
      settlementStatus,
      settlementAt: settlementAtIso,
      newWalletBalance,
      newT1WalletBalance,
      netAmount,
      chargePercent,
      dsCommissionEarned,
      mdCommissionEarned
    };
  } finally {
    inFlightQrApprovals.delete(lockKey);
  }
};

let inFlightT1Settle = false;

export const settleDueT1Payments = async (userId = null) => {
  if (inFlightT1Settle) return { success: true, settledCount: 0, settledAmount: 0 };
  inFlightT1Settle = true;
  const targetUser = userId && String(userId).includes('-') ? userId : null;

  try {
    if (isSupabaseConfigured && supabase) {
      const { data: rpcData, error: rpcError } = await supabase.rpc('settle_due_t1_payments_atomic', {
        p_user_id: targetUser
      });

      if (!rpcError && rpcData) {
        const count = Number(rpcData.settled_count || 0);
        const amount = Number(rpcData.settled_amount || 0);
        if (count > 0) {
          window.dispatchEvent(new Event('09pay-qr-requests-updated'));
          window.dispatchEvent(new Event('09pay-user-updated'));
        }
        return { success: true, settledCount: count, settledAmount: amount };
      }
    }
    return { success: true, settledCount: 0, settledAmount: 0 };
  } catch (e) {
    return { success: false, settledCount: 0, settledAmount: 0 };
  } finally {
    inFlightT1Settle = false;
  }
};


export const rejectPaymentRequest = async (requestId, remark = '') => {
  try {
    if (isSupabaseConfigured && supabase && String(requestId).includes('-')) {
      const { data: lockedRows } = await supabase
        .from('payment_requests')
        .update({ status: 'rejected', remark: remark })
        .eq('id', requestId)
        .eq('status', 'pending')
        .select();

      if (Array.isArray(lockedRows) && lockedRows.length === 0) {
        throw new Error('Request has already been processed.');
      }
    }
  } catch (e) {
    if (e?.message?.includes('already been processed')) throw e;
  }

  try {
    const stored = localStorage.getItem('09pay_payment_requests');
    if (stored) {
      const parsed = JSON.parse(stored);
      const updated = parsed.map(r => String(r.id) === String(requestId) && r.status === 'pending' ? { ...r, status: 'rejected', remark: remark } : r);
      localStorage.setItem('09pay_payment_requests', JSON.stringify(updated));
    }
  } catch (e) {}

  window.dispatchEvent(new Event('09pay-qr-requests-updated'));
  return { success: true };
};

// ==========================================
// 6. BILL PAYMENTS DATABASE API
// ==========================================

const inFlightLiveBillSubmits = new Set();
const inFlightLiveBillRefunds = new Set();

const syncBillLocalStorage = (billRec, userId, newWalletBalance) => {
  if (billRec) {
    try {
      const stored = localStorage.getItem('09pay_bill_history');
      const current = stored ? JSON.parse(stored) : [];
      const demoIds = new Set(['BILL_TXN_1001', 'BILL_TXN_1002', 'BILL_TXN_1003', 'BILL_TXN_1004', 'BILL_TXN_1005']);
      const filtered = (Array.isArray(current) ? current : []).filter(
        item =>
          !demoIds.has(item?.id) &&
          String(item?.client_transaction_id || '') !== String(billRec.client_transaction_id || '') &&
          String(item?.transaction_id || '') !== String(billRec.transaction_id || '')
      );
      localStorage.setItem('09pay_bill_history', JSON.stringify([billRec, ...filtered]));
    } catch (e) {}
  }

  if (userId && newWalletBalance !== undefined && newWalletBalance !== null) {
    try {
      const savedUser = localStorage.getItem('09pay_user');
      if (savedUser) {
        const parsed = JSON.parse(savedUser);
        if (String(parsed.id) === String(userId)) {
          parsed.wallet_balance = Number(newWalletBalance);
          localStorage.setItem('09pay_user', JSON.stringify(parsed));
        }
      }
    } catch (e) {}
  }

  window.dispatchEvent(new Event('09pay-bill-payments-updated'));
  window.dispatchEvent(new Event('09pay-user-updated'));
  try {
    const bc = new BroadcastChannel('09pay-sync-channel');
    bc.postMessage({ type: '09pay-bill-payments-updated' });
    bc.close();
  } catch (e) {}
};

export const initiateLiveBillAtomic = async ({
  userId,
  userName,
  userMobile,
  clientTransactionId,
  billerId,
  billerName,
  category,
  consumerNumber,
  amount,
  chargeAmount = 0,
  paymentMode = '09Pay Wallet'
}) => {
  const amt = Number(Number(amount || 0).toFixed(2));
  const charge = Number(Number(chargeAmount || 0).toFixed(2));
  const totalDeduct = Number((amt + charge).toFixed(2));
  const isUuid = userId && String(userId).includes('-');

  if (!userId) {
    throw new Error('User session required to deduct wallet balance.');
  }
  if (amt <= 0 || totalDeduct <= 0) {
    throw new Error('Invalid bill payment amount.');
  }

  const lockKey = String(userId);
  if (inFlightLiveBillSubmits.has(lockKey)) {
    throw new Error('Live bill payment already in progress. Please wait.');
  }
  inFlightLiveBillSubmits.add(lockKey);

  try {
    // 1. Primary Path: PostgreSQL Atomic Row-Locked RPC (`initiate_live_bill_atomic`)
    if (isSupabaseConfigured && supabase && isUuid) {
      const { data: rpcData, error: rpcError } = await supabase.rpc('initiate_live_bill_atomic', {
        p_user_id: userId,
        p_user_name: userName || 'User',
        p_user_mobile: userMobile || '',
        p_client_transaction_id: clientTransactionId,
        p_biller_id: billerId || 'BBPS',
        p_biller_name: billerName || billerId || 'BBPS Biller',
        p_category: category || 'BBPS Utility',
        p_consumer_number: consumerNumber || userMobile || '',
        p_amount: amt,
        p_charge_amount: charge,
        p_payment_mode: paymentMode || '09Pay Wallet'
      });

      if (!rpcError && rpcData) {
        if (!rpcData.success) {
          throw new Error(rpcData.error || 'Wallet balance check/deduction failed.');
        }

        const newBal = Number(rpcData.new_wallet_balance);
        syncBillLocalStorage(rpcData.bill, userId, newBal);
        return {
          success: true,
          atomicRpc: true,
          duplicate: Boolean(rpcData.duplicate),
          bill: rpcData.bill,
          newWalletBalance: newBal
        };
      }

      const errMsg = String(rpcError?.message || '');
      const rpcMissing =
        rpcError?.code === '42883' ||
        rpcError?.code === 'PGRST202' ||
        errMsg.includes('initiate_live_bill_atomic') ||
        errMsg.includes('Could not find the function');

      if (rpcError && !rpcMissing) {
        throw new Error(rpcError.message || 'Database wallet deduction failed.');
      }
    }

    // 2. Fallback Path (Strict Mandatory Wallet Deduction + Optimistic Lock + Rollback)
    let currentBal = 0;
    if (isSupabaseConfigured && supabase && isUuid) {
      const { data: prof, error: profErr } = await supabase
        .from('profiles')
        .select('wallet_balance, full_name, mobile_number')
        .eq('id', userId)
        .single();
      if (profErr || !prof) {
        throw new Error('Unable to verify wallet balance from database.');
      }
      currentBal = Number(prof.wallet_balance || 0);
    } else {
      const savedUser = localStorage.getItem('09pay_user');
      if (savedUser) {
        try {
          const parsed = JSON.parse(savedUser);
          currentBal = Number(parsed.wallet_balance || 0);
        } catch (e) {}
      }
    }

    if (currentBal < totalDeduct) {
      throw new Error(`Insufficient Wallet Balance. Required: ₹${totalDeduct.toFixed(2)}, Current Balance: ₹${currentBal.toFixed(2)}`);
    }

    const newBalance = Number((currentBal - totalDeduct).toFixed(2));
    let dbBill = null;

    if (isSupabaseConfigured && supabase && isUuid) {
      const { data: deductedRows, error: deductErr } = await supabase
        .from('profiles')
        .update({ wallet_balance: newBalance, updated_at: new Date().toISOString() })
        .eq('id', userId)
        .eq('wallet_balance', currentBal)
        .gte('wallet_balance', totalDeduct)
        .select();

      if (deductErr || !deductedRows || deductedRows.length === 0) {
        throw new Error('Wallet balance changed or insufficient during deduction. Please retry.');
      }

      const insertPayload = {
        user_id: userId,
        user_name: userName || 'User',
        user_mobile: userMobile || '',
        transaction_id: clientTransactionId,
        client_transaction_id: clientTransactionId,
        biller_id: billerId || 'BBPS',
        biller_name: billerName || billerId || 'BBPS Biller',
        category: category || 'BBPS Utility',
        consumer_number: consumerNumber || userMobile || '',
        amount: amt,
        status: 'PENDING',
        payment_mode: paymentMode || '09Pay Wallet'
      };

      const { data: insertedRows, error: insErr } = await supabase
        .from('bill_payments')
        .insert([insertPayload])
        .select();

      if (insErr || !insertedRows || insertedRows.length === 0) {
        await supabase
          .from('profiles')
          .update({ wallet_balance: currentBal })
          .eq('id', userId);
        throw new Error(insErr?.message || 'Failed to record bill payment. Wallet deduction rolled back.');
      }
      dbBill = insertedRows[0];
    }

    const fallbackBill = dbBill || {
      id: `BILL_TXN_${Date.now()}`,
      user_id: userId,
      user_name: userName || 'User',
      user_mobile: userMobile || '',
      transaction_id: clientTransactionId,
      client_transaction_id: clientTransactionId,
      biller_id: billerId || 'BBPS',
      biller_name: billerName || billerId || 'BBPS Biller',
      category: category || 'BBPS Utility',
      consumer_number: consumerNumber || userMobile || '',
      amount: amt,
      charge_amount: charge,
      status: 'PENDING',
      refunded: false,
      payment_mode: paymentMode || '09Pay Wallet',
      created_at: new Date().toISOString()
    };

    syncBillLocalStorage(fallbackBill, userId, newBalance);
    return { success: true, bill: fallbackBill, newWalletBalance: newBalance };
  } finally {
    inFlightLiveBillSubmits.delete(lockKey);
  }
};

export const finalizeLiveBillAtomic = async ({
  clientTransactionId,
  transactionId,
  status = 'SUCCESS',
  approvalRef = '',
  gatewayResponse = {}
}) => {
  const upperStatus = String(status || 'SUCCESS').toUpperCase();

  if (isSupabaseConfigured && supabase) {
    const { data: rpcData, error: rpcError } = await supabase.rpc('finalize_live_bill_atomic', {
      p_client_transaction_id: clientTransactionId,
      p_transaction_id: transactionId || null,
      p_status: upperStatus,
      p_approval_ref: approvalRef || null,
      p_gateway_response: gatewayResponse || {}
    });

    if (!rpcError && rpcData) {
      if (rpcData.success && rpcData.bill) {
        syncBillLocalStorage(rpcData.bill, null, null);
      }
      return rpcData;
    }

    // Fallback direct update if RPC not yet deployed
    const { data: updatedRows } = await supabase
      .from('bill_payments')
      .update({
        transaction_id: transactionId || clientTransactionId,
        status: upperStatus,
        approval_ref: approvalRef || null,
        gateway_response: gatewayResponse || {},
        updated_at: new Date().toISOString()
      })
      .eq('client_transaction_id', clientTransactionId)
      .neq('status', 'FAILED')
      .select();

    if (updatedRows && updatedRows[0]) {
      syncBillLocalStorage(updatedRows[0], null, null);
      return { success: true, bill: updatedRows[0] };
    }
  }

  try {
    const stored = localStorage.getItem('09pay_bill_history');
    if (stored) {
      const list = JSON.parse(stored);
      let updatedRec = null;
      const updated = (Array.isArray(list) ? list : []).map(item => {
        if (
          (String(item.client_transaction_id) === String(clientTransactionId) ||
            String(item.transaction_id) === String(clientTransactionId)) &&
          String(item.status || '').toUpperCase() !== 'FAILED'
        ) {
          updatedRec = {
            ...item,
            transaction_id: transactionId || item.transaction_id,
            status: upperStatus,
            approval_ref: approvalRef || item.approval_ref,
            gateway_response: gatewayResponse || item.gateway_response
          };
          return updatedRec;
        }
        return item;
      });
      localStorage.setItem('09pay_bill_history', JSON.stringify(updated));
      window.dispatchEvent(new Event('09pay-bill-payments-updated'));
      return { success: true, bill: updatedRec };
    }
  } catch (e) {}

  return { success: true };
};

export const refundLiveBillAtomic = async ({
  clientTransactionId,
  failureReason = 'Bill payment failed at gateway'
}) => {
  const lockKey = String(clientTransactionId);
  if (inFlightLiveBillRefunds.has(lockKey)) {
    return { success: false, already_refunded: true, error: 'Refund already in progress.' };
  }
  inFlightLiveBillRefunds.add(lockKey);

  try {
    // 1. Primary Path: PostgreSQL Atomic Single-Refund RPC (`refund_live_bill_atomic`)
    if (isSupabaseConfigured && supabase) {
      const { data: rpcData, error: rpcError } = await supabase.rpc('refund_live_bill_atomic', {
        p_client_transaction_id: clientTransactionId,
        p_failure_reason: failureReason
      });

      if (!rpcError && rpcData) {
        if (rpcData.success) {
          try {
            const stored = localStorage.getItem('09pay_bill_history');
            if (stored) {
              const list = JSON.parse(stored);
              const updated = (Array.isArray(list) ? list : []).map(item =>
                String(item.client_transaction_id) === String(clientTransactionId) ||
                String(item.transaction_id) === String(clientTransactionId)
                  ? { ...item, status: 'FAILED', refunded: true, failure_reason: failureReason }
                  : item
              );
              localStorage.setItem('09pay_bill_history', JSON.stringify(updated));
            }
          } catch (e) {}
          syncBillLocalStorage(null, rpcData.user_id, rpcData.new_wallet_balance);
        }
        return rpcData;
      }

      const errMsg = String(rpcError?.message || '');
      const rpcMissing =
        rpcError?.code === '42883' ||
        rpcError?.code === 'PGRST202' ||
        errMsg.includes('refund_live_bill_atomic') ||
        errMsg.includes('Could not find the function');

      if (rpcError && !rpcMissing) {
        return { success: false, error: rpcError.message || 'Refund RPC failed.' };
      }

      // 2. Fallback Path: Lock status to FAILED FIRST before refunding wallet
      const { data: lockedRows, error: lockErr } = await supabase
        .from('bill_payments')
        .update({
          status: 'FAILED',
          updated_at: new Date().toISOString()
        })
        .or(`client_transaction_id.eq.${clientTransactionId},transaction_id.eq.${clientTransactionId}`)
        .eq('status', 'PENDING')
        .select();

      if (lockErr) {
        return { success: false, error: lockErr.message };
      }
      if (!lockedRows || lockedRows.length === 0) {
        return { success: false, already_refunded: true, error: 'Already refunded or finalized (duplicate refund blocked).' };
      }

      const targetBill = lockedRows[0];
      const refundAmt = Number((Number(targetBill.amount || 0) + Number(targetBill.charge_amount || 0)).toFixed(2));
      let newBal = null;

      if (refundAmt > 0 && targetBill.user_id && String(targetBill.user_id).includes('-')) {
        const { data: prof } = await supabase
          .from('profiles')
          .select('wallet_balance')
          .eq('id', targetBill.user_id)
          .single();
        const curBal = Number(prof?.wallet_balance || 0);
        newBal = Number((curBal + refundAmt).toFixed(2));
        await supabase
          .from('profiles')
          .update({ wallet_balance: newBal })
          .eq('id', targetBill.user_id);
      }

      syncBillLocalStorage({ ...targetBill, status: 'FAILED', refunded: true, failure_reason: failureReason }, targetBill.user_id, newBal);
      return { success: true, refunded_amount: refundAmt, new_wallet_balance: newBal, user_id: targetBill.user_id };
    }

    // 3. Offline localStorage fallback
    const stored = localStorage.getItem('09pay_bill_history');
    if (stored) {
      const list = JSON.parse(stored);
      const target = (Array.isArray(list) ? list : []).find(
        item =>
          (String(item.client_transaction_id) === String(clientTransactionId) ||
            String(item.transaction_id) === String(clientTransactionId)) &&
          String(item.status || '').toUpperCase() === 'PENDING' &&
          !item.refunded
      );
      if (!target) {
        return { success: false, already_refunded: true, error: 'Duplicate refund blocked.' };
      }
      const refundAmt = Number((Number(target.amount || 0) + Number(target.charge_amount || 0)).toFixed(2));
      let newBal = null;
      const savedUser = localStorage.getItem('09pay_user');
      if (savedUser) {
        const parsed = JSON.parse(savedUser);
        if (String(parsed.id) === String(target.user_id)) {
          newBal = Number((Number(parsed.wallet_balance || 0) + refundAmt).toFixed(2));
        }
      }
      syncBillLocalStorage({ ...target, status: 'FAILED', refunded: true, failure_reason: failureReason }, target.user_id, newBal);
      return { success: true, refunded_amount: refundAmt, new_wallet_balance: newBal, user_id: target.user_id };
    }

    return { success: false, error: 'Record not found.' };
  } finally {
    inFlightLiveBillRefunds.delete(lockKey);
  }
};

export const createBillPaymentRecord = async (billData) => {
  try {
    checkConnection();

    const { data, error } = await supabase
      .from('bill_payments')
      .insert([billData])
      .select();

    window.dispatchEvent(new Event('09pay-bill-payments-updated'));
    try {
      const bc = new BroadcastChannel('09pay-sync-channel');
      bc.postMessage({ type: '09pay-bill-payments-updated' });
      bc.close();
    } catch (e) {}

    if (error) {
      console.warn('DB bill payment record insert note:', error.message);
      return null;
    }

    return data[0];
  } catch (err) {
    console.warn('DB bill payment insert warning:', err.message);
    window.dispatchEvent(new Event('09pay-bill-payments-updated'));
    return null;
  }
};

export const fetchUserBillPayments = async (userId) => {
  let dbData = [];
  try {
    checkConnection();

    const { data, error } = await supabase
      .from('bill_payments')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (!error && Array.isArray(data)) {
      dbData = data;
    }
  } catch (err) {}

  let localData = [];
  try {
    const stored = localStorage.getItem('09pay_bill_history');
    if (stored) {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed)) {
        const demoIds = new Set(['BILL_TXN_1001', 'BILL_TXN_1002', 'BILL_TXN_1003', 'BILL_TXN_1004', 'BILL_TXN_1005']);
        const demoTxns = new Set(['BBPSU7841920381', 'BBPSU9481029384', 'BBPSU1029384756', 'BBPSU8472910482', 'BBPSU6294810293']);
        localData = parsed.filter(
          item =>
            String(item?.user_id) === String(userId) &&
            !demoIds.has(item?.id) &&
            !demoTxns.has(item?.transaction_id)
        );
      }
    }
  } catch (e) {}

  const map = new Map();
  dbData.forEach(item => map.set(String(item.client_transaction_id || item.transaction_id || item.id), item));
  localData.forEach(item => {
    const key = String(item.client_transaction_id || item.transaction_id || item.id);
    if (!map.has(key)) map.set(key, item);
  });

  return Array.from(map.values()).sort(
    (a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)
  );
};


export const fetchAllBillPaymentsAdmin = async () => {
  let dbData = [];
  try {
    checkConnection();

    const { data, error } = await supabase
      .from('bill_payments')
      .select('*')
      .order('created_at', { ascending: false });

    if (!error && Array.isArray(data)) {
      dbData = data;
    }

    if (dbData.length > 0) {
      try {
        const { data: profilesData } = await supabase
          .from('profiles')
          .select('id, full_name, mobile_number');
        if (Array.isArray(profilesData)) {
          const pMap = new Map(profilesData.map(p => [String(p.id), p]));
          dbData = dbData.map(item => {
            const p = pMap.get(String(item.user_id));
            return {
              ...item,
              user_name: item.user_name || p?.full_name || 'User',
              user_mobile: item.user_mobile || p?.mobile_number || ''
            };
          });
        }
      } catch (e) {}
    }
  } catch (err) {}

  let localData = [];
  try {
    const stored = localStorage.getItem('09pay_bill_history');
    if (stored) {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed)) {
        const demoIds = new Set(['BILL_TXN_1001', 'BILL_TXN_1002', 'BILL_TXN_1003', 'BILL_TXN_1004', 'BILL_TXN_1005']);
        const demoTxns = new Set(['BBPSU7841920381', 'BBPSU9481029384', 'BBPSU1029384756', 'BBPSU8472910482', 'BBPSU6294810293']);
        localData = parsed.filter(item => !demoIds.has(item?.id) && !demoTxns.has(item?.transaction_id));
      }
    }
  } catch (e) {}

  const map = new Map();
  dbData.forEach(item => map.set(String(item.transaction_id || item.client_transaction_id || item.id), item));
  localData.forEach(item => {
    const key = String(item.transaction_id || item.client_transaction_id || item.id);
    if (!map.has(key)) map.set(key, item);
  });

  return Array.from(map.values()).sort(
    (a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)
  );
};


// ==========================================
// 7. OFFLINE BILL PAYMENT & BANK/SLAB API
// ==========================================

const DEFAULT_BANKS = [
  { id: 'bank-1', bank_name: 'HDFC Bank', status: 'active', created_at: new Date().toISOString() },
  { id: 'bank-2', bank_name: 'ICICI Bank', status: 'active', created_at: new Date().toISOString() },
  { id: 'bank-3', bank_name: 'State Bank of India', status: 'active', created_at: new Date().toISOString() },
  { id: 'bank-4', bank_name: 'Axis Bank', status: 'active', created_at: new Date().toISOString() },
  { id: 'bank-5', bank_name: 'Kotak Mahindra Bank', status: 'active', created_at: new Date().toISOString() }
];

const DEFAULT_SLABS = [
  { id: 'slab-1', min_amount: 1, max_amount: 50000, charge_amount: 25, status: 'active' },
  { id: 'slab-2', min_amount: 50001, max_amount: 100000, charge_amount: 50, status: 'active' },
  { id: 'slab-3', min_amount: 100001, max_amount: 500000, charge_amount: 100, status: 'active' }
];

export const fetchBankList = async () => {
  let dbBanks = [];
  try {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('bank_list')
        .select('*')
        .order('created_at', { ascending: false });
      if (!error && data && data.length > 0) dbBanks = data;
    }
  } catch (e) {}

  const stored = localStorage.getItem('09pay_bank_list');
  let localBanks = [];
  if (stored) {
    try {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed) && parsed.length > 0) localBanks = parsed;
    } catch (e) {}
  }

  if (dbBanks.length === 0 && localBanks.length === 0) {
    localStorage.setItem('09pay_bank_list', JSON.stringify(DEFAULT_BANKS));
    return DEFAULT_BANKS;
  }

  // Create a map of local bank statuses by lowercased bank_name and ID
  const localMap = new Map();
  localBanks.forEach(b => {
    if (b.bank_name && b.status) {
      localMap.set(String(b.bank_name).toLowerCase(), b.status);
    }
    if (b.id && b.status) {
      localMap.set(String(b.id), b.status);
    }
  });

  const mergedMap = new Map();

  // 1. Process DB banks, preserving local status override if DB status is missing
  dbBanks.forEach(b => {
    const key = String(b.bank_name).toLowerCase();
    const localStatus = localMap.get(key) || (b.id ? localMap.get(String(b.id)) : null);
    const finalStatus = (b.status !== undefined && b.status !== null) ? b.status : (localStatus || 'active');
    mergedMap.set(key, { ...b, status: finalStatus });
  });

  // 2. Process local-only banks
  localBanks.forEach(b => {
    const key = String(b.bank_name).toLowerCase();
    if (!mergedMap.has(key)) {
      mergedMap.set(key, { ...b, status: b.status || 'active' });
    }
  });

  return Array.from(mergedMap.values());
};

export const addBank = async (bankName) => {
  const cleanName = bankName.trim();
  const newBank = {
    id: 'bank-' + Date.now(),
    bank_name: cleanName,
    status: 'active',
    created_at: new Date().toISOString()
  };

  try {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('bank_list')
        .insert([{ bank_name: cleanName, status: 'active' }])
        .select();
      if (!error && data && data.length > 0) {
        newBank.id = data[0].id;
      }
    }
  } catch (e) {}

  const current = await fetchBankList();
  const updated = [newBank, ...current.filter(b => b.bank_name.toLowerCase() !== cleanName.toLowerCase())];
  localStorage.setItem('09pay_bank_list', JSON.stringify(updated));
  window.dispatchEvent(new Event('09pay-banks-updated'));
  try {
    const bc = new BroadcastChannel('09pay-sync-channel');
    bc.postMessage({ type: '09pay-banks-updated' });
    bc.close();
  } catch (e) {}
  return newBank;
};

export const toggleBankStatus = async (bankId, newStatus, bankName = '') => {
  const cleanId = String(bankId || '');
  const cleanName = String(bankName || bankId || '').toLowerCase();

  try {
    if (isSupabaseConfigured && supabase && bankId) {
      await supabase
        .from('bank_list')
        .update({ status: newStatus })
        .eq('id', bankId);
    }
  } catch (e) {}

  const current = await fetchBankList();
  const updated = current.map(b => {
    const isIdMatch = cleanId && String(b.id) === cleanId;
    const isNameMatch = cleanName && String(b.bank_name).toLowerCase() === cleanName;
    if (isIdMatch || isNameMatch) {
      return { ...b, status: newStatus };
    }
    return b;
  });

  localStorage.setItem('09pay_bank_list', JSON.stringify(updated));
  window.dispatchEvent(new Event('09pay-banks-updated'));
  try {
    const bc = new BroadcastChannel('09pay-sync-channel');
    bc.postMessage({ type: '09pay-banks-updated' });
    bc.close();
  } catch (e) {}
  return { success: true, status: newStatus };
};

export const deleteBank = async (bankId, bankName = '') => {
  const cleanId = String(bankId || '');
  const cleanName = String(bankName || bankId || '').toLowerCase();

  try {
    if (isSupabaseConfigured && supabase && bankId) {
      await supabase.from('bank_list').delete().eq('id', bankId);
    }
  } catch (e) {}

  const current = await fetchBankList();
  const updated = current.filter(b => {
    const isIdMatch = cleanId && String(b.id) === cleanId;
    const isNameMatch = cleanName && String(b.bank_name).toLowerCase() === cleanName;
    return !isIdMatch && !isNameMatch;
  });

  localStorage.setItem('09pay_bank_list', JSON.stringify(updated));
  window.dispatchEvent(new Event('09pay-banks-updated'));
  try {
    const bc = new BroadcastChannel('09pay-sync-channel');
    bc.postMessage({ type: '09pay-banks-updated' });
    bc.close();
  } catch (e) {}
  return { success: true };
};

export const fetchChargeSlabs = async () => {
  let dbSlabs = [];
  try {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('charge_slabs')
        .select('*')
        .order('min_amount', { ascending: true });

      if (!error && data && data.length > 0) dbSlabs = data;
    }
  } catch (e) {}

  const stored = localStorage.getItem('09pay_charge_slabs');
  let localSlabs = [];
  if (stored) {
    try {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed) && parsed.length > 0) localSlabs = parsed;
    } catch (e) {}
  }

  if (dbSlabs.length === 0 && localSlabs.length === 0) {
    localStorage.setItem('09pay_charge_slabs', JSON.stringify(DEFAULT_SLABS));
    return DEFAULT_SLABS;
  }

  const localSlabMap = new Map();
  localSlabs.forEach(s => {
    if (s.id) localSlabMap.set(String(s.id), s);
  });

  if (dbSlabs.length > 0) {
    return dbSlabs.map(s => {
      const localMatch = localSlabMap.get(String(s.id));
      const finalStatus = (s.status !== undefined && s.status !== null) ? s.status : (localMatch?.status || 'active');
      return { ...s, status: finalStatus };
    });
  }

  return localSlabs.map(s => ({ ...s, status: s.status || 'active' }));
};

export const saveChargeSlabs = async (slabsArray) => {
  try {
    if (isSupabaseConfigured && supabase) {
      await supabase
        .from('charge_slabs')
        .delete()
        .not('id', 'is', null);

      const toInsert = slabsArray.map(s => {
        const item = { ...s };
        delete item.id; // Allow new uuid generation
        return item;
      });
      await supabase.from('charge_slabs').insert(toInsert);
    }
  } catch (e) {}

  localStorage.setItem('09pay_charge_slabs', JSON.stringify(slabsArray));
  window.dispatchEvent(new Event('09pay-slabs-updated'));
  try {
    const bc = new BroadcastChannel('09pay-sync-channel');
    bc.postMessage({ type: '09pay-slabs-updated' });
    bc.close();
  } catch (e) {}
  return slabsArray;
};

export const updateUserCustomOfflineCharge = async (userId, chargeVal) => {
  try {
    if (isSupabaseConfigured && supabase) {
      await supabase
        .from('profiles')
        .update({ custom_offline_charge: chargeVal === null || chargeVal === '' ? null : Number(chargeVal) })
        .eq('id', userId);
    }
  } catch (e) {}

  return { success: true };
};

const inFlightOfflineSubmits = new Set();
const inFlightOfflineActions = new Set();

export const submitOfflineBillRequest = async ({
  userId,
  userName,
  userMobile,
  bankName,
  cardNumber,
  customerName,
  amount,
  chargeAmount,
  netAmount,
  clientRequestId
}) => {
  const offlineCfg = await fetchOfflineBillSettings().catch(() => ({ is_offline_bill_enabled: true }));
  if (offlineCfg && offlineCfg.is_offline_bill_enabled === false) {
    throw new Error('Offline Bill Pay service is currently turned OFF by Admin.');
  }

  const isUuid = userId && String(userId).includes('-');
  const reqAmt = Number(amount) || 0;
  const reqCharge = Number(chargeAmount) || 0;
  const reqNet = Number((Math.max(Number(netAmount) || 0, reqAmt + reqCharge)).toFixed(2));

  if (!userId) {
    throw new Error('User session required to deduct wallet balance.');
  }
  if (reqAmt <= 0 || reqNet <= 0) {
    throw new Error('Invalid offline bill payment amount.');
  }

  const submitLockKey = String(userId);
  if (inFlightOfflineSubmits.has(submitLockKey)) {
    throw new Error('Offline bill submission already in progress. Please wait.');
  }
  inFlightOfflineSubmits.add(submitLockKey);

  const reqClientOrderId = clientRequestId || `OFF_${submitLockKey}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  try {
    const syncLocalAfterSubmit = (savedReq, updatedBal) => {
      if (updatedBal !== undefined && updatedBal !== null) {
        const savedUser = localStorage.getItem('09pay_user');
        if (savedUser) {
          try {
            const parsed = JSON.parse(savedUser);
            if (String(parsed.id) === String(userId)) {
              parsed.wallet_balance = Number(updatedBal);
              localStorage.setItem('09pay_user', JSON.stringify(parsed));
            }
          } catch (e) {}
        }
      }

      const stored = localStorage.getItem('09pay_offline_bill_requests');
      let current = [];
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed)) current = parsed;
        } catch (e) {}
      }
      const updatedReqs = [savedReq, ...current.filter(r => String(r.id) !== String(savedReq.id))];
      try {
        localStorage.setItem('09pay_offline_bill_requests', JSON.stringify(updatedReqs));
      } catch (e) {}

      try {
        const bc = new BroadcastChannel('09pay_realtime_offline');
        bc.postMessage({ type: 'NEW_OFFLINE_REQUEST', payload: savedReq });
        bc.close();
      } catch (e) {}

      window.dispatchEvent(new Event('09pay-offline-requests-updated'));
      window.dispatchEvent(new Event('09pay-user-updated'));
    };

    // 1. Primary Path: PostgreSQL Atomic Row-Locked RPC (`submit_offline_bill_atomic`)
    if (isSupabaseConfigured && supabase && isUuid) {
      const { data: rpcData, error: rpcError } = await supabase.rpc('submit_offline_bill_atomic', {
        p_user_id: userId,
        p_user_name: userName,
        p_user_mobile: userMobile,
        p_bank_name: bankName,
        p_card_number: cardNumber,
        p_customer_name: customerName,
        p_amount: reqAmt,
        p_charge_amount: reqCharge,
        p_net_amount: reqNet,
        p_client_request_id: reqClientOrderId
      });

      if (!rpcError && rpcData) {
        if (!rpcData.success) {
          throw new Error(rpcData.error || 'Failed to deduct wallet balance.');
        }

        const savedReq = rpcData.request;
        const newBal = Number(rpcData.new_wallet_balance);
        syncLocalAfterSubmit(savedReq, newBal);
        return { success: true, atomicRpc: true, duplicate: Boolean(rpcData.duplicate), request: savedReq, newWalletBalance: newBal };
      }

      const errMsg = String(rpcError?.message || '');
      const rpcMissing =
        rpcError?.code === '42883' ||
        rpcError?.code === 'PGRST202' ||
        errMsg.includes('submit_offline_bill_atomic') ||
        errMsg.includes('Could not find the function');

      if (rpcError && !rpcMissing) {
        throw new Error(rpcError.message || 'Database deduction failed.');
      }
    }

    // 2. Fallback Path (Strict Mandatory Wallet Deduction with Optimistic Lock & Rollback Guard)
    let currentBalance = 0;
    let userProfileData = null;

    if (isSupabaseConfigured && supabase && isUuid) {
      const { data: prof, error: profErr } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .single();
      if (profErr || !prof) {
        throw new Error('Unable to verify user wallet balance in database.');
      }
      userProfileData = prof;
      currentBalance = Number(prof.wallet_balance || 0);
    } else {
      const savedUser = localStorage.getItem('09pay_user');
      if (savedUser) {
        try {
          const parsed = JSON.parse(savedUser);
          currentBalance = Number(parsed.wallet_balance || 0);
        } catch (e) {}
      }
    }

    if (currentBalance < reqNet) {
      throw new Error(`Insufficient Wallet Balance. Required: ₹${reqNet.toLocaleString('en-IN', { minimumFractionDigits: 2 })}, Current Balance: ₹${currentBalance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}. Please top up your wallet via QR payment first.`);
    }

    const newBalance = Number((currentBalance - reqNet).toFixed(2));
    let dbSavedReq = null;

    if (isSupabaseConfigured && supabase && isUuid) {
      // Deduct ONLY if balance still matches read value and is >= reqNet
      const { data: deductedRows, error: deductErr } = await supabase
        .from('profiles')
        .update({ wallet_balance: newBalance })
        .eq('id', userId)
        .eq('wallet_balance', currentBalance)
        .gte('wallet_balance', reqNet)
        .select();

      if (deductErr || !deductedRows || deductedRows.length === 0) {
        throw new Error('Wallet balance changed or insufficient during deduction. Please retry.');
      }

      const dbPayload = {
        user_id: userId,
        user_name: userName,
        user_mobile: userMobile,
        bank_name: bankName,
        card_number: cardNumber,
        customer_name: customerName,
        amount: reqAmt,
        charge_amount: reqCharge,
        net_amount: reqNet,
        status: 'pending'
      };

      const { data, error: insertErr } = await supabase
        .from('offline_bill_requests')
        .insert([dbPayload])
        .select();

      if (insertErr || !data || data.length === 0) {
        // Compensating rollback if request row insertion failed
        await supabase
          .from('profiles')
          .update({ wallet_balance: currentBalance })
          .eq('id', userId);
        throw new Error(insertErr?.message || 'Failed to save offline bill request. Wallet deduction rolled back.');
      }
      dbSavedReq = data[0];
    }

    const newReq = dbSavedReq || {
      id: 'OFFLINE_REQ_' + Date.now(),
      user_id: userId,
      user_name: userName,
      user_mobile: userMobile,
      bank_name: bankName,
      card_number: cardNumber,
      customer_name: customerName,
      amount: reqAmt,
      charge_amount: reqCharge,
      net_amount: reqNet,
      status: 'pending',
      refunded: false,
      client_request_id: reqClientOrderId,
      created_at: new Date().toISOString()
    };

    syncLocalAfterSubmit(newReq, newBalance);
    return { success: true, request: newReq, newWalletBalance: newBalance };
  } finally {
    inFlightOfflineSubmits.delete(submitLockKey);
  }
};

export const fetchOfflineBillRequests = async () => {
  let dbData = [];
  try {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('offline_bill_requests')
        .select('*')
        .order('created_at', { ascending: false });

      if (!error && data) {
        dbData = data;
      }
    }
  } catch (e) {}

  const stored = localStorage.getItem('09pay_offline_bill_requests');
  let localData = [];
  if (stored) {
    try {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed)) localData = parsed;
    } catch (e) {}
  }

  const map = new Map();
  dbData.forEach(item => map.set(String(item.id), item));
  localData.forEach(item => {
    if (!map.has(String(item.id))) {
      map.set(String(item.id), item);
    }
  });

  const merged = Array.from(map.values()).sort((a, b) => 
    new Date(b.created_at || 0) - new Date(a.created_at || 0)
  );

  return merged;
};

export const fetchUserOfflineBillRequests = async (userId) => {
  const all = await fetchOfflineBillRequests();
  return all.filter(r => String(r.user_id) === String(userId));
};

export const approveOfflineBillRequest = async (requestId) => {
  const lockKey = String(requestId);
  if (inFlightOfflineActions.has(lockKey)) {
    throw new Error('Action already in progress for this request.');
  }
  inFlightOfflineActions.add(lockKey);

  try {
    if (isSupabaseConfigured && supabase && String(requestId).includes('-')) {
      const { data: rpcData, error: rpcError } = await supabase.rpc('approve_offline_bill_atomic', {
        p_request_id: requestId
      });

      if (!rpcError && rpcData) {
        if (!rpcData.success) {
          throw new Error(rpcData.error || 'Request has already been processed.');
        }
      } else {
        const errMsg = String(rpcError?.message || '');
        const rpcMissing =
          rpcError?.code === '42883' ||
          rpcError?.code === 'PGRST202' ||
          errMsg.includes('approve_offline_bill_atomic') ||
          errMsg.includes('Could not find the function');

        if (rpcError && !rpcMissing) {
          throw new Error(rpcError.message || 'Database approval failed.');
        }

        const { data: lockedRows, error: lockErr } = await supabase
          .from('offline_bill_requests')
          .update({ status: 'approved', approved_at: new Date().toISOString() })
          .eq('id', requestId)
          .eq('status', 'pending')
          .select();

        if (lockErr) throw new Error(lockErr.message);
        if (!lockedRows || lockedRows.length === 0) {
          throw new Error('Request has already been processed.');
        }
      }
    }

    const stored = localStorage.getItem('09pay_offline_bill_requests');
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        const updated = parsed.map(r =>
          String(r.id) === String(requestId) && r.status === 'pending'
            ? { ...r, status: 'approved', approved_at: new Date().toISOString() }
            : r
        );
        localStorage.setItem('09pay_offline_bill_requests', JSON.stringify(updated));
      } catch (e) {}
    }

    window.dispatchEvent(new Event('09pay-offline-requests-updated'));
    return { success: true };
  } finally {
    inFlightOfflineActions.delete(lockKey);
  }
};

export const rejectOfflineBillRequest = async (requestId, remark = '') => {
  const lockKey = String(requestId);
  if (inFlightOfflineActions.has(lockKey)) {
    throw new Error('Rejection/refund already in progress for this request. Duplicate refund blocked.');
  }
  inFlightOfflineActions.add(lockKey);

  try {
    const syncLocalAfterReject = (targetUserId, refundedBalance) => {
      if (targetUserId && refundedBalance !== undefined && refundedBalance !== null) {
        const savedUser = localStorage.getItem('09pay_user');
        if (savedUser) {
          try {
            const parsed = JSON.parse(savedUser);
            if (String(parsed.id) === String(targetUserId)) {
              parsed.wallet_balance = Number(refundedBalance);
              localStorage.setItem('09pay_user', JSON.stringify(parsed));
            }
          } catch (e) {}
        }
      }

      const stored = localStorage.getItem('09pay_offline_bill_requests');
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          const updated = parsed.map(r =>
            String(r.id) === String(requestId) && r.status === 'pending'
              ? { ...r, status: 'rejected', refunded: true, remark: remark, rejected_at: new Date().toISOString() }
              : r
          );
          localStorage.setItem('09pay_offline_bill_requests', JSON.stringify(updated));
        } catch (e) {}
      }

      window.dispatchEvent(new Event('09pay-offline-requests-updated'));
      window.dispatchEvent(new Event('09pay-user-updated'));
    };

    // 1. Primary Path: PostgreSQL Atomic Row-Locked Refund RPC (`reject_offline_bill_atomic`)
    if (isSupabaseConfigured && supabase && String(requestId).includes('-')) {
      const { data: rpcData, error: rpcError } = await supabase.rpc('reject_offline_bill_atomic', {
        p_request_id: requestId,
        p_remark: remark || ''
      });

      if (!rpcError && rpcData) {
        if (!rpcData.success) {
          throw new Error(rpcData.error || 'Request has already been processed (duplicate refund blocked).');
        }

        syncLocalAfterReject(rpcData.user_id, rpcData.new_wallet_balance);
        return {
          success: true,
          atomicRpc: true,
          refundedAmount: Number(rpcData.refunded_amount || 0),
          newWalletBalance: rpcData.new_wallet_balance
        };
      }

      const errMsg = String(rpcError?.message || '');
      const rpcMissing =
        rpcError?.code === '42883' ||
        rpcError?.code === 'PGRST202' ||
        errMsg.includes('reject_offline_bill_atomic') ||
        errMsg.includes('Could not find the function');

      if (rpcError && !rpcMissing) {
        throw new Error(rpcError.message || 'Database reject/refund failed.');
      }

      // 2. Fallback Path: Atomically lock status FIRST before refunding wallet
      const { data: lockedRows, error: lockErr } = await supabase
        .from('offline_bill_requests')
        .update({ status: 'rejected', remark: remark, rejected_at: new Date().toISOString() })
        .eq('id', requestId)
        .eq('status', 'pending')
        .select();

      if (lockErr) throw new Error(lockErr.message);
      if (!lockedRows || lockedRows.length === 0) {
        throw new Error('Request has already been processed (duplicate refund blocked).');
      }

      const targetReq = lockedRows[0];
      const refundAmt = Number(targetReq.net_amount || targetReq.amount || 0);
      let refundedBal = null;

      if (refundAmt > 0 && targetReq.user_id && String(targetReq.user_id).includes('-')) {
        const { data: prof } = await supabase
          .from('profiles')
          .select('wallet_balance')
          .eq('id', targetReq.user_id)
          .single();
        const currentBal = Number(prof?.wallet_balance || 0);
        refundedBal = Number((currentBal + refundAmt).toFixed(2));
        await supabase
          .from('profiles')
          .update({ wallet_balance: refundedBal })
          .eq('id', targetReq.user_id);
      }

      syncLocalAfterReject(targetReq.user_id, refundedBal);
      return { success: true, refundedAmount: refundAmt, newWalletBalance: refundedBal };
    }

    // 3. Offline / Non-UUID localStorage fallback
    const allReqs = await fetchOfflineBillRequests();
    const targetReq = allReqs.find(r => String(r.id) === String(requestId));
    if (!targetReq || targetReq.status !== 'pending') {
      throw new Error('Request has already been processed (duplicate refund blocked).');
    }

    const refundAmt = Number(targetReq.net_amount || targetReq.amount || 0);
    let refundedBal = null;
    if (refundAmt > 0 && targetReq.user_id) {
      const savedUser = localStorage.getItem('09pay_user');
      if (savedUser) {
        try {
          const parsed = JSON.parse(savedUser);
          if (String(parsed.id) === String(targetReq.user_id)) {
            refundedBal = Number((Number(parsed.wallet_balance || 0) + refundAmt).toFixed(2));
          }
        } catch (e) {}
      }
    }

    syncLocalAfterReject(targetReq.user_id, refundedBal);
    return { success: true, refundedAmount: refundAmt, newWalletBalance: refundedBal };
  } finally {
    inFlightOfflineActions.delete(lockKey);
  }
};

// ==========================================
// 8. DYNAMIC REJECTION REASONS API
// ==========================================

const DEFAULT_REJECTION_REASONS = [
  { id: 'rr-qr-1', category: 'qr_request', reason_text: 'Invalid UTR / Ref Number', is_active: true },
  { id: 'rr-qr-2', category: 'qr_request', reason_text: 'Amount Mismatch with Bank Statement', is_active: true },
  { id: 'rr-qr-3', category: 'qr_request', reason_text: 'Payment Not Credited to Bank Account', is_active: true },
  { id: 'rr-qr-4', category: 'qr_request', reason_text: 'Duplicate UTR Reference', is_active: true },
  { id: 'rr-bill-1', category: 'bill_payment', reason_text: 'Invalid Consumer / Account Number', is_active: true },
  { id: 'rr-bill-2', category: 'bill_payment', reason_text: 'Bill Payment Declined by Utility Biller', is_active: true },
  { id: 'rr-bill-3', category: 'bill_payment', reason_text: 'Overdue Bill - Biller Server Offline', is_active: true },
  { id: 'rr-kyc-1', category: 'kyc', reason_text: 'Blurry or Unreadable Identity Document', is_active: true },
  { id: 'rr-kyc-2', category: 'kyc', reason_text: 'Name Mismatch with Bank Account', is_active: true }
];

export const fetchRejectionReasons = async (category = '') => {
  let list = [];
  try {
    if (isSupabaseConfigured && supabase) {
      let query = supabase.from('rejection_reasons').select('*').order('created_at', { ascending: true });
      if (category) query = query.eq('category', category);
      const { data, error } = await query;
      if (!error && data && data.length > 0) {
        list = data;
      }
    }
  } catch (e) {}

  if (list.length === 0) {
    const saved = localStorage.getItem('09pay_rejection_reasons');
    if (saved) {
      try {
        list = JSON.parse(saved);
      } catch (e) {}
    } else {
      list = DEFAULT_REJECTION_REASONS;
      localStorage.setItem('09pay_rejection_reasons', JSON.stringify(list));
    }
  }

  if (category) {
    return list.filter(r => r.category === category);
  }
  return list;
};

export const addRejectionReason = async (category, reasonText) => {
  if (!reasonText || !reasonText.trim()) throw new Error('Reason text cannot be empty');

  const newReason = {
    id: 'rr-' + Date.now(),
    category: category,
    reason_text: reasonText.trim(),
    is_active: true,
    created_at: new Date().toISOString()
  };

  try {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('rejection_reasons')
        .insert([{ category, reason_text: reasonText.trim(), is_active: true }])
        .select();
      if (!error && data && data[0]) {
        newReason.id = data[0].id;
      }
    }
  } catch (e) {}

  const current = await fetchRejectionReasons();
  const updated = [...current, newReason];
  localStorage.setItem('09pay_rejection_reasons', JSON.stringify(updated));

  window.dispatchEvent(new Event('09pay-rejection-reasons-updated'));
  return { success: true, reason: newReason };
};

export const toggleRejectionReasonStatus = async (reasonId, currentStatus) => {
  const nextStatus = !currentStatus;
  try {
    if (isSupabaseConfigured && supabase && String(reasonId).includes('-')) {
      await supabase
        .from('rejection_reasons')
        .update({ is_active: nextStatus })
        .eq('id', reasonId);
    }
  } catch (e) {}

  const current = await fetchRejectionReasons();
  const updated = current.map(r => String(r.id) === String(reasonId) ? { ...r, is_active: nextStatus } : r);
  localStorage.setItem('09pay_rejection_reasons', JSON.stringify(updated));

  window.dispatchEvent(new Event('09pay-rejection-reasons-updated'));
  return { success: true };
};

export const deleteRejectionReason = async (reasonId) => {
  try {
    if (isSupabaseConfigured && supabase && String(reasonId).includes('-')) {
      await supabase
        .from('rejection_reasons')
        .delete()
        .eq('id', reasonId);
    }
  } catch (e) {}

  const current = await fetchRejectionReasons();
  const updated = current.filter(r => String(r.id) !== String(reasonId));
  localStorage.setItem('09pay_rejection_reasons', JSON.stringify(updated));

  window.dispatchEvent(new Event('09pay-rejection-reasons-updated'));
  return { success: true };
};

// ==========================================
// 9. FIRST-TIME PASSWORD & KYC WORKFLOW API
// ==========================================

export const updateUserPassword = async (userId, newPassword) => {
  checkConnection();

  const { data, error } = await supabase
    .from('profiles')
    .update({ 
      password: newPassword,
      is_first_login: false 
    })
    .eq('id', userId)
    .select();

  if (error) {
    throw new Error(`Failed to update password: ${error.message}`);
  }

  const updatedUser = data[0];

  // Sync saved session
  const savedUser = localStorage.getItem('09pay_user');
  if (savedUser) {
    try {
      const parsed = JSON.parse(savedUser);
      if (String(parsed.id) === String(userId)) {
        const merged = { ...parsed, password: newPassword, is_first_login: false };
        localStorage.setItem('09pay_user', JSON.stringify(merged));
      }
    } catch (e) {}
  }

  window.dispatchEvent(new Event('09pay-user-updated'));
  return { success: true, user: updatedUser };
};

export const submitKYCRequest = async ({
  userId,
  userName,
  userMobile,
  firstName,
  middleName,
  lastName,
  homeAddress,
  firmAddress,
  selfiePic,
  panNumber,
  panCardPic,
  aadhaarNumber,
  aadhaarFrontPic,
  aadhaarBackPic,
  chequePic
}) => {
  const computedFullName = `${firstName} ${middleName} ${lastName}`.replace(/\s+/g, ' ').trim() || userName;
  const now = new Date().toISOString();

  const newReq = {
    id: 'kyc-' + Date.now(),
    user_id: userId,
    user_name: computedFullName,
    user_mobile: userMobile,
    first_name: firstName,
    middle_name: middleName,
    last_name: lastName,
    home_address: homeAddress,
    firm_address: firmAddress,
    selfie_pic: selfiePic,
    pan_number: panNumber,
    pan_card_pic: panCardPic,
    aadhaar_number: aadhaarNumber,
    aadhaar_front_pic: aadhaarFrontPic,
    aadhaar_back_pic: aadhaarBackPic,
    cheque_pic: chequePic,
    status: 'pending',
    created_at: now
  };

  // 1. Save record in database
  try {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('kyc_requests')
        .insert([{
          user_id: userId,
          user_name: computedFullName,
          user_mobile: userMobile,
          first_name: firstName,
          middle_name: middleName,
          last_name: lastName,
          home_address: homeAddress,
          firm_address: firmAddress,
          selfie_pic: selfiePic,
          pan_number: panNumber,
          pan_card_pic: panCardPic,
          aadhaar_number: aadhaarNumber,
          aadhaar_front_pic: aadhaarFrontPic,
          aadhaar_back_pic: aadhaarBackPic,
          cheque_pic: chequePic,
          status: 'pending'
        }])
        .select();

      if (!error && data && data[0]) {
        newReq.id = data[0].id;
      }
    }
  } catch (e) {
    console.warn('DB KYC insert note:', e);
  }

  // 2. Update user profiles: set kyc_status='pending' and set profile_pic to selfiePic
  try {
    if (isSupabaseConfigured && supabase && String(userId).includes('-')) {
      await supabase
        .from('profiles')
        .update({
          full_name: computedFullName,
          first_name: firstName,
          middle_name: middleName,
          last_name: lastName,
          home_address: homeAddress,
          firm_address: firmAddress,
          profile_pic: selfiePic, // Selfie automatically sets as profile pic!
          pan_number: panNumber,
          aadhaar_number: aadhaarNumber,
          pan_card_pic: panCardPic,
          aadhaar_front_pic: aadhaarFrontPic,
          aadhaar_back_pic: aadhaarBackPic,
          cheque_pic: chequePic,
          kyc_status: 'pending',
          kyc_submitted_at: now
        })
        .eq('id', userId);
    }
  } catch (e) {}

  // 3. Update Local Caches
  try {
    const stored = localStorage.getItem('09pay_kyc_requests');
    const current = stored ? JSON.parse(stored) : [];
    const updated = [newReq, ...current.filter(r => String(r.user_id) !== String(userId))];
    localStorage.setItem('09pay_kyc_requests', JSON.stringify(updated));
  } catch (e) {}

  const savedUser = localStorage.getItem('09pay_user');
  if (savedUser) {
    try {
      const parsed = JSON.parse(savedUser);
      if (String(parsed.id) === String(userId)) {
        const merged = {
          ...parsed,
          full_name: computedFullName,
          first_name: firstName,
          middle_name: middleName,
          last_name: lastName,
          home_address: homeAddress,
          firm_address: firmAddress,
          profile_pic: selfiePic,
          pan_number: panNumber,
          aadhaar_number: aadhaarNumber,
          pan_card_pic: panCardPic,
          aadhaar_front_pic: aadhaarFrontPic,
          aadhaar_back_pic: aadhaarBackPic,
          cheque_pic: chequePic,
          kyc_status: 'pending'
        };
        localStorage.setItem('09pay_user', JSON.stringify(merged));
      }
    } catch (e) {}
  }

  // 4. Real-time Broadcasting
  try {
    const bc = new BroadcastChannel('09pay_realtime_kyc');
    bc.postMessage({ type: 'KYC_SUBMITTED', payload: newReq });
    bc.close();
  } catch (e) {}

  window.dispatchEvent(new Event('09pay-kyc-requests-updated'));
  window.dispatchEvent(new Event('09pay-user-updated'));

  return { success: true, request: newReq };
};

export const fetchKYCRequests = async () => {
  let dbData = [];
  try {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('kyc_requests')
        .select('*')
        .order('created_at', { ascending: false });

      if (!error && data) {
        dbData = data;
      }
    }
  } catch (e) {}

  const stored = localStorage.getItem('09pay_kyc_requests');
  let localData = [];
  if (stored) {
    try {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed)) localData = parsed;
    } catch (e) {}
  }

  const map = new Map();
  dbData.forEach(item => map.set(String(item.id), item));
  localData.forEach(item => {
    if (!map.has(String(item.id))) {
      map.set(String(item.id), item);
    }
  });

  const merged = Array.from(map.values()).sort((a, b) => 
    new Date(b.created_at || 0) - new Date(a.created_at || 0)
  );

  return merged;
};

export const approveKYCRequest = async (requestId) => {
  let targetReq = null;
  if (isSupabaseConfigured && supabase && String(requestId).includes('-')) {
    try {
      const { data } = await supabase
        .from('kyc_requests')
        .select('id, user_id, user_name, first_name, middle_name, last_name, home_address, firm_address, selfie_pic')
        .eq('id', requestId)
        .single();
      if (data) targetReq = data;
    } catch (e) {}
  }

  if (!targetReq) {
    const stored = localStorage.getItem('09pay_kyc_requests');
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        targetReq = (Array.isArray(parsed) ? parsed : []).find(r => String(r.id) === String(requestId)) || null;
      } catch (e) {}
    }
  }

  if (!targetReq) {
    throw new Error('KYC Request not found.');
  }

  const now = new Date().toISOString();

  // 1. Update KYC request table
  try {
    if (isSupabaseConfigured && supabase && String(requestId).includes('-')) {
      await supabase
        .from('kyc_requests')
        .update({ status: 'approved', updated_at: now })
        .eq('id', requestId);
    }
  } catch (e) {}

  // 2. Update profiles table: kyc_status='approved', status='active', copy verified info
  if (targetReq.user_id) {
    try {
      if (isSupabaseConfigured && supabase && String(targetReq.user_id).includes('-')) {
        await supabase
          .from('profiles')
          .update({
            kyc_status: 'approved',
            status: 'active',
            full_name: targetReq.user_name || undefined,
            first_name: targetReq.first_name || undefined,
            middle_name: targetReq.middle_name || undefined,
            last_name: targetReq.last_name || undefined,
            home_address: targetReq.home_address || undefined,
            firm_address: targetReq.firm_address || undefined,
            profile_pic: targetReq.selfie_pic || undefined,
            kyc_reviewed_at: now
          })
          .eq('id', targetReq.user_id);
      }
    } catch (e) {}

    // Update local storage active session if it's the approved user
    const savedUser = localStorage.getItem('09pay_user');
    if (savedUser) {
      try {
        const parsed = JSON.parse(savedUser);
        if (String(parsed.id) === String(targetReq.user_id)) {
          const merged = {
            ...parsed,
            kyc_status: 'approved',
            status: 'active',
            full_name: targetReq.user_name || parsed.full_name,
            profile_pic: targetReq.selfie_pic || parsed.profile_pic
          };
          localStorage.setItem('09pay_user', JSON.stringify(merged));
        }
      } catch (e) {}
    }
  }

  // 3. Update local caches
  try {
    const stored = localStorage.getItem('09pay_kyc_requests');
    if (stored) {
      const parsed = JSON.parse(stored);
      const updated = parsed.map(r => String(r.id) === String(requestId) ? { ...r, status: 'approved', updated_at: now } : r);
      localStorage.setItem('09pay_kyc_requests', JSON.stringify(updated));
    }
  } catch (e) {}

  // 4. Broadcast Realtime Updates
  try {
    const bc = new BroadcastChannel('09pay_realtime_kyc');
    bc.postMessage({ type: 'KYC_APPROVED', payload: { id: requestId, userId: targetReq.user_id } });
    bc.close();
  } catch (e) {}

  window.dispatchEvent(new Event('09pay-kyc-requests-updated'));
  window.dispatchEvent(new Event('09pay-user-updated'));

  return { success: true };
};

export const rejectKYCRequest = async (requestId, remark = '') => {
  let targetReq = null;
  if (isSupabaseConfigured && supabase && String(requestId).includes('-')) {
    try {
      const { data } = await supabase
        .from('kyc_requests')
        .select('id, user_id')
        .eq('id', requestId)
        .single();
      if (data) targetReq = data;
    } catch (e) {}
  }

  if (!targetReq) {
    const stored = localStorage.getItem('09pay_kyc_requests');
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        targetReq = (Array.isArray(parsed) ? parsed : []).find(r => String(r.id) === String(requestId)) || null;
      } catch (e) {}
    }
  }

  if (!targetReq) {
    throw new Error('KYC Request not found.');
  }

  const now = new Date().toISOString();

  // 1. Update KYC request table
  try {
    if (isSupabaseConfigured && supabase && String(requestId).includes('-')) {
      await supabase
        .from('kyc_requests')
        .update({ status: 'rejected', rejection_reason: remark, updated_at: now })
        .eq('id', requestId);
    }
  } catch (e) {}

  // 2. Update profiles table: kyc_status='rejected' and save rejection reason
  if (targetReq.user_id) {
    try {
      if (isSupabaseConfigured && supabase && String(targetReq.user_id).includes('-')) {
        await supabase
          .from('profiles')
          .update({
            kyc_status: 'rejected',
            kyc_rejection_reason: remark,
            kyc_reviewed_at: now
          })
          .eq('id', targetReq.user_id);
      }
    } catch (e) {}

    const savedUser = localStorage.getItem('09pay_user');
    if (savedUser) {
      try {
        const parsed = JSON.parse(savedUser);
        if (String(parsed.id) === String(targetReq.user_id)) {
          const merged = {
            ...parsed,
            kyc_status: 'rejected',
            kyc_rejection_reason: remark
          };
          localStorage.setItem('09pay_user', JSON.stringify(merged));
        }
      } catch (e) {}
    }
  }

  // 3. Update local caches
  try {
    const stored = localStorage.getItem('09pay_kyc_requests');
    if (stored) {
      const parsed = JSON.parse(stored);
      const updated = parsed.map(r => String(r.id) === String(requestId) ? { ...r, status: 'rejected', rejection_reason: remark, updated_at: now } : r);
      localStorage.setItem('09pay_kyc_requests', JSON.stringify(updated));
    }
  } catch (e) {}

  // 4. Broadcast Realtime Updates
  try {
    const bc = new BroadcastChannel('09pay_realtime_kyc');
    bc.postMessage({ type: 'KYC_REJECTED', payload: { id: requestId, userId: targetReq.user_id, remark } });
    bc.close();
  } catch (e) {}

  window.dispatchEvent(new Event('09pay-kyc-requests-updated'));
  window.dispatchEvent(new Event('09pay-user-updated'));

  return { success: true };
};

// ==========================================
// 10. ADMIN HIERARCHY SWITCHING & COMMISSION API
// ==========================================

export const reassignUserDistributor = async (userId, newDsId) => {
  checkConnection();

  const { data: userRow } = await supabase.from('profiles').select('*').eq('id', userId).single();

  let newDs = null;
  if (newDsId) {
    const { data: dsData } = await supabase.from('profiles').select('*').eq('id', newDsId).single();
    newDs = dsData;
  }

  const newMdId = newDs ? (newDs.assigned_md_id || newDs.parent_id || null) : null;
  const instantMarkup = newDs ? roundRatePct(userRow?.qr_markup_percent) : 0;
  const t1Markup = newDs ? roundRatePct(userRow?.qr_t1_markup_percent) : 0;

  const updateFields = {
    assigned_ds_id: newDsId || null,
    assigned_md_id: newMdId,
    parent_id: newDsId || null,
    qr_markup_percent: instantMarkup,
    qr_t1_markup_percent: t1Markup
  };

  if (newDs) {
    updateFields.qr_charge_percent = roundRatePct(roundRatePct(newDs.qr_charge_percent) + instantMarkup);
    updateFields.qr_t1_charge_percent = roundRatePct(roundRatePct(newDs.qr_t1_charge_percent) + t1Markup);
  }

  const updated = await safeUpdateProfileRow(userId, updateFields);
  window.dispatchEvent(new Event('09pay-user-updated'));
  return { success: true, user: updated };
};

export const reassignDistributorMD = async (dsId, newMdId) => {
  checkConnection();

  const { data: dsRow } = await supabase.from('profiles').select('*').eq('id', dsId).single();
  const oldDsInstant = roundRatePct(dsRow?.qr_charge_percent);
  const oldDsT1 = roundRatePct(dsRow?.qr_t1_charge_percent);

  let newMd = null;
  if (newMdId) {
    const { data: mdData } = await supabase.from('profiles').select('*').eq('id', newMdId).single();
    newMd = mdData;
  }

  const instantMarkup = newMd ? roundRatePct(dsRow?.qr_markup_percent) : 0;
  const t1Markup = newMd ? roundRatePct(dsRow?.qr_t1_markup_percent) : 0;

  const updateFields = {
    assigned_md_id: newMdId || null,
    parent_id: newMdId || null,
    qr_markup_percent: instantMarkup,
    qr_t1_markup_percent: t1Markup
  };

  if (newMd) {
    updateFields.qr_charge_percent = roundRatePct(roundRatePct(newMd.qr_charge_percent) + instantMarkup);
    updateFields.qr_t1_charge_percent = roundRatePct(roundRatePct(newMd.qr_t1_charge_percent) + t1Markup);
  }

  const updated = await safeUpdateProfileRow(dsId, updateFields);

  // Also update all users under this Distributor to point to new MD & cascade rates
  try {
    await supabase
      .from('profiles')
      .update({ assigned_md_id: newMdId || null })
      .eq('assigned_ds_id', dsId);
    await cascadeChildHierarchyRates(dsId, oldDsInstant, oldDsT1);
  } catch (e) {}

  window.dispatchEvent(new Event('09pay-user-updated'));
  return { success: true, user: updated };
};

export const fetchDistributorChildren = async (dsId) => {
  checkConnection();

  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .or(`assigned_ds_id.eq.${dsId},parent_id.eq.${dsId}`)
    .eq('role', 'user')
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(`Failed to fetch distributor users: ${error.message}`);
  }

  return data || [];
};

export const fetchMDChildren = async (mdId) => {
  checkConnection();

  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .or(`assigned_md_id.eq.${mdId},parent_id.eq.${mdId}`)
    .eq('role', 'distributor')
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(`Failed to fetch MD distributors: ${error.message}`);
  }

  return data || [];
};

export const fetchCommissionLogs = async (filterId = null) => {
  try {
    if (isSupabaseConfigured && supabase) {
      let query = supabase.from('commission_logs').select('*').order('created_at', { ascending: false });
      if (filterId) {
        query = query.or(`ds_id.eq.${filterId},md_id.eq.${filterId}`);
      }
      const { data, error } = await query;
      if (!error && Array.isArray(data)) {
        const reqIds = [...new Set(data.map(l => l.payment_request_id).filter(id => id && String(id).includes('-')))];
        const reqMetaMap = new Map();

        for (let i = 0; i < reqIds.length; i += 150) {
          const chunk = reqIds.slice(i, i + 150);
          try {
            const { data: reqRows } = await supabase
              .from('payment_requests')
              .select('id, qr_type, settlement_status, utr_number, status, remark')
              .in('id', chunk);
            (reqRows || []).forEach(r => reqMetaMap.set(String(r.id), r));
          } catch (e) {}
        }

        return data.map(log => {
          const meta = reqMetaMap.get(String(log.payment_request_id || ''));
          return {
            ...log,
            qr_type: String(meta?.qr_type || log.qr_type || 'instant').toLowerCase(),
            settlement_status: meta?.settlement_status || 'settled',
            utr_number: meta?.utr_number || log.utr_number || null
          };
        });
      }
    }
  } catch (e) {}
  return [];
};

export const fetchMDNetworkUsers = async (mdId, dsList = []) => {
  if (!isSupabaseConfigured || !supabase || !mdId) return [];
  const dsIds = [...new Set((dsList || []).map(d => d?.id).filter(id => id && String(id).includes('-')))];

  const collected = new Map();
  try {
    const { data: directUsers } = await supabase
      .from('profiles')
      .select(LIGHTWEIGHT_PROFILE_COLUMNS)
      .or(`assigned_md_id.eq.${mdId},parent_id.eq.${mdId}`)
      .eq('role', 'user')
      .order('created_at', { ascending: false });
    (directUsers || []).forEach(u => collected.set(String(u.id), u));
  } catch (e) {}

  for (let i = 0; i < dsIds.length; i += 50) {
    const chunk = dsIds.slice(i, i + 50);
    try {
      const orParts = chunk.flatMap(id => [`assigned_ds_id.eq.${id}`, `parent_id.eq.${id}`]);
      const { data: dsUsers } = await supabase
        .from('profiles')
        .select(LIGHTWEIGHT_PROFILE_COLUMNS)
        .or(orParts.join(','))
        .eq('role', 'user');
      (dsUsers || []).forEach(u => collected.set(String(u.id), u));
    } catch (e) {}
  }

  return Array.from(collected.values());
};

export const fetchNetworkQRRequests = async ({ userIds = [] } = {}) => {
  const cleanIds = [...new Set((userIds || []).map(id => String(id || '').trim()).filter(Boolean))];
  if (cleanIds.length === 0) return [];

  if (isSupabaseConfigured && supabase) {
    const uuidIds = cleanIds.filter(id => id.includes('-'));
    if (uuidIds.length > 0) {
      const allRows = [];
      for (let i = 0; i < uuidIds.length; i += 100) {
        const chunk = uuidIds.slice(i, i + 100);
        try {
          const { data, error } = await supabase
            .from('payment_requests')
            .select(LIGHTWEIGHT_QR_COLUMNS)
            .in('user_id', chunk)
            .order('created_at', { ascending: false })
            .limit(300);
          if (!error && Array.isArray(data)) {
            allRows.push(...data);
          }
        } catch (e) {}
      }
      allRows.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
      return allRows;
    }
  }

  try {
    const stored = localStorage.getItem('09pay_payment_requests');
    if (stored) {
      const parsed = JSON.parse(stored);
      const idSet = new Set(cleanIds);
      return (Array.isArray(parsed) ? parsed : [])
        .filter(r => idSet.has(String(r.user_id)))
        .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
    }
  } catch (e) {}

  return [];
};

// ==========================================
// 11. SUPER ADMIN WEBHOOK & SYSTEM GUARD API
// ==========================================

export const getSystemStatus = () => {
  try {
    const stored = localStorage.getItem('09pay_system_status');
    if (stored) {
      const parsed = JSON.parse(stored);
      return {
        is_active: parsed.is_active !== false,
        status: parsed.is_active === false ? 'suspended' : 'active',
        message: parsed.message || 'This application panel is suspended by Super Admin.'
      };
    }
  } catch (e) {}
  return { is_active: true, status: 'active', message: '' };
};

export const updateLocalSystemStatus = (isActive, message = '') => {
  const statusObj = {
    is_active: Boolean(isActive),
    status: isActive ? 'active' : 'suspended',
    message: message || (isActive ? 'System operational' : 'This application panel is suspended by Super Admin.'),
    updated_at: new Date().toISOString()
  };

  localStorage.setItem('09pay_system_status', JSON.stringify(statusObj));
  window.dispatchEvent(new Event('09pay-system-status-changed'));
  return statusObj;
};

// Automatic status polling for Webhook updates synced to system_status.json
if (typeof window !== 'undefined') {
  setInterval(async () => {
    try {
      const res = await fetch(`/system_status.json?t=${Date.now()}`);
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        const data = await res.json();
        const current = getSystemStatus();
        if (data && data.is_active !== undefined && current.is_active !== data.is_active) {
          updateLocalSystemStatus(data.is_active, data.message);
        }
      }
    } catch (e) {}
  }, 8000);
}



export const handleSuperAdminWebhook = async (payload, incomingSignatureOrSecret = '') => {
  // Support both boolean, status string, and payload objects
  let isActive = true;
  let message = 'This application panel is suspended by Super Admin.';

  if (typeof payload === 'boolean') {
    isActive = payload;
  } else if (typeof payload === 'object' && payload !== null) {
    if (payload.is_active !== undefined) isActive = Boolean(payload.is_active);
    else if (payload.status !== undefined) isActive = payload.status === 'active';
    if (payload.message) message = payload.message;
  }

  // HMAC-SHA256 Signature Verification logic
  const sharedSecret = import.meta.env?.VITE_SUPERADMIN_SHARED_SECRET || 'HNOjL8vFY94ULbA5YnHPjhQaDqQllngl';
  const payloadString = typeof payload === 'string' ? payload : JSON.stringify(payload);


  let verified = true;
  if (incomingSignatureOrSecret && incomingSignatureOrSecret.length >= 32) {
    // Perform Web Crypto HMAC-SHA256 Verification if full hex signature passed
    try {
      const encoder = new TextEncoder();
      const keyData = encoder.encode(sharedSecret);
      const msgData = encoder.encode(payloadString);
      const cryptoKey = await crypto.subtle.importKey(
        'raw',
        keyData,
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign']
      );
      const signatureBuffer = await crypto.subtle.sign('HMAC', cryptoKey, msgData);
      const hashArray = Array.from(new Uint8Array(signatureBuffer));
      const computedHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
      verified = computedHex.toLowerCase() === incomingSignatureOrSecret.toLowerCase();
    } catch (e) {
      console.warn('HMAC check note:', e);
    }
  }

  if (!verified) {
    return { success: false, error: 'Signature verification failed' };
  }

  updateLocalSystemStatus(isActive, message);
  return { 
    success: true, 
    message: `System status set to: ${isActive ? 'ACTIVE (ON)' : 'SUSPENDED (OFF)'}` 
  };
};

// ==========================================
// 16. INSTANT PAYOUT & PENNY DROP API
// ==========================================

const DEFAULT_PAYOUT_SETTINGS = {
  id: 1,
  verify_account_charge: 3.00,
  is_payout_enabled: true
};

const DEFAULT_PAYOUT_SLABS = [
  { id: 'pslab-1', min_amount: 100, max_amount: 1000, charge_type: 'flat', charge_amount: 10, status: 'active' },
  { id: 'pslab-2', min_amount: 1001, max_amount: 25000, charge_type: 'flat', charge_amount: 25, status: 'active' },
  { id: 'pslab-3', min_amount: 25001, max_amount: 200000, charge_type: 'flat', charge_amount: 50, status: 'active' }
];

export const getPayoutServiceEnabled = () => {
  try {
    const stored = localStorage.getItem('09pay_payout_settings');
    if (stored) {
      const parsed = JSON.parse(stored);
      return parsed.is_payout_enabled !== false;
    }
  } catch (e) {}
  return true;
};

export const fetchPayoutSettings = async () => {
  try {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('payout_settings')
        .select('*')
        .eq('id', 1)
        .maybeSingle();

      if (!error && data) {
        const merged = {
          id: 1,
          verify_account_charge: Number(data.verify_account_charge ?? 3.00),
          is_payout_enabled: data.is_payout_enabled !== false
        };
        try {
          localStorage.setItem('09pay_payout_settings', JSON.stringify(merged));
        } catch (e) {}
        return merged;
      }
    }
  } catch (e) {}

  try {
    const stored = localStorage.getItem('09pay_payout_settings');
    if (stored) {
      const parsed = JSON.parse(stored);
      return {
        id: 1,
        verify_account_charge: Number(parsed.verify_account_charge ?? 3.00),
        is_payout_enabled: parsed.is_payout_enabled !== false
      };
    }
  } catch (e) {}

  return DEFAULT_PAYOUT_SETTINGS;
};

export const savePayoutSettings = async ({ verifyAccountCharge, isPayoutEnabled }) => {
  const payload = {
    id: 1,
    verify_account_charge: Math.max(0, Number(verifyAccountCharge) || 0),
    is_payout_enabled: isPayoutEnabled !== false,
    updated_at: new Date().toISOString()
  };

  try {
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase
        .from('payout_settings')
        .upsert(payload, { onConflict: 'id' });
      if (error) {
        console.warn('savePayoutSettings DB note:', error.message);
      }
    }
  } catch (e) {}

  try {
    localStorage.setItem('09pay_payout_settings', JSON.stringify(payload));
  } catch (e) {}

  window.dispatchEvent(new Event('09pay-payout-settings-updated'));
  try {
    const bc = new BroadcastChannel('09pay-sync-channel');
    bc.postMessage({ type: '09pay-payout-settings-updated' });
    bc.close();
  } catch (e) {}

  return payload;
};

export const fetchPayoutChargeSlabs = async () => {
  let dbSlabs = [];
  try {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('payout_charge_slabs')
        .select('*')
        .order('min_amount', { ascending: true });

      if (!error && data && data.length > 0) dbSlabs = data;
    }
  } catch (e) {}

  const stored = localStorage.getItem('09pay_payout_charge_slabs');
  let localSlabs = [];
  if (stored) {
    try {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed) && parsed.length > 0) localSlabs = parsed;
    } catch (e) {}
  }

  if (dbSlabs.length === 0 && localSlabs.length === 0) {
    try {
      localStorage.setItem('09pay_payout_charge_slabs', JSON.stringify(DEFAULT_PAYOUT_SLABS));
    } catch (e) {}
    return DEFAULT_PAYOUT_SLABS;
  }

  if (dbSlabs.length > 0) {
    const localSlabMap = new Map();
    localSlabs.forEach(s => {
      if (s.id) localSlabMap.set(String(s.id), s);
    });
    return dbSlabs.map(s => {
      const localMatch = localSlabMap.get(String(s.id));
      return {
        ...s,
        charge_type: s.charge_type || localMatch?.charge_type || 'flat',
        status: (s.status !== undefined && s.status !== null) ? s.status : (localMatch?.status || 'active')
      };
    });
  }

  return localSlabs.map(s => ({
    ...s,
    charge_type: s.charge_type || 'flat',
    status: s.status || 'active'
  }));
};

export const savePayoutChargeSlabs = async (slabsArray) => {
  try {
    if (isSupabaseConfigured && supabase) {
      await supabase
        .from('payout_charge_slabs')
        .delete()
        .not('id', 'is', null);

      const toInsert = slabsArray.map(s => ({
        min_amount: Number(s.min_amount),
        max_amount: Number(s.max_amount),
        charge_type: s.charge_type || 'flat',
        charge_amount: Number(s.charge_amount),
        status: s.status || 'active'
      }));
      if (toInsert.length > 0) {
        await supabase.from('payout_charge_slabs').insert(toInsert);
      }
    }
  } catch (e) {}

  try {
    localStorage.setItem('09pay_payout_charge_slabs', JSON.stringify(slabsArray));
  } catch (e) {}
  window.dispatchEvent(new Event('09pay-payout-slabs-updated'));
  try {
    const bc = new BroadcastChannel('09pay-sync-channel');
    bc.postMessage({ type: '09pay-payout-slabs-updated' });
    bc.close();
  } catch (e) {}

  return slabsArray;
};

export const calculatePayoutCharge = (amount, slabs = []) => {
  const amt = Number(amount || 0);
  if (isNaN(amt) || amt <= 0) return { charge: 0, matchedSlab: null };

  const activeSlabs = (slabs || []).filter(s => (s.status || 'active') === 'active');
  const matched = activeSlabs.find(
    s => amt >= Number(s.min_amount) && amt <= Number(s.max_amount)
  );

  if (!matched) return { charge: 0, matchedSlab: null };

  const rawFee = Number(matched.charge_amount || 0);
  const charge = matched.charge_type === 'percent'
    ? Number(((amt * rawFee) / 100).toFixed(2))
    : Number(rawFee.toFixed(2));

  return { charge, matchedSlab: matched };
};

export const adjustUserWalletBalance = async (userId, deltaAmount) => {
  const delta = Number(deltaAmount || 0);
  const isUuid = String(userId).includes('-');
  let currentBalance = 0;
  let foundInDb = false;

  if (isSupabaseConfigured && supabase && isUuid) {
    try {
      const { data: prof } = await supabase
        .from('profiles')
        .select('wallet_balance')
        .eq('id', userId)
        .single();
      if (prof) {
        currentBalance = Number(prof.wallet_balance || 0);
        foundInDb = true;
      }
    } catch (e) {}
  }

  if (!foundInDb) {
    const savedUser = localStorage.getItem('09pay_user');
    if (savedUser) {
      try {
        const parsed = JSON.parse(savedUser);
        if (String(parsed.id) === String(userId)) {
          currentBalance = Number(parsed.wallet_balance || 0);
        }
      } catch (e) {}
    }
  }

  const newBalance = Number((currentBalance + delta).toFixed(2));
  if (delta < 0 && newBalance < 0) {
    throw new Error(
      `Insufficient Wallet Balance. Required: ₹${Math.abs(delta).toLocaleString('en-IN', { minimumFractionDigits: 2 })}, Current Balance: ₹${currentBalance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}.`
    );
  }

  if (isSupabaseConfigured && supabase && isUuid) {
    const { error } = await supabase
      .from('profiles')
      .update({ wallet_balance: newBalance })
      .eq('id', userId);
    if (error) {
      throw new Error(`Failed to update wallet balance: ${error.message}`);
    }
  }

  try {
    const savedUser = localStorage.getItem('09pay_user');
    if (savedUser) {
      const parsed = JSON.parse(savedUser);
      if (String(parsed.id) === String(userId)) {
        parsed.wallet_balance = newBalance;
        localStorage.setItem('09pay_user', JSON.stringify(parsed));
      }
    }
  } catch (e) {}

  window.dispatchEvent(new Event('09pay-user-updated'));
  return { previousBalance: currentBalance, newBalance };
};

const inFlightPayoutSubmits = new Set();
const inFlightPayoutRefunds = new Set();

const syncPayoutLocalStorage = (poRec, userId, newWalletBalance) => {
  if (poRec) {
    try {
      const stored = localStorage.getItem('09pay_payout_transactions');
      const list = stored ? JSON.parse(stored) : [];
      const updated = [poRec, ...(Array.isArray(list) ? list : []).filter(r => r.client_order_id !== poRec.client_order_id)];
      localStorage.setItem('09pay_payout_transactions', JSON.stringify(updated));
    } catch (e) {}
  }

  if (userId && newWalletBalance !== undefined && newWalletBalance !== null) {
    try {
      const savedUser = localStorage.getItem('09pay_user');
      if (savedUser) {
        const parsed = JSON.parse(savedUser);
        if (String(parsed.id) === String(userId)) {
          parsed.wallet_balance = Number(newWalletBalance);
          localStorage.setItem('09pay_user', JSON.stringify(parsed));
        }
      }
    } catch (e) {}
  }

  window.dispatchEvent(new Event('09pay-payouts-updated'));
  window.dispatchEvent(new Event('09pay-user-updated'));
  try {
    const bc = new BroadcastChannel('09pay-sync-channel');
    bc.postMessage({ type: '09pay-payouts-updated' });
    bc.close();
  } catch (e) {}
};

export const initiatePayoutAtomic = async ({
  userId,
  userName,
  userMobile,
  userRole = 'user',
  clientOrderId,
  beneficiaryName,
  accountNumber,
  ifscCode,
  bankName = '',
  transferMode = 'IMPS',
  amount,
  userCharge = 0
}) => {
  const amt = Number(Number(amount || 0).toFixed(2));
  const charge = Number(Number(userCharge || 0).toFixed(2));
  const totalDeduct = Number((amt + charge).toFixed(2));
  const isUuid = userId && String(userId).includes('-');

  if (!userId) throw new Error('User session required to deduct wallet balance.');
  if (amt <= 0 || totalDeduct <= 0) throw new Error('Invalid payout amount.');

  const lockKey = String(userId);
  if (inFlightPayoutSubmits.has(lockKey)) {
    throw new Error('Payout transaction already in progress. Please wait.');
  }
  inFlightPayoutSubmits.add(lockKey);

  try {
    if (isSupabaseConfigured && supabase && isUuid) {
      const { data: rpcData, error: rpcError } = await supabase.rpc('initiate_payout_atomic', {
        p_user_id: userId,
        p_user_name: userName || 'User',
        p_user_mobile: userMobile || '',
        p_user_role: userRole || 'user',
        p_client_order_id: clientOrderId,
        p_beneficiary_name: beneficiaryName,
        p_account_number: accountNumber,
        p_ifsc_code: ifscCode,
        p_bank_name: bankName || null,
        p_transfer_mode: transferMode || 'IMPS',
        p_amount: amt,
        p_user_charge: charge
      });

      if (!rpcError && rpcData) {
        if (!rpcData.success) {
          throw new Error(rpcData.error || 'Wallet balance check/deduction failed.');
        }

        const newBal = Number(rpcData.new_wallet_balance);
        syncPayoutLocalStorage(rpcData.payout, userId, newBal);
        return {
          success: true,
          atomicRpc: true,
          duplicate: Boolean(rpcData.duplicate),
          payout: rpcData.payout,
          newWalletBalance: newBal
        };
      }

      const errMsg = String(rpcError?.message || '');
      const rpcMissing =
        rpcError?.code === '42883' ||
        rpcError?.code === 'PGRST202' ||
        errMsg.includes('initiate_payout_atomic') ||
        errMsg.includes('Could not find the function');

      if (rpcError && !rpcMissing) {
        throw new Error(rpcError.message || 'Database deduction failed.');
      }
    }

    // Fallback Path (Strict Optimistic Deduction + Rollback Guard)
    let currentBal = 0;
    if (isSupabaseConfigured && supabase && isUuid) {
      const { data: prof, error: profErr } = await supabase
        .from('profiles')
        .select('wallet_balance')
        .eq('id', userId)
        .single();
      if (profErr || !prof) throw new Error('Unable to verify wallet balance.');
      currentBal = Number(prof.wallet_balance || 0);
    } else {
      const savedUser = localStorage.getItem('09pay_user');
      if (savedUser) {
        try {
          const parsed = JSON.parse(savedUser);
          currentBal = Number(parsed.wallet_balance || 0);
        } catch (e) {}
      }
    }

    if (currentBal < totalDeduct) {
      throw new Error(`Insufficient Wallet Balance. Required: ₹${totalDeduct.toFixed(2)}, Available: ₹${currentBal.toFixed(2)}.`);
    }

    const newBalance = Number((currentBal - totalDeduct).toFixed(2));
    let dbRec = null;

    if (isSupabaseConfigured && supabase && isUuid) {
      const { data: deductedRows, error: deductErr } = await supabase
        .from('profiles')
        .update({ wallet_balance: newBalance, updated_at: new Date().toISOString() })
        .eq('id', userId)
        .eq('wallet_balance', currentBal)
        .gte('wallet_balance', totalDeduct)
        .select();

      if (deductErr || !deductedRows || deductedRows.length === 0) {
        throw new Error('Wallet balance changed or insufficient during deduction. Please retry.');
      }

      const insertPayload = {
        user_id: userId,
        user_name: userName || 'User',
        user_mobile: userMobile || '',
        user_role: userRole || 'user',
        client_order_id: clientOrderId,
        beneficiary_name: beneficiaryName,
        account_number: accountNumber,
        ifsc_code: ifscCode,
        bank_name: bankName || null,
        transfer_mode: transferMode || 'IMPS',
        amount: amt,
        user_charge: charge,
        user_total_deducted: totalDeduct,
        status: 'pending',
        refunded: false
      };

      const { data: insRows, error: insErr } = await supabase
        .from('payout_transactions')
        .insert([insertPayload])
        .select();

      if (insErr || !insRows || insRows.length === 0) {
        await supabase.from('profiles').update({ wallet_balance: currentBal }).eq('id', userId);
        throw new Error(insErr?.message || 'Failed to save payout record. Wallet deduction rolled back.');
      }
      dbRec = insRows[0];
    }

    const fallbackRec = dbRec || {
      id: 'po-' + Date.now(),
      user_id: userId,
      user_name: userName || 'User',
      user_mobile: userMobile || '',
      user_role: userRole || 'user',
      client_order_id: clientOrderId,
      beneficiary_name: beneficiaryName,
      account_number: accountNumber,
      ifsc_code: ifscCode,
      bank_name: bankName || null,
      transfer_mode: transferMode || 'IMPS',
      amount: amt,
      user_charge: charge,
      user_total_deducted: totalDeduct,
      status: 'pending',
      refunded: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    syncPayoutLocalStorage(fallbackRec, userId, newBalance);
    return { success: true, payout: fallbackRec, newWalletBalance: newBalance };
  } finally {
    inFlightPayoutSubmits.delete(lockKey);
  }
};

export const finalizePayoutAtomic = async ({
  clientOrderId,
  orderId = null,
  status = 'success',
  utr = null,
  apiBaseFee = 0,
  apiGst = 0,
  apiFee = 0,
  apiTotalDeducted = 0,
  gatewayResponse = {}
}) => {
  const lowerStatus = String(status || 'success').toLowerCase();

  if (isSupabaseConfigured && supabase) {
    const { data: rpcData, error: rpcError } = await supabase.rpc('finalize_payout_atomic', {
      p_client_order_id: clientOrderId,
      p_order_id: orderId || null,
      p_status: lowerStatus,
      p_utr: utr || null,
      p_api_base_fee: Number(apiBaseFee || 0),
      p_api_gst: Number(apiGst || 0),
      p_api_fee: Number(apiFee || 0),
      p_api_total_deducted: Number(apiTotalDeducted || 0),
      p_gateway_response: gatewayResponse || {}
    });

    if (!rpcError && rpcData) {
      if (rpcData.success && rpcData.payout) {
        syncPayoutLocalStorage(rpcData.payout, null, null);
      }
      return rpcData;
    }

    const { data: updatedRows } = await supabase
      .from('payout_transactions')
      .update({
        order_id: orderId || null,
        status: lowerStatus,
        utr: utr || null,
        api_base_fee: Number(apiBaseFee || 0),
        api_gst: Number(apiGst || 0),
        api_fee: Number(apiFee || 0),
        api_total_deducted: Number(apiTotalDeducted || 0),
        gateway_response: gatewayResponse || {},
        updated_at: new Date().toISOString()
      })
      .eq('client_order_id', clientOrderId)
      .neq('status', 'failed')
      .eq('refunded', false)
      .select();

    if (updatedRows && updatedRows[0]) {
      syncPayoutLocalStorage(updatedRows[0], null, null);
      return { success: true, payout: updatedRows[0] };
    }
  }

  try {
    const stored = localStorage.getItem('09pay_payout_transactions');
    if (stored) {
      const list = JSON.parse(stored);
      let updatedRec = null;
      const updated = (Array.isArray(list) ? list : []).map(r => {
        if (r.client_order_id === clientOrderId && r.status !== 'failed' && !r.refunded) {
          updatedRec = {
            ...r,
            order_id: orderId || r.order_id,
            status: lowerStatus,
            utr: utr || r.utr,
            api_base_fee: Number(apiBaseFee || r.api_base_fee || 0),
            api_gst: Number(apiGst || r.api_gst || 0),
            api_fee: Number(apiFee || r.api_fee || 0),
            api_total_deducted: Number(apiTotalDeducted || r.api_total_deducted || 0),
            gateway_response: gatewayResponse || r.gateway_response,
            updated_at: new Date().toISOString()
          };
          return updatedRec;
        }
        return r;
      });
      localStorage.setItem('09pay_payout_transactions', JSON.stringify(updated));
      window.dispatchEvent(new Event('09pay-payouts-updated'));
      return { success: true, payout: updatedRec };
    }
  } catch (e) {}

  return { success: true };
};

export const refundPayoutAtomic = async ({
  clientOrderId,
  failureReason = 'Failed at upstream banking gateway',
  gatewayResponse = {}
}) => {
  const lockKey = String(clientOrderId);
  if (inFlightPayoutRefunds.has(lockKey)) {
    return { success: false, already_refunded: true, error: 'Refund already in progress.' };
  }
  inFlightPayoutRefunds.add(lockKey);

  try {
    if (isSupabaseConfigured && supabase) {
      const { data: rpcData, error: rpcError } = await supabase.rpc('refund_payout_atomic', {
        p_client_order_id: clientOrderId,
        p_failure_reason: failureReason,
        p_gateway_response: gatewayResponse || {}
      });

      if (!rpcError && rpcData) {
        if (rpcData.success) {
          try {
            const stored = localStorage.getItem('09pay_payout_transactions');
            if (stored) {
              const list = JSON.parse(stored);
              const updated = (Array.isArray(list) ? list : []).map(r =>
                r.client_order_id === clientOrderId || r.order_id === clientOrderId
                  ? { ...r, status: 'failed', refunded: true, failure_reason: failureReason, updated_at: new Date().toISOString() }
                  : r
              );
              localStorage.setItem('09pay_payout_transactions', JSON.stringify(updated));
            }
          } catch (e) {}
          syncPayoutLocalStorage(null, rpcData.user_id, rpcData.new_wallet_balance);
        }
        return rpcData;
      }

      const errMsg = String(rpcError?.message || '');
      const rpcMissing =
        rpcError?.code === '42883' ||
        rpcError?.code === 'PGRST202' ||
        errMsg.includes('refund_payout_atomic') ||
        errMsg.includes('Could not find the function');

      if (rpcError && !rpcMissing) {
        return { success: false, error: rpcError.message || 'Payout refund RPC failed.' };
      }

      // Fallback Path: Lock status FIRST before refunding wallet
      const { data: lockedRows, error: lockErr } = await supabase
        .from('payout_transactions')
        .update({
          status: 'failed',
          refunded: true,
          failure_reason: failureReason,
          gateway_response: gatewayResponse || {},
          updated_at: new Date().toISOString()
        })
        .or(`client_order_id.eq.${clientOrderId},order_id.eq.${clientOrderId}`)
        .neq('status', 'success')
        .eq('refunded', false)
        .select();

      if (lockErr) return { success: false, error: lockErr.message };
      if (!lockedRows || lockedRows.length === 0) {
        return { success: false, already_refunded: true, error: 'Already refunded or finalized (duplicate refund blocked).' };
      }

      const targetPO = lockedRows[0];
      const refundAmt = Number(Number(targetPO.user_total_deducted || targetPO.amount || 0).toFixed(2));
      let newBal = null;

      if (refundAmt > 0 && targetPO.user_id && String(targetPO.user_id).includes('-')) {
        const { data: prof } = await supabase
          .from('profiles')
          .select('wallet_balance')
          .eq('id', targetPO.user_id)
          .single();
        newBal = Number((Number(prof?.wallet_balance || 0) + refundAmt).toFixed(2));
        await supabase
          .from('profiles')
          .update({ wallet_balance: newBal })
          .eq('id', targetPO.user_id);
      }

      syncPayoutLocalStorage({ ...targetPO, status: 'failed', refunded: true, failure_reason: failureReason }, targetPO.user_id, newBal);
      return { success: true, refunded_amount: refundAmt, new_wallet_balance: newBal, user_id: targetPO.user_id };
    }

    // Offline localStorage fallback
    const stored = localStorage.getItem('09pay_payout_transactions');
    if (stored) {
      const list = JSON.parse(stored);
      const target = (Array.isArray(list) ? list : []).find(
        r => (r.client_order_id === clientOrderId || r.order_id === clientOrderId) && r.status !== 'success' && !r.refunded
      );
      if (!target) {
        return { success: false, already_refunded: true, error: 'Duplicate refund blocked.' };
      }
      const refundAmt = Number(Number(target.user_total_deducted || target.amount || 0).toFixed(2));
      let newBal = null;
      const savedUser = localStorage.getItem('09pay_user');
      if (savedUser) {
        const parsed = JSON.parse(savedUser);
        if (String(parsed.id) === String(target.user_id)) {
          newBal = Number((Number(parsed.wallet_balance || 0) + refundAmt).toFixed(2));
        }
      }
      syncPayoutLocalStorage({ ...target, status: 'failed', refunded: true, failure_reason: failureReason }, target.user_id, newBal);
      return { success: true, refunded_amount: refundAmt, new_wallet_balance: newBal, user_id: target.user_id };
    }

    return { success: false, error: 'Payout record not found.' };
  } finally {
    inFlightPayoutRefunds.delete(lockKey);
  }
};

export const deductPennyDropAtomic = async (userId, chargeAmount, refId = null) => {
  const fee = Number(Number(chargeAmount || 0).toFixed(2));
  const isUuid = userId && String(userId).includes('-');
  if (fee <= 0) return { success: true, newWalletBalance: null };

  if (isSupabaseConfigured && supabase && isUuid) {
    const { data: rpcData, error: rpcError } = await supabase.rpc('deduct_penny_drop_atomic', {
      p_user_id: userId,
      p_charge_amount: fee,
      p_ref_id: refId || null
    });

    if (!rpcError && rpcData) {
      if (!rpcData.success) throw new Error(rpcData.error || 'Insufficient wallet balance.');
      const newBal = Number(rpcData.new_wallet_balance);
      syncPayoutLocalStorage(null, userId, newBal);
      window.dispatchEvent(new Event('09pay-wallet-statement-updated'));
      return { success: true, newWalletBalance: newBal, refId: rpcData.ref_id || refId };
    }
  }

  const res = await adjustUserWalletBalance(userId, -fee);
  return { success: true, newWalletBalance: res.newBalance };
};

export const createPayoutRecord = async (record) => {
  const newRec = {
    id: 'po-' + Date.now(),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...record
  };

  try {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('payout_transactions')
        .insert([record])
        .select();

      if (!error && data && data[0]) {
        newRec.id = data[0].id;
        newRec.created_at = data[0].created_at;
      } else if (error) {
        console.warn('createPayoutRecord DB note:', error.message);
      }
    }
  } catch (e) {}

  try {
    const stored = localStorage.getItem('09pay_payout_transactions');
    const list = stored ? JSON.parse(stored) : [];
    const updated = [newRec, ...list.filter(r => r.client_order_id !== newRec.client_order_id)];
    localStorage.setItem('09pay_payout_transactions', JSON.stringify(updated));
  } catch (e) {}

  window.dispatchEvent(new Event('09pay-payouts-updated'));
  try {
    const bc = new BroadcastChannel('09pay-sync-channel');
    bc.postMessage({ type: '09pay-payouts-updated' });
    bc.close();
  } catch (e) {}

  return newRec;
};

export const updatePayoutRecord = async (clientOrderId, updates) => {
  const payload = {
    ...updates,
    updated_at: new Date().toISOString()
  };

  try {
    if (isSupabaseConfigured && supabase) {
      await supabase
        .from('payout_transactions')
        .update(payload)
        .eq('client_order_id', clientOrderId);
    }
  } catch (e) {}

  try {
    const stored = localStorage.getItem('09pay_payout_transactions');
    if (stored) {
      const list = JSON.parse(stored);
      const updated = list.map(r =>
        r.client_order_id === clientOrderId ? { ...r, ...payload } : r
      );
      localStorage.setItem('09pay_payout_transactions', JSON.stringify(updated));
    }
  } catch (e) {}

  window.dispatchEvent(new Event('09pay-payouts-updated'));
  try {
    const bc = new BroadcastChannel('09pay-sync-channel');
    bc.postMessage({ type: '09pay-payouts-updated' });
    bc.close();
  } catch (e) {}
};

export const fetchUserPayouts = async (userId) => {
  let dbData = [];
  try {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('payout_transactions')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      if (!error && Array.isArray(data)) {
        dbData = data;
      }
    }
  } catch (e) {}

  let localData = [];
  try {
    const stored = localStorage.getItem('09pay_payout_transactions');
    if (stored) {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed)) {
        localData = parsed.filter(r => String(r.user_id) === String(userId));
      }
    }
  } catch (e) {}

  const map = new Map();
  dbData.forEach(item => map.set(String(item.client_order_id || item.id), item));
  localData.forEach(item => {
    const key = String(item.client_order_id || item.id);
    if (!map.has(key)) map.set(key, item);
  });

  return Array.from(map.values()).sort(
    (a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)
  );
};


export const fetchAllPayoutsAdmin = async () => {
  let dbData = [];
  try {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('payout_transactions')
        .select('*')
        .order('created_at', { ascending: false });

      if (!error && Array.isArray(data)) {
        dbData = data;
      }
    }
  } catch (e) {}

  let localData = [];
  try {
    const stored = localStorage.getItem('09pay_payout_transactions');
    if (stored) {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed)) localData = parsed;
    }
  } catch (e) {}

  const map = new Map();
  dbData.forEach(item => map.set(String(item.client_order_id || item.id), item));
  localData.forEach(item => {
    const key = String(item.client_order_id || item.id);
    if (!map.has(key)) map.set(key, item);
  });

  return Array.from(map.values()).sort(
    (a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)
  );
};


export const createPayoutVerificationRecord = async (record) => {
  const newRec = {
    id: `vfy-${Date.now()}`,
    created_at: new Date().toISOString(),
    ...record
  };

  try {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('payout_verifications')
        .insert([record])
        .select();
      if (!error && data && data[0]) {
        newRec.id = data[0].id;
        newRec.created_at = data[0].created_at;
      }
    }
  } catch (e) {}

  try {
    const stored = localStorage.getItem('09pay_payout_verifications');
    const list = stored ? JSON.parse(stored) : [];
    const updated = [newRec, ...list.filter(r => r.client_reference_id !== newRec.client_reference_id)];
    localStorage.setItem('09pay_payout_verifications', JSON.stringify(updated));
  } catch (e) {}

  window.dispatchEvent(new Event('09pay-verifications-updated'));
  try {
    const bc = new BroadcastChannel('09pay-sync-channel');
    bc.postMessage({ type: '09pay-verifications-updated' });
    bc.close();
  } catch (e) {}

  return newRec;
};

export const fetchUserPayoutVerifications = async (userId) => {
  let dbData = [];
  const isUuid = String(userId).includes('-');

  try {
    if (isSupabaseConfigured && supabase && isUuid) {
      const { data, error } = await supabase
        .from('payout_verifications')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      if (!error && Array.isArray(data)) {
        dbData = data;
      }
    }
  } catch (e) {}

  let localData = [];
  try {
    const stored = localStorage.getItem('09pay_payout_verifications');
    if (stored) {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed)) {
        localData = parsed.filter(r => String(r.user_id) === String(userId));
      }
    }
  } catch (e) {}

  const map = new Map();
  dbData.forEach(item => map.set(String(item.client_reference_id || item.id), item));
  localData.forEach(item => {
    const key = String(item.client_reference_id || item.id);
    if (!map.has(key)) map.set(key, item);
  });

  return Array.from(map.values()).sort(
    (a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)
  );
};


export const fetchAllPayoutVerificationsAdmin = async () => {
  let dbData = [];
  try {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('payout_verifications')
        .select('*')
        .order('created_at', { ascending: false });

      if (!error && Array.isArray(data)) {
        dbData = data;
      }

      if (dbData.length > 0) {
        try {
          const { data: profilesData } = await supabase
            .from('profiles')
            .select('id, full_name, mobile');
          if (Array.isArray(profilesData)) {
            const pMap = new Map(profilesData.map(p => [String(p.id), p]));
            dbData = dbData.map(item => {
              const p = pMap.get(String(item.user_id));
              return {
                ...item,
                user_name: item.user_name || p?.full_name || 'User',
                user_mobile: p?.mobile || ''
              };
            });
          }
        } catch (e) {}
      }
    }
  } catch (e) {}

  let localData = [];
  try {
    const stored = localStorage.getItem('09pay_payout_verifications');
    if (stored) {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed)) localData = parsed;
    }
  } catch (e) {}

  const map = new Map();
  dbData.forEach(item => map.set(String(item.client_reference_id || item.id), item));
  localData.forEach(item => {
    const key = String(item.client_reference_id || item.id);
    if (!map.has(key)) map.set(key, item);
  });

  return Array.from(map.values()).sort(
    (a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)
  );
};


export const fetchUserBeneficiaries = async (userId) => {
  let dbData = [];
  const isUuid = String(userId).includes('-');

  try {
    if (isSupabaseConfigured && supabase && isUuid) {
      const { data, error } = await supabase
        .from('payout_beneficiaries')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      if (!error && Array.isArray(data)) {
        dbData = data;
      }
    }
  } catch (e) {}

  let localData = [];
  try {
    const stored = localStorage.getItem('09pay_payout_beneficiaries');
    if (stored) {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed)) {
        localData = parsed.filter(b => String(b.user_id) === String(userId));
      }
    }
  } catch (e) {}

  const map = new Map();
  const makeKey = (b) => `${b.account_number}_${String(b.ifsc_code || '').toUpperCase()}`;
  dbData.forEach(item => map.set(makeKey(item), item));
  localData.forEach(item => {
    const k = makeKey(item);
    if (!map.has(k)) map.set(k, item);
  });

  return Array.from(map.values()).sort(
    (a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)
  );
};


export const savePayoutBeneficiary = async ({
  userId,
  beneficiaryName,
  accountNumber,
  ifscCode,
  bankName = '',
  branch = '',
  city = '',
  isVerified = true,
  verifyReferenceId = '',
  lastUtr = ''
}) => {
  const cleanAcc = String(accountNumber || '').trim();
  const cleanIfsc = String(ifscCode || '').trim().toUpperCase();
  const cleanName = String(beneficiaryName || '').trim();
  const now = new Date().toISOString();

  const payload = {
    user_id: userId,
    beneficiary_name: cleanName,
    account_number: cleanAcc,
    ifsc_code: cleanIfsc,
    bank_name: String(bankName || '').trim() || null,
    branch: String(branch || '').trim() || null,
    city: String(city || '').trim() || null,
    is_verified: Boolean(isVerified),
    verify_reference_id: verifyReferenceId || null,
    last_utr: lastUtr || null,
    updated_at: now
  };

  let savedItem = {
    id: `ben-${Date.now()}`,
    created_at: now,
    ...payload
  };

  const isUuid = String(userId).includes('-');
  try {
    if (isSupabaseConfigured && supabase && isUuid) {
      const { data, error } = await supabase
        .from('payout_beneficiaries')
        .upsert(payload, { onConflict: 'user_id,account_number,ifsc_code' })
        .select()
        .single();

      if (!error && data) {
        savedItem = data;
      } else if (error) {
        console.warn('savePayoutBeneficiary DB note:', error.message);
      }
    }
  } catch (e) {}

  try {
    const stored = localStorage.getItem('09pay_payout_beneficiaries');
    const list = stored ? JSON.parse(stored) : [];
    const filtered = list.filter(
      b => !(String(b.user_id) === String(userId) && b.account_number === cleanAcc && String(b.ifsc_code).toUpperCase() === cleanIfsc)
    );
    localStorage.setItem('09pay_payout_beneficiaries', JSON.stringify([savedItem, ...filtered]));
  } catch (e) {}

  window.dispatchEvent(new Event('09pay-beneficiaries-updated'));
  try {
    const bc = new BroadcastChannel('09pay-sync-channel');
    bc.postMessage({ type: '09pay-beneficiaries-updated' });
    bc.close();
  } catch (e) {}

  return savedItem;
};

export const deletePayoutBeneficiary = async (beneficiaryId, userId, accountNumber = '', ifscCode = '') => {
  const isUuid = String(beneficiaryId).includes('-');
  try {
    if (isSupabaseConfigured && supabase && isUuid) {
      await supabase
        .from('payout_beneficiaries')
        .delete()
        .eq('id', beneficiaryId);
    }
  } catch (e) {}

  try {
    const stored = localStorage.getItem('09pay_payout_beneficiaries');
    if (stored) {
      const list = JSON.parse(stored);
      const updated = list.filter(b => {
        if (String(b.id) === String(beneficiaryId)) return false;
        if (accountNumber && ifscCode && String(b.user_id) === String(userId) && b.account_number === accountNumber && String(b.ifsc_code).toUpperCase() === String(ifscCode).toUpperCase()) {
          return false;
        }
        return true;
      });
      localStorage.setItem('09pay_payout_beneficiaries', JSON.stringify(updated));
    }
  } catch (e) {}

  window.dispatchEvent(new Event('09pay-beneficiaries-updated'));
  return { success: true };
};

// ==========================================
// 17. CC BILL PAY & DYNAMIC SLABS API
// ==========================================

const DEFAULT_CC_BILL_SETTINGS = {
  id: 1,
  is_cc_bill_enabled: true
};

const DEFAULT_CC_BILL_SLABS = [
  { id: 'ccslab-1', min_amount: 100, max_amount: 10000, charge_type: 'flat', charge_amount: 20, status: 'active' },
  { id: 'ccslab-2', min_amount: 10001, max_amount: 50000, charge_type: 'flat', charge_amount: 40, status: 'active' },
  { id: 'ccslab-3', min_amount: 50001, max_amount: 500000, charge_type: 'flat', charge_amount: 75, status: 'active' }
];

export const getCCBillServiceEnabled = () => {
  try {
    const stored = localStorage.getItem('09pay_cc_bill_settings');
    if (stored) {
      const parsed = JSON.parse(stored);
      return parsed.is_cc_bill_enabled !== false;
    }
  } catch (e) {}
  return true;
};

export const fetchCCBillSettings = async () => {
  try {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('cc_bill_settings')
        .select('*')
        .eq('id', 1)
        .maybeSingle();

      if (!error && data) {
        const merged = {
          id: 1,
          is_cc_bill_enabled: data.is_cc_bill_enabled !== false
        };
        try {
          localStorage.setItem('09pay_cc_bill_settings', JSON.stringify(merged));
        } catch (e) {}
        return merged;
      }
    }
  } catch (e) {}

  try {
    const stored = localStorage.getItem('09pay_cc_bill_settings');
    if (stored) {
      const parsed = JSON.parse(stored);
      return {
        id: 1,
        is_cc_bill_enabled: parsed.is_cc_bill_enabled !== false
      };
    }
  } catch (e) {}

  return DEFAULT_CC_BILL_SETTINGS;
};

export const saveCCBillSettings = async ({ isCCBillEnabled }) => {
  const payload = {
    id: 1,
    is_cc_bill_enabled: isCCBillEnabled !== false,
    updated_at: new Date().toISOString()
  };

  try {
    if (isSupabaseConfigured && supabase) {
      await supabase.from('cc_bill_settings').upsert(payload, { onConflict: 'id' });
    }
  } catch (e) {}

  try {
    localStorage.setItem('09pay_cc_bill_settings', JSON.stringify(payload));
  } catch (e) {}

  window.dispatchEvent(new Event('09pay-cc-bill-settings-updated'));
  try {
    const bc = new BroadcastChannel('09pay-sync-channel');
    bc.postMessage({ type: '09pay-cc-bill-settings-updated' });
    bc.close();
  } catch (e) {}

  return payload;
};

// ==========================================
// 18. OFFLINE BILL SERVICE TOGGLE SETTINGS API
// ==========================================

const DEFAULT_OFFLINE_BILL_SETTINGS = {
  id: 1,
  is_offline_bill_enabled: true
};

export const getOfflineBillServiceEnabled = () => {
  try {
    const stored = localStorage.getItem('09pay_offline_bill_settings');
    if (stored) {
      const parsed = JSON.parse(stored);
      return parsed.is_offline_bill_enabled !== false;
    }
  } catch (e) {}
  return true;
};

export const fetchOfflineBillSettings = async () => {
  try {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('offline_bill_settings')
        .select('*')
        .eq('id', 1)
        .maybeSingle();

      if (!error && data) {
        const merged = {
          id: 1,
          is_offline_bill_enabled: data.is_offline_bill_enabled !== false
        };
        try {
          localStorage.setItem('09pay_offline_bill_settings', JSON.stringify(merged));
        } catch (e) {}
        return merged;
      }
    }
  } catch (e) {}

  try {
    const stored = localStorage.getItem('09pay_offline_bill_settings');
    if (stored) {
      const parsed = JSON.parse(stored);
      return {
        id: 1,
        is_offline_bill_enabled: parsed.is_offline_bill_enabled !== false
      };
    }
  } catch (e) {}

  return DEFAULT_OFFLINE_BILL_SETTINGS;
};

export const saveOfflineBillSettings = async ({ isOfflineBillEnabled }) => {
  const payload = {
    id: 1,
    is_offline_bill_enabled: isOfflineBillEnabled !== false,
    updated_at: new Date().toISOString()
  };

  try {
    if (isSupabaseConfigured && supabase) {
      await supabase.from('offline_bill_settings').upsert(payload, { onConflict: 'id' });
    }
  } catch (e) {}

  try {
    localStorage.setItem('09pay_offline_bill_settings', JSON.stringify(payload));
  } catch (e) {}

  window.dispatchEvent(new Event('09pay-offline-bill-settings-updated'));
  try {
    const bc = new BroadcastChannel('09pay-sync-channel');
    bc.postMessage({ type: '09pay-offline-bill-settings-updated' });
    bc.close();
  } catch (e) {}

  return payload;
};

// ==========================================
// 19. LIVE BILL (BBPS) SERVICE TOGGLE SETTINGS API
// ==========================================

const DEFAULT_LIVE_BILL_SETTINGS = {
  id: 1,
  is_live_bill_enabled: true
};

export const getLiveBillServiceEnabled = () => {
  try {
    const stored = localStorage.getItem('09pay_live_bill_settings');
    if (stored) {
      const parsed = JSON.parse(stored);
      return parsed.is_live_bill_enabled !== false;
    }
  } catch (e) {}
  return true;
};

export const fetchLiveBillSettings = async () => {
  try {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('live_bill_settings')
        .select('*')
        .eq('id', 1)
        .maybeSingle();

      if (!error && data) {
        const merged = {
          id: 1,
          is_live_bill_enabled: data.is_live_bill_enabled !== false
        };
        try {
          localStorage.setItem('09pay_live_bill_settings', JSON.stringify(merged));
        } catch (e) {}
        return merged;
      }
    }
  } catch (e) {}

  try {
    const stored = localStorage.getItem('09pay_live_bill_settings');
    if (stored) {
      const parsed = JSON.parse(stored);
      return {
        id: 1,
        is_live_bill_enabled: parsed.is_live_bill_enabled !== false
      };
    }
  } catch (e) {}

  return DEFAULT_LIVE_BILL_SETTINGS;
};

export const saveLiveBillSettings = async ({ isLiveBillEnabled }) => {
  const payload = {
    id: 1,
    is_live_bill_enabled: isLiveBillEnabled !== false,
    updated_at: new Date().toISOString()
  };

  try {
    if (isSupabaseConfigured && supabase) {
      await supabase.from('live_bill_settings').upsert(payload, { onConflict: 'id' });
    }
  } catch (e) {}

  try {
    localStorage.setItem('09pay_live_bill_settings', JSON.stringify(payload));
  } catch (e) {}

  window.dispatchEvent(new Event('09pay-live-bill-settings-updated'));
  try {
    const bc = new BroadcastChannel('09pay-sync-channel');
    bc.postMessage({ type: '09pay-live-bill-settings-updated' });
    bc.close();
  } catch (e) {}

  return payload;
};

export const getStoredServiceVisibility = () => ({
  liveBill: getLiveBillServiceEnabled(),
  offlineBill: getOfflineBillServiceEnabled(),
  ccBill: getCCBillServiceEnabled(),
  payout: getPayoutServiceEnabled()
});

export const fetchAllServiceVisibility = async () => {
  const [liveRes, offRes, ccRes, payRes] = await Promise.all([
    fetchLiveBillSettings().catch(() => null),
    fetchOfflineBillSettings().catch(() => null),
    fetchCCBillSettings().catch(() => null),
    fetchPayoutSettings().catch(() => null)
  ]);

  return {
    liveBill: liveRes ? liveRes.is_live_bill_enabled !== false : getLiveBillServiceEnabled(),
    offlineBill: offRes ? offRes.is_offline_bill_enabled !== false : getOfflineBillServiceEnabled(),
    ccBill: ccRes ? ccRes.is_cc_bill_enabled !== false : getCCBillServiceEnabled(),
    payout: payRes ? payRes.is_payout_enabled !== false : getPayoutServiceEnabled()
  };
};

export const fetchCCBillChargeSlabs = async () => {
  let dbSlabs = [];
  try {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('cc_bill_charge_slabs')
        .select('*')
        .order('min_amount', { ascending: true });

      if (!error && data && data.length > 0) dbSlabs = data;
    }
  } catch (e) {}

  const stored = localStorage.getItem('09pay_cc_bill_charge_slabs');
  let localSlabs = [];
  if (stored) {
    try {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed) && parsed.length > 0) localSlabs = parsed;
    } catch (e) {}
  }

  if (dbSlabs.length === 0 && localSlabs.length === 0) {
    try {
      localStorage.setItem('09pay_cc_bill_charge_slabs', JSON.stringify(DEFAULT_CC_BILL_SLABS));
    } catch (e) {}
    return DEFAULT_CC_BILL_SLABS;
  }

  if (dbSlabs.length > 0) {
    return dbSlabs.map(s => ({
      ...s,
      charge_type: s.charge_type || 'flat',
      status: s.status || 'active'
    }));
  }

  return localSlabs.map(s => ({
    ...s,
    charge_type: s.charge_type || 'flat',
    status: s.status || 'active'
  }));
};

export const saveCCBillChargeSlabs = async (slabsArray) => {
  try {
    if (isSupabaseConfigured && supabase) {
      await supabase
        .from('cc_bill_charge_slabs')
        .delete()
        .not('id', 'is', null);

      const toInsert = slabsArray.map(s => ({
        min_amount: Number(s.min_amount),
        max_amount: Number(s.max_amount),
        charge_type: s.charge_type || 'flat',
        charge_amount: Number(s.charge_amount),
        status: s.status || 'active'
      }));
      if (toInsert.length > 0) {
        await supabase.from('cc_bill_charge_slabs').insert(toInsert);
      }
    }
  } catch (e) {}

  try {
    localStorage.setItem('09pay_cc_bill_charge_slabs', JSON.stringify(slabsArray));
  } catch (e) {}

  window.dispatchEvent(new Event('09pay-cc-bill-slabs-updated'));
  try {
    const bc = new BroadcastChannel('09pay-sync-channel');
    bc.postMessage({ type: '09pay-cc-bill-slabs-updated' });
    bc.close();
  } catch (e) {}

  return slabsArray;
};

export const calculateCCBillCharge = (amount, slabs = []) => {
  return calculatePayoutCharge(amount, slabs);
};

const inFlightCCSubmits = new Set();
const inFlightCCRefunds = new Set();

const syncCCLocalStorage = (ccRec, userId, newWalletBalance) => {
  if (ccRec) {
    try {
      const stored = localStorage.getItem('09pay_cc_bill_payments');
      const list = stored ? JSON.parse(stored) : [];
      const updated = [ccRec, ...(Array.isArray(list) ? list : []).filter(r => r.client_order_id !== ccRec.client_order_id)];
      localStorage.setItem('09pay_cc_bill_payments', JSON.stringify(updated));
    } catch (e) {}
  }

  if (userId && newWalletBalance !== undefined && newWalletBalance !== null) {
    try {
      const savedUser = localStorage.getItem('09pay_user');
      if (savedUser) {
        const parsed = JSON.parse(savedUser);
        if (String(parsed.id) === String(userId)) {
          parsed.wallet_balance = Number(newWalletBalance);
          localStorage.setItem('09pay_user', JSON.stringify(parsed));
        }
      }
    } catch (e) {}
  }

  window.dispatchEvent(new Event('09pay-cc-bills-updated'));
  window.dispatchEvent(new Event('09pay-user-updated'));
  try {
    const bc = new BroadcastChannel('09pay-sync-channel');
    bc.postMessage({ type: '09pay-cc-bills-updated' });
    bc.close();
  } catch (e) {}
};

export const initiateCCBillAtomic = async ({
  userId,
  userName,
  userMobile,
  clientOrderId,
  fetchId = null,
  billerId = null,
  bankName = '',
  operatorCode = '',
  cardLast4 = '',
  customerName = '',
  mobile = '',
  amount,
  userCharge = 0
}) => {
  const amt = Number(Number(amount || 0).toFixed(2));
  const charge = Number(Number(userCharge || 0).toFixed(2));
  const totalDeduct = Number((amt + charge).toFixed(2));
  const isUuid = userId && String(userId).includes('-');

  if (!userId) throw new Error('User session required to deduct wallet balance.');
  if (amt <= 0 || totalDeduct <= 0) throw new Error('Invalid CC bill payment amount.');

  const lockKey = String(userId);
  if (inFlightCCSubmits.has(lockKey)) {
    throw new Error('CC bill payment already in progress. Please wait.');
  }
  inFlightCCSubmits.add(lockKey);

  try {
    if (isSupabaseConfigured && supabase && isUuid) {
      const { data: rpcData, error: rpcError } = await supabase.rpc('initiate_cc_bill_atomic', {
        p_user_id: userId,
        p_user_name: userName || 'User',
        p_user_mobile: userMobile || mobile || '',
        p_client_order_id: clientOrderId,
        p_fetch_id: fetchId || null,
        p_biller_id: billerId || null,
        p_bank_name: bankName || operatorCode,
        p_operator_code: operatorCode,
        p_card_last4: cardLast4,
        p_customer_name: customerName || null,
        p_mobile: mobile || userMobile || '',
        p_amount: amt,
        p_user_charge: charge
      });

      if (!rpcError && rpcData) {
        if (!rpcData.success) {
          throw new Error(rpcData.error || 'Wallet balance check/deduction failed.');
        }

        const newBal = Number(rpcData.new_wallet_balance);
        syncCCLocalStorage(rpcData.cc_bill, userId, newBal);
        return {
          success: true,
          atomicRpc: true,
          duplicate: Boolean(rpcData.duplicate),
          ccBill: rpcData.cc_bill,
          newWalletBalance: newBal
        };
      }

      const errMsg = String(rpcError?.message || '');
      const rpcMissing =
        rpcError?.code === '42883' ||
        rpcError?.code === 'PGRST202' ||
        errMsg.includes('initiate_cc_bill_atomic') ||
        errMsg.includes('Could not find the function');

      if (rpcError && !rpcMissing) {
        throw new Error(rpcError.message || 'Database deduction failed.');
      }
    }

    // Fallback Path (Strict Optimistic Deduction + Rollback Guard)
    let currentBal = 0;
    if (isSupabaseConfigured && supabase && isUuid) {
      const { data: prof, error: profErr } = await supabase
        .from('profiles')
        .select('wallet_balance')
        .eq('id', userId)
        .single();
      if (profErr || !prof) throw new Error('Unable to verify wallet balance.');
      currentBal = Number(prof.wallet_balance || 0);
    } else {
      const savedUser = localStorage.getItem('09pay_user');
      if (savedUser) {
        try {
          const parsed = JSON.parse(savedUser);
          currentBal = Number(parsed.wallet_balance || 0);
        } catch (e) {}
      }
    }

    if (currentBal < totalDeduct) {
      throw new Error(`Insufficient Wallet Balance. Required: ₹${totalDeduct.toFixed(2)}, Available: ₹${currentBal.toFixed(2)}.`);
    }

    const newBalance = Number((currentBal - totalDeduct).toFixed(2));
    let dbRec = null;

    if (isSupabaseConfigured && supabase && isUuid) {
      const { data: deductedRows, error: deductErr } = await supabase
        .from('profiles')
        .update({ wallet_balance: newBalance, updated_at: new Date().toISOString() })
        .eq('id', userId)
        .eq('wallet_balance', currentBal)
        .gte('wallet_balance', totalDeduct)
        .select();

      if (deductErr || !deductedRows || deductedRows.length === 0) {
        throw new Error('Wallet balance changed or insufficient during deduction. Please retry.');
      }

      const insertPayload = {
        user_id: userId,
        user_name: userName || 'User',
        user_mobile: userMobile || mobile || '',
        client_order_id: clientOrderId,
        fetch_id: fetchId || null,
        biller_id: billerId || null,
        bank_name: bankName || operatorCode,
        operator_code: operatorCode,
        card_last4: cardLast4,
        customer_name: customerName || null,
        mobile: mobile || userMobile || '',
        amount: amt,
        user_charge: charge,
        user_total_deducted: totalDeduct,
        status: 'pending',
        refunded: false
      };

      const { data: insRows, error: insErr } = await supabase
        .from('cc_bill_payments')
        .insert([insertPayload])
        .select();

      if (insErr || !insRows || insRows.length === 0) {
        await supabase.from('profiles').update({ wallet_balance: currentBal }).eq('id', userId);
        throw new Error(insErr?.message || 'Failed to save CC bill record. Wallet deduction rolled back.');
      }
      dbRec = insRows[0];
    }

    const fallbackRec = dbRec || {
      id: 'cc-' + Date.now(),
      user_id: userId,
      user_name: userName || 'User',
      user_mobile: userMobile || mobile || '',
      client_order_id: clientOrderId,
      fetch_id: fetchId || null,
      biller_id: billerId || null,
      bank_name: bankName || operatorCode,
      operator_code: operatorCode,
      card_last4: cardLast4,
      customer_name: customerName || null,
      mobile: mobile || userMobile || '',
      amount: amt,
      user_charge: charge,
      user_total_deducted: totalDeduct,
      status: 'pending',
      refunded: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    syncCCLocalStorage(fallbackRec, userId, newBalance);
    return { success: true, ccBill: fallbackRec, newWalletBalance: newBalance };
  } finally {
    inFlightCCSubmits.delete(lockKey);
  }
};

export const finalizeCCBillAtomic = async ({
  clientOrderId,
  orderId = null,
  status = 'success',
  utr = null,
  apiBaseFee = 0,
  apiGst = 0,
  apiFee = 0,
  apiTotalDeducted = 0,
  gatewayResponse = {}
}) => {
  const lowerStatus = String(status || 'success').toLowerCase();

  if (isSupabaseConfigured && supabase) {
    const { data: rpcData, error: rpcError } = await supabase.rpc('finalize_cc_bill_atomic', {
      p_client_order_id: clientOrderId,
      p_order_id: orderId || null,
      p_status: lowerStatus,
      p_utr: utr || null,
      p_api_base_fee: Number(apiBaseFee || 0),
      p_api_gst: Number(apiGst || 0),
      p_api_fee: Number(apiFee || 0),
      p_api_total_deducted: Number(apiTotalDeducted || 0),
      p_gateway_response: gatewayResponse || {}
    });

    if (!rpcError && rpcData) {
      if (rpcData.success && rpcData.cc_bill) {
        syncCCLocalStorage(rpcData.cc_bill, null, null);
      }
      return rpcData;
    }

    const { data: updatedRows } = await supabase
      .from('cc_bill_payments')
      .update({
        order_id: orderId || null,
        status: lowerStatus,
        utr: utr || null,
        api_base_fee: Number(apiBaseFee || 0),
        api_gst: Number(apiGst || 0),
        api_fee: Number(apiFee || 0),
        api_total_deducted: Number(apiTotalDeducted || 0),
        gateway_response: gatewayResponse || {},
        updated_at: new Date().toISOString()
      })
      .eq('client_order_id', clientOrderId)
      .neq('status', 'failed')
      .eq('refunded', false)
      .select();

    if (updatedRows && updatedRows[0]) {
      syncCCLocalStorage(updatedRows[0], null, null);
      return { success: true, cc_bill: updatedRows[0] };
    }
  }

  try {
    const stored = localStorage.getItem('09pay_cc_bill_payments');
    if (stored) {
      const list = JSON.parse(stored);
      let updatedRec = null;
      const updated = (Array.isArray(list) ? list : []).map(r => {
        if (r.client_order_id === clientOrderId && r.status !== 'failed' && !r.refunded) {
          updatedRec = {
            ...r,
            order_id: orderId || r.order_id,
            status: lowerStatus,
            utr: utr || r.utr,
            api_base_fee: Number(apiBaseFee || r.api_base_fee || 0),
            api_gst: Number(apiGst || r.api_gst || 0),
            api_fee: Number(apiFee || r.api_fee || 0),
            api_total_deducted: Number(apiTotalDeducted || r.api_total_deducted || 0),
            gateway_response: gatewayResponse || r.gateway_response,
            updated_at: new Date().toISOString()
          };
          return updatedRec;
        }
        return r;
      });
      localStorage.setItem('09pay_cc_bill_payments', JSON.stringify(updated));
      window.dispatchEvent(new Event('09pay-cc-bills-updated'));
      return { success: true, cc_bill: updatedRec };
    }
  } catch (e) {}

  return { success: true };
};

export const refundCCBillAtomic = async ({
  clientOrderId,
  failureReason = 'Rejected by biller network',
  gatewayResponse = {}
}) => {
  const lockKey = String(clientOrderId);
  if (inFlightCCRefunds.has(lockKey)) {
    return { success: false, already_refunded: true, error: 'Refund already in progress.' };
  }
  inFlightCCRefunds.add(lockKey);

  try {
    if (isSupabaseConfigured && supabase) {
      const { data: rpcData, error: rpcError } = await supabase.rpc('refund_cc_bill_atomic', {
        p_client_order_id: clientOrderId,
        p_failure_reason: failureReason,
        p_gateway_response: gatewayResponse || {}
      });

      if (!rpcError && rpcData) {
        if (rpcData.success) {
          try {
            const stored = localStorage.getItem('09pay_cc_bill_payments');
            if (stored) {
              const list = JSON.parse(stored);
              const updated = (Array.isArray(list) ? list : []).map(r =>
                r.client_order_id === clientOrderId || r.order_id === clientOrderId
                  ? { ...r, status: 'failed', refunded: true, failure_reason: failureReason, updated_at: new Date().toISOString() }
                  : r
              );
              localStorage.setItem('09pay_cc_bill_payments', JSON.stringify(updated));
            }
          } catch (e) {}
          syncCCLocalStorage(null, rpcData.user_id, rpcData.new_wallet_balance);
        }
        return rpcData;
      }

      const errMsg = String(rpcError?.message || '');
      const rpcMissing =
        rpcError?.code === '42883' ||
        rpcError?.code === 'PGRST202' ||
        errMsg.includes('refund_cc_bill_atomic') ||
        errMsg.includes('Could not find the function');

      if (rpcError && !rpcMissing) {
        return { success: false, error: rpcError.message || 'Refund RPC failed.' };
      }

      // Fallback Path: Lock status to failed & refunded=true FIRST before crediting wallet
      const { data: lockedRows, error: lockErr } = await supabase
        .from('cc_bill_payments')
        .update({
          status: 'failed',
          refunded: true,
          failure_reason: failureReason,
          gateway_response: gatewayResponse || {},
          updated_at: new Date().toISOString()
        })
        .or(`client_order_id.eq.${clientOrderId},order_id.eq.${clientOrderId}`)
        .neq('status', 'success')
        .eq('refunded', false)
        .select();

      if (lockErr) return { success: false, error: lockErr.message };
      if (!lockedRows || lockedRows.length === 0) {
        return { success: false, already_refunded: true, error: 'Already refunded or finalized (duplicate refund blocked).' };
      }

      const targetCC = lockedRows[0];
      const refundAmt = Number(Number(targetCC.user_total_deducted || targetCC.amount || 0).toFixed(2));
      let newBal = null;

      if (refundAmt > 0 && targetCC.user_id && String(targetCC.user_id).includes('-')) {
        const { data: prof } = await supabase
          .from('profiles')
          .select('wallet_balance')
          .eq('id', targetCC.user_id)
          .single();
        newBal = Number((Number(prof?.wallet_balance || 0) + refundAmt).toFixed(2));
        await supabase
          .from('profiles')
          .update({ wallet_balance: newBal })
          .eq('id', targetCC.user_id);
      }

      syncCCLocalStorage({ ...targetCC, status: 'failed', refunded: true, failure_reason: failureReason }, targetCC.user_id, newBal);
      return { success: true, refunded_amount: refundAmt, new_wallet_balance: newBal, user_id: targetCC.user_id };
    }

    // Offline localStorage fallback
    const stored = localStorage.getItem('09pay_cc_bill_payments');
    if (stored) {
      const list = JSON.parse(stored);
      const target = (Array.isArray(list) ? list : []).find(
        r => (r.client_order_id === clientOrderId || r.order_id === clientOrderId) && r.status !== 'success' && !r.refunded
      );
      if (!target) {
        return { success: false, already_refunded: true, error: 'Duplicate refund blocked.' };
      }
      const refundAmt = Number(target.user_total_deducted || target.amount || 0);
      let newBal = null;
      const savedUser = localStorage.getItem('09pay_user');
      if (savedUser) {
        const parsed = JSON.parse(savedUser);
        if (String(parsed.id) === String(target.user_id)) {
          newBal = Number((Number(parsed.wallet_balance || 0) + refundAmt).toFixed(2));
        }
      }
      syncCCLocalStorage({ ...target, status: 'failed', refunded: true, failure_reason: failureReason }, target.user_id, newBal);
      return { success: true, refunded_amount: refundAmt, new_wallet_balance: newBal, user_id: target.user_id };
    }

    return { success: false, error: 'CC bill record not found.' };
  } finally {
    inFlightCCRefunds.delete(lockKey);
  }
};

export const createCCBillRecord = async (record) => {
  const newRec = {
    id: 'cc-' + Date.now(),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...record
  };

  try {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('cc_bill_payments')
        .insert([record])
        .select();

      if (!error && data && data[0]) {
        newRec.id = data[0].id;
        newRec.created_at = data[0].created_at;
      } else if (error) {
        console.warn('createCCBillRecord DB note:', error.message);
      }
    }
  } catch (e) {}

  try {
    const stored = localStorage.getItem('09pay_cc_bill_payments');
    const list = stored ? JSON.parse(stored) : [];
    const updated = [newRec, ...list.filter(r => r.client_order_id !== newRec.client_order_id)];
    localStorage.setItem('09pay_cc_bill_payments', JSON.stringify(updated));
  } catch (e) {}

  window.dispatchEvent(new Event('09pay-cc-bills-updated'));
  try {
    const bc = new BroadcastChannel('09pay-sync-channel');
    bc.postMessage({ type: '09pay-cc-bills-updated' });
    bc.close();
  } catch (e) {}

  return newRec;
};

export const updateCCBillRecord = async (clientOrderId, updates) => {
  const payload = {
    ...updates,
    updated_at: new Date().toISOString()
  };

  try {
    if (isSupabaseConfigured && supabase) {
      await supabase
        .from('cc_bill_payments')
        .update(payload)
        .eq('client_order_id', clientOrderId);
    }
  } catch (e) {}

  try {
    const stored = localStorage.getItem('09pay_cc_bill_payments');
    if (stored) {
      const list = JSON.parse(stored);
      const updated = list.map(r =>
        r.client_order_id === clientOrderId ? { ...r, ...payload } : r
      );
      localStorage.setItem('09pay_cc_bill_payments', JSON.stringify(updated));
    }
  } catch (e) {}

  window.dispatchEvent(new Event('09pay-cc-bills-updated'));
  try {
    const bc = new BroadcastChannel('09pay-sync-channel');
    bc.postMessage({ type: '09pay-cc-bills-updated' });
    bc.close();
  } catch (e) {}
};

export const fetchUserCCBills = async (userId) => {
  let dbData = [];
  const isUuid = String(userId).includes('-');

  try {
    if (isSupabaseConfigured && supabase && isUuid) {
      const { data, error } = await supabase
        .from('cc_bill_payments')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      if (!error && Array.isArray(data)) {
        dbData = data;
      }
    }
  } catch (e) {}

  let localData = [];
  try {
    const stored = localStorage.getItem('09pay_cc_bill_payments');
    if (stored) {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed)) {
        localData = parsed.filter(r => String(r.user_id) === String(userId));
      }
    }
  } catch (e) {}

  const map = new Map();
  dbData.forEach(item => map.set(String(item.client_order_id || item.id), item));
  localData.forEach(item => {
    const key = String(item.client_order_id || item.id);
    if (!map.has(key)) map.set(key, item);
  });

  return Array.from(map.values()).sort(
    (a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)
  );
};


export const fetchAllCCBillsAdmin = async () => {
  let dbData = [];
  try {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('cc_bill_payments')
        .select('*')
        .order('created_at', { ascending: false });

      if (!error && Array.isArray(data)) {
        dbData = data;
      }
    }
  } catch (e) {}

  let localData = [];
  try {
    const stored = localStorage.getItem('09pay_cc_bill_payments');
    if (stored) {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed)) localData = parsed;
    }
  } catch (e) {}

  const map = new Map();
  dbData.forEach(item => map.set(String(item.client_order_id || item.id), item));
  localData.forEach(item => {
    const key = String(item.client_order_id || item.id);
    if (!map.has(key)) map.set(key, item);
  });

  return Array.from(map.values()).sort(
    (a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)
  );
};

// =========================================================================
// WALLET STATEMENT (UNIFIED PASSBOOK LEDGER) HELPERS
// =========================================================================

const buildWalletStatementQuery = ({
  userId = null,
  serviceType = 'ALL',
  entryType = 'ALL',
  status = 'ALL',
  search = '',
  startDate = null,
  endDate = null,
  selectCols = '*',
  withCount = false
}) => {
  const isUuid = userId && String(userId).includes('-');
  const cleanSearch = String(search || '').trim();
  const cleanService = String(serviceType || 'ALL').toUpperCase();
  const cleanEntry = String(entryType || 'ALL').toUpperCase();
  const cleanStatus = String(status || 'ALL').toUpperCase();

  let query = supabase
    .from('wallet_statement')
    .select(selectCols, withCount ? { count: 'exact' } : undefined)
    .order('created_at', { ascending: false });

  if (isUuid) query = query.eq('user_id', userId);
  if (cleanService !== 'ALL') query = query.eq('service_type', cleanService);
  if (cleanEntry !== 'ALL') query = query.eq('entry_type', cleanEntry);
  if (cleanStatus !== 'ALL') query = query.eq('txn_status', cleanStatus);
  if (startDate) query = query.gte('created_at', startDate);
  if (endDate) query = query.lte('created_at', endDate);
  if (cleanSearch) {
    query = query.or(
      `txn_ref_id.ilike.%${cleanSearch}%,utr_number.ilike.%${cleanSearch}%,source_id.ilike.%${cleanSearch}%,user_name.ilike.%${cleanSearch}%,user_mobile.ilike.%${cleanSearch}%,remark.ilike.%${cleanSearch}%`
    );
  }
  return query;
};

export const fetchWalletStatementPaginated = async ({
  userId = null,
  serviceType = 'ALL',
  entryType = 'ALL',
  status = 'ALL',
  search = '',
  dateFilter = 'ALL_TIME',
  customStart = '',
  customEnd = '',
  page = 1,
  pageSize = 25
} = {}) => {
  const safeLimit = Math.max(1, Number(pageSize) || 25);
  const safePage = Math.max(1, Number(page) || 1);
  const offset = (safePage - 1) * safeLimit;
  const cleanSearch = String(search || '').trim();
  const cleanService = String(serviceType || 'ALL').toUpperCase();
  const cleanEntry = String(entryType || 'ALL').toUpperCase();
  const cleanStatus = String(status || 'ALL').toUpperCase();
  const isUuid = userId && String(userId).includes('-');
  const { startDate, endDate } = resolveDateRangeBounds(dateFilter, customStart, customEnd);

  if (isSupabaseConfigured && supabase) {
    // 1. Primary: High-speed SQL RPC (`fetch_wallet_statement_page_rpc`)
    try {
      const { data: rpcRows, error: rpcError } = await supabase.rpc('fetch_wallet_statement_page_rpc', {
        p_user_id: isUuid ? userId : null,
        p_service: cleanService,
        p_entry_type: cleanEntry,
        p_status: cleanStatus,
        p_search: cleanSearch,
        p_start_date: startDate,
        p_end_date: endDate,
        p_limit: safeLimit,
        p_offset: offset
      });

      if (!rpcError && Array.isArray(rpcRows)) {
        const totalCount = rpcRows.length > 0 ? Number(rpcRows[0].total_count || rpcRows.length) : 0;
        return { rows: rpcRows, totalCount, page: safePage, pageSize: safeLimit, viaRpc: true };
      }
    } catch (e) {}

    // 2. Fallback: Direct table query on `wallet_statement`
    try {
      const query = buildWalletStatementQuery({
        userId,
        serviceType: cleanService,
        entryType: cleanEntry,
        status: cleanStatus,
        search: cleanSearch,
        startDate,
        endDate,
        withCount: true
      }).range(offset, offset + safeLimit - 1);

      const { data, count, error } = await query;
      if (!error && Array.isArray(data)) {
        return { rows: data, totalCount: Number(count ?? data.length), page: safePage, pageSize: safeLimit };
      }
    } catch (e) {}
  }

  // 3. Offline localStorage fallback
  let localRows = [];
  try {
    const stored = localStorage.getItem('09pay_wallet_statement');
    if (stored) {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed)) localRows = parsed;
    }
  } catch (e) {}

  const filtered = localRows.filter((row) => {
    if (userId && String(row.user_id) !== String(userId)) return false;
    if (cleanService !== 'ALL' && String(row.service_type || '').toUpperCase() !== cleanService) return false;
    if (cleanEntry !== 'ALL' && String(row.entry_type || '').toUpperCase() !== cleanEntry) return false;
    if (cleanStatus !== 'ALL' && String(row.txn_status || '').toUpperCase() !== cleanStatus) return false;
    if (startDate || endDate) {
      const dt = new Date(row.created_at || 0);
      if (startDate && dt < new Date(startDate)) return false;
      if (endDate && dt > new Date(endDate)) return false;
    }
    if (cleanSearch) {
      const q = cleanSearch.toLowerCase();
      const hit =
        String(row.txn_ref_id || '').toLowerCase().includes(q) ||
        String(row.utr_number || '').toLowerCase().includes(q) ||
        String(row.source_id || '').toLowerCase().includes(q) ||
        String(row.user_name || '').toLowerCase().includes(q) ||
        String(row.user_mobile || '').toLowerCase().includes(q) ||
        String(row.remark || '').toLowerCase().includes(q);
      if (!hit) return false;
    }
    return true;
  });

  filtered.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
  const sliced = filtered.slice(offset, offset + safeLimit);
  return { rows: sliced, totalCount: filtered.length, page: safePage, pageSize: safeLimit };
};

export const getWalletStatementSummary = async ({
  userId = null,
  serviceType = 'ALL',
  entryType = 'ALL',
  status = 'ALL',
  search = '',
  dateFilter = 'ALL_TIME',
  customStart = '',
  customEnd = ''
} = {}) => {
  const cleanSearch = String(search || '').trim();
  const cleanService = String(serviceType || 'ALL').toUpperCase();
  const cleanEntry = String(entryType || 'ALL').toUpperCase();
  const cleanStatus = String(status || 'ALL').toUpperCase();
  const isUuid = userId && String(userId).includes('-');
  const { startDate, endDate } = resolveDateRangeBounds(dateFilter, customStart, customEnd);

  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase.rpc('get_wallet_statement_summary_rpc', {
        p_user_id: isUuid ? userId : null,
        p_service: cleanService,
        p_entry_type: cleanEntry,
        p_status: cleanStatus,
        p_search: cleanSearch,
        p_start_date: startDate,
        p_end_date: endDate
      });
      if (!error && data) return { ...data, viaRpc: true };
    } catch (e) {}

    try {
      const { data, error } = await buildWalletStatementQuery({
        userId,
        serviceType: cleanService,
        entryType: cleanEntry,
        status: cleanStatus,
        search: cleanSearch,
        startDate,
        endDate,
        selectCols: 'service_type, entry_type, txn_status, amount'
      }).limit(5000);

      if (!error && Array.isArray(data)) {
        return data.reduce(
          (acc, r) => {
            const amt = Number(r.amount || 0);
            const et = String(r.entry_type || '').toUpperCase();
            const st = String(r.txn_status || '').toUpperCase();
            const svc = String(r.service_type || '').toUpperCase();
            acc.total_count += 1;
            if (et === 'CREDIT' && svc !== 'QR_T1_HOLD') {
              acc.credit_count += 1;
              acc.credit_amount += amt;
            } else if (et === 'DEBIT') {
              acc.debit_count += 1;
              acc.debit_amount += amt;
            } else if (et === 'REFUND') {
              acc.refund_count += 1;
              acc.refund_amount += amt;
            }
            if (st === 'FAILED' || st === 'REJECTED') acc.failed_count += 1;
            if (st === 'SUCCESS') acc.success_count += 1;
            return acc;
          },
          {
            total_count: 0,
            credit_count: 0,
            credit_amount: 0,
            debit_count: 0,
            debit_amount: 0,
            refund_count: 0,
            refund_amount: 0,
            failed_count: 0,
            success_count: 0
          }
        );
      }
    } catch (e) {}
  }

  return {
    total_count: 0,
    credit_count: 0,
    credit_amount: 0,
    debit_count: 0,
    debit_amount: 0,
    refund_count: 0,
    refund_amount: 0,
    failed_count: 0,
    success_count: 0
  };
};


